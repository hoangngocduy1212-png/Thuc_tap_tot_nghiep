# Thiết kế API – Vinrent (web tìm nhà trọ tích hợp AI)

Căn cứ: *Chốt luồng nghiệp vụ chính*, *Collection MongoDB*, *Ý tưởng*, *Sơ đồ Activity-Sequence*.
Base URL: `/api/v1` · Định dạng: JSON · Xác thực: `Authorization: Bearer <JWT>`

Ký hiệu quyền: **G** = Khách (không cần đăng nhập) · **A** = mọi người đã đăng nhập · **R** = Người thuê · **L** = Chủ trọ · **C** = CSKH · **AD** = Admin.

---

## 0. Quy ước chung

### 0.1. Định dạng phản hồi

Thành công:
```json
{ "success": true, "data": { }, "meta": { "page": 1, "limit": 20, "total": 134 } }
```
Lỗi:
```json
{ "success": false, "error": { "code": "APPOINTMENT_LIMIT_EXCEEDED", "message": "Bạn đã có 3 lịch đang chờ", "details": [ ] } }
```

### 0.2. Phân trang, sắp xếp
`?page=1&limit=20&sort=-createdAt` (mặc định limit 20, tối đa 50). Danh sách tin nhắn dùng con trỏ: `?before=<messageId>&limit=30`.

### 0.3. Mã HTTP

| Mã | Dùng khi |
| --- | --- |
| 200 / 201 / 204 | Thành công / tạo mới / thành công không nội dung |
| 400 | Dữ liệu sai (validation) |
| 401 | Chưa đăng nhập, JWT hết hạn |
| 403 | Sai vai trò, tài khoản bị khóa, không phải chủ tài nguyên |
| 404 | Không tìm thấy (kể cả tin đã xóa mềm) |
| 409 | Xung đột trạng thái (trùng lịch, đã báo cáo, đã like…) |
| 422 | Sai quy tắc nghiệp vụ (chuyển trạng thái không hợp lệ) |
| 429 | Vượt giới hạn tần suất |
| 503 | Dịch vụ ngoài lỗi (AI, OSRM) |

### 0.4. Mã lỗi nghiệp vụ (`error.code`)

`VALIDATION_ERROR`, `UNAUTHORIZED`, `TOKEN_EXPIRED`, `INVALID_CREDENTIALS`, `INVALID_TOKEN`, `EMAIL_ALREADY_EXISTS`, `ACCOUNT_LOCKED`, `EMAIL_NOT_VERIFIED`, `FORBIDDEN_ROLE`, `NOT_OWNER`, `NOT_FOUND`, `INVALID_STATE_TRANSITION`, `LISTING_NOT_AVAILABLE`, `SLOT_NOT_ALIGNED`, `SLOT_TAKEN`, `APPOINTMENT_LIMIT_EXCEEDED`, `APPOINTMENT_EXPIRED`, `REVIEW_NOT_ALLOWED` (chưa có lịch Hoàn thành), `TENANCY_REQUIRED`, `TENANCY_ALREADY_EXISTS`, `PHONE_NUMBER_DETECTED`, `ALREADY_REPORTED`, `ALREADY_LIKED`, `AI_UNAVAILABLE`, `AI_NEED_CLARIFICATION`, `RATE_LIMITED`, `AREA_NOT_IN_CATALOG`, `AREA_IN_USE` (khu vực còn tin đăng tham chiếu), `UPLOAD_FAILED`.

### 0.5. Quy tắc bắt buộc ở backend
- Quyền kiểm tra theo JWT + vai trò ở **middleware**, không chỉ ẩn nút ở giao diện.
- Middleware `checkAccountStatus` đọc `users.status` ở **mỗi** yêu cầu (JWT cũ của tài khoản bị khóa bị từ chối).
- Số điện thoại chủ trọ chỉ trả về khi có JWT hợp lệ; bài ở ghép **không bao giờ** trả số điện thoại và số phòng.
- Mọi thao tác ghi nhiều collection chạy trong **transaction** (xem mục 5.3 tài liệu Collection).
- Xóa mềm bằng `deletedAt`; truy vấn công khai luôn lọc `deletedAt: null`.
- Ghi `auditLogs` cho: duyệt/từ chối tin, ẩn nội dung, khóa/mở khóa tài khoản, xử lý báo cáo.
- Mỗi đổi trạng thái quan trọng tạo `notifications` và đẩy qua Socket.IO.
- Giới hạn **10 lượt/phút** cho `POST /search/ai` và `POST /chat/bot/messages` (theo tài khoản hoặc IP).

---

## 1. Auth & Tài khoản (luồng 7.1)

| Method | Endpoint | Quyền | Mô tả |
| --- | --- | --- | --- |
| POST | `/auth/register` | G | Body: `email, password, name, phone, role` (`renter` \| `landlord`). Tạo tài khoản dùng được ngay và trả JWT; không cần xác minh email |
| POST | `/auth/verify-email` | G | Tương thích dữ liệu cũ. Body: `token`. So khớp `emailVerifyTokenHash` và hạn |
| POST | `/auth/resend-verification` | G | Tương thích tài khoản cũ chưa xác minh. Body: `email` |
| POST | `/auth/forgot-password` | G | Body: `email`. Luôn trả phản hồi chung dù email có tồn tại hay không |
| POST | `/auth/reset-password` | G | Body: `token, password`. Đặt mật khẩu mới bằng token hợp lệ |
| POST | `/auth/login` | G | Body: `email, password` → `{ token, user }`. Từ chối nếu `status=locked` |
| GET | `/auth/me` | A | Thông tin tài khoản hiện tại |
| PATCH | `/users/me` | A | Sửa `name, phone` |
| POST | `/users/me/change-password` | A | Body: `oldPassword, newPassword` |

### Chi tiết các endpoint auth (đã cài đặt trong `backend/src/modules/auth`)

- `POST /auth/register` → `201 { token, user, message }`. Tài khoản được đánh dấu có thể sử dụng ngay và JWT được trả trong phản hồi; không gửi email xác minh. `role` chỉ nhận `renter` hoặc `landlord`; chủ trọ **bắt buộc** có `phone` (số VN `0xxxxxxxxx` hoặc `+84xxxxxxxxx`). Mật khẩu 8–72 ký tự, có cả chữ và số. Email được chuẩn hóa (chữ thường, bỏ khoảng trắng). Email trùng → `409 EMAIL_ALREADY_EXISTS`.
- `POST /auth/verify-email` → `200 { verified: true }`. Token sai → `400 INVALID_TOKEN`; quá hạn (mặc định 24 giờ) → `400 TOKEN_EXPIRED`. Bấm lại liên kết đã dùng vẫn trả `200`.
- `POST /auth/resend-verification` → luôn `200` (không lộ email nào đã đăng ký). Token mới thay token cũ.
- `POST /auth/login` → `200 { token, user }`. Sai email hoặc mật khẩu → `401 INVALID_CREDENTIALS` (cùng một thông báo). Mật khẩu đúng nhưng bị khóa → `403 ACCOUNT_LOCKED`. Trạng thái xác minh email không chặn đăng nhập.
- `GET /auth/me` → `200 { user }`.
- JWT: `sub` = id người dùng, `role`, hạn mặc định 7 ngày. Vai trò và trạng thái luôn đọc lại từ DB ở mỗi yêu cầu (middleware `requireAuth`), nên khóa tài khoản hoặc đổi vai trò có hiệu lực ngay.
- `register`, `resend-verification`, `login` giới hạn 30 lượt / 15 phút / IP.

### Quản trị tài khoản (Admin)

| Method | Endpoint | Quyền | Mô tả |
| --- | --- | --- | --- |
| GET | `/admin/users` | AD | Lọc `role, status, q` |
| POST | `/admin/users` | AD | Tạo tài khoản `cskh` hoặc `admin` |
| PATCH | `/admin/users/:id/role` | AD | Đổi vai trò |
| POST | `/admin/users/:id/lock` | AD | Body: `reason`. Đặt `locked`; tin đang hiển thị → `locked` (`lockReason=account`); ghi audit |
| POST | `/admin/users/:id/unlock` | AD | Tin `lockReason=account` → `hidden`; tin `violation` vẫn khóa |

### Chi tiết cập nhật và quản trị tài khoản

- `PATCH /users/me` nhận `name` và/hoặc `phone`. Gửi `phone: null` để người thuê xóa số điện thoại; chủ trọ phải giữ số điện thoại hợp lệ theo cùng quy tắc đăng ký.
- `POST /users/me/change-password` nhận `oldPassword, newPassword`. Mật khẩu mới theo quy tắc đăng ký và phải khác mật khẩu hiện tại; sai `oldPassword` trả `401 INVALID_CREDENTIALS`.
- `POST /admin/users` nhận `email, password, name, role`; `role` chỉ là `cskh` hoặc `admin`. Tài khoản được xác thực email ngay khi tạo. Email trùng trả `409 EMAIL_ALREADY_EXISTS`.
- `PATCH /admin/users/:id/role` nhận `role` thuộc danh sách vai trò. Admin không thể tự hạ quyền hoặc làm mất admin hoạt động cuối cùng.
- `POST /admin/users/:id/lock` nhận `reason`; không thể tự khóa hoặc khóa admin hoạt động cuối cùng. `POST /admin/users/:id/unlock` đặt tài khoản về `active`.
- Các thao tác quản trị ghi `auditLogs` trong cùng transaction với thay đổi tài khoản; phản hồi không chứa `passwordHash` hoặc `emailVerifyTokenHash`.

---

## 2. Danh mục: khu vực & tiện ích (luồng 7.2)

| Method | Endpoint | Quyền | Mô tả |
| --- | --- | --- | --- |
| GET | `/areas` | G | Query: `level, parentId, q, type, page, limit` (`q` tìm không dấu trên tên và `aliases`). Bỏ `hidden`; trả `id, code, name, type, parentId` |
| GET | `/areas/resolve?q=...` | G | Resolve tên hiện hành/tên cũ thành danh sách khu vực cấp xã hiện hành khớp |
| POST | `/admin/areas` | AD | Body: `name, aliases[], level, parentId`; `code, type, legacyProvince` tùy chọn |
| PATCH | `/admin/areas/:id` | AD | Sửa tên, `aliases` |
| PATCH | `/admin/areas/:id/hidden` | AD | Body: `hidden`. Từ chối ẩn khu vực đang có tin dùng (`409 AREA_IN_USE`); thao tác quản trị được ghi audit |
| GET | `/amenity-types` | G | Danh sách loại tiện ích |
| POST / PATCH | `/admin/amenity-types[/:id]` | AD | Thêm, sửa loại |
| PATCH | `/admin/amenity-types/:id/hidden` | AD | Ẩn loại |
| GET | `/amenities` | G | Query: `typeId, bbox` (hiển thị trên bản đồ) |
| POST | `/admin/amenities` | AD | Ghim điểm bổ sung: `typeId, name, location` (`source=admin`) |
| PATCH | `/admin/amenities/:id/hidden` | AD | Ẩn điểm sai hoặc đã đóng cửa |
| POST | `/admin/amenities/import-osm` | AD | Body: `typeCode, bbox` → gọi Overpass và lưu `source=osm` |

---

## 3. Tin đăng (luồng 1)

### 3.1. Công khai

| Method | Endpoint | Quyền | Mô tả |
| --- | --- | --- | --- |
| GET | `/listings` | G | **Tìm bằng bộ lọc** (mục tiêu < 2 giây). Query: `areaId, minPrice, maxPrice, minArea, maxArea, features, amenities=market,school, lat, lng, radius, sort, page, limit`. Chỉ `status=approved`, `roomStatus=available`, `deletedAt=null` |
| GET | `/features` | G | Catalog đặc điểm phòng `{ code, label, synonyms[] }`; `features[]` khi tạo/sửa tin chỉ nhận `code` trong catalog |
| GET | `/listings/map` | G | Cùng bộ lọc, trả bản gọn `{ _id, title, price, location, thumbnail }` để ghim bản đồ |
| GET | `/listings/:id` | G | Chi tiết. Có JWT mới trả `owner.phone`. Nếu người xem đã đăng nhập → ghi `viewHistory` (upsert) |
| GET | `/listings/:id/similar` | G | Cùng khu vực, giá chênh ≤ 20%, còn phòng |
| GET | `/listings/:id/reviews` | G | Đánh giá chưa bị ẩn |
| GET | `/listings/:id/availability` | G | Query: `date`. Trả các khung 30 phút đã có lịch `confirmed` |
| GET | `/listings/:id/directions` | G | Query: `fromLat, fromLng`. Backend gọi OSRM/OpenRouteService và trả polyline (ẩn khóa API). Không có `from` → trả liên kết Google Maps theo tọa độ phòng |
| POST | `/listings/:id/call-click` | A | Ghi nhận lượt bấm "Gọi" để thống kê |

### 3.2. Chủ trọ

| Method | Endpoint | Quyền | Mô tả |
| --- | --- | --- | --- |
| GET | `/landlord/listings` | L | Tin của tôi, lọc `status` |
| GET | `/landlord/listings/:id` | L (chủ tin) | Chi tiết tin của tôi; tin của người khác trả `404 NOT_FOUND` |
| POST | `/landlord/listings` | L | Tạo `draft`. Body: `title, description, price, area, address, areaId, location, images[], features[]` (mã từ `GET /features`; mã lạ trả `400 VALIDATION_ERROR`) |
| PATCH | `/landlord/listings/:id` | L (chủ tin) | Tin chưa duyệt: sửa tự do. Tin đã duyệt: sửa `description` áp dụng ngay; sửa `price/address/areaId/location/images` → tạo `pendingRevision`, tin vẫn hiển thị bản cũ |
| POST | `/landlord/listings/:id/submit` | L | Kiểm tra: `price>0`, ≥1 ảnh, có tọa độ, `areaId` thuộc danh mục → `pending`; thông báo admin; gắn cờ nghi trùng (cùng địa chỉ + giá) |
| PATCH | `/landlord/listings/:id/room-status` | L | Body: `roomStatus` (`available` \| `full`) – không cần duyệt |
| POST | `/landlord/listings/:id/hide` | L | `approved` → `hidden` |
| POST | `/landlord/listings/:id/show` | L | `hidden` → `approved` (không áp dụng nếu đang `locked`) |
| DELETE | `/landlord/listings/:id` | L | Xóa mềm (`deletedAt`) |
| GET | `/uploads/signature?type=listings\|roommate` | L, R | Chữ ký tải ảnh Cloudinary; mặc định `type=listings`, folder theo user hiện tại |
| DELETE | `/uploads/:publicId` | L, R | Xóa ảnh đã tải khi bỏ khỏi tin/bài |

`GET /landlord/listings/:id` chỉ trả tin chưa xóa của chủ trọ hiện tại. `POST /landlord/listings/:id/submit` yêu cầu tiêu đề, mô tả, giá lớn hơn 0, ít nhất một ảnh thuộc folder Cloudinary của chủ tin, tọa độ trong polygon TP. Hồ Chí Minh và `areaId` là phường đang hoạt động trong danh mục. Lỗi kiểm tra trả `details` theo từng trường. Gửi duyệt tạo thông báo `listing_submitted` cho admin hoạt động.

Khi sửa tin `approved` hoặc `hidden`, `title, description, features, area` áp dụng ngay; `price, address, areaId, location, images` lưu vào `pendingRevision` cho tới khi admin duyệt. Từ chối bản sửa sẽ bỏ revision và giữ nguyên nội dung đang hiển thị.

### 3.3. Admin duyệt tin

| Method | Endpoint | Quyền | Mô tả |
| --- | --- | --- | --- |
| GET | `/admin/listings` | AD | Lọc `status=pending`, `hasRevision=true`, `duplicateFlag=true` |
| GET | `/admin/listings/:id` | AD | Chi tiết + `pendingRevision` để so sánh bản cũ/mới |
| POST | `/admin/listings/:id/approve` | AD | *Transaction*: tin mới → `approved`; hoặc áp `pendingRevision` lên nội dung chính; **tính lại `nearby`** từ `amenities`; tạo notification; ghi audit |
| POST | `/admin/listings/:id/reject` | AD | Body: `reason` (bắt buộc) → tin mới `rejected`; bản sửa bị bỏ, giữ nội dung cũ; báo chủ trọ |
| POST | `/admin/listings/:id/lock` | AD | Body: `reason` → `locked` (`lockReason=violation`) |
| POST | `/admin/listings/:id/unlock` | AD | `locked` → `hidden` |

Chuyển trạng thái hợp lệ (`status`): `draft→pending`, `pending→approved|rejected`, `rejected→pending`, `approved→hidden|locked`, `hidden→approved|locked`, `locked→hidden`. Chuyển khác trả `422 INVALID_STATE_TRANSITION`.

---

## 4. Tìm kiếm AI & cá nhân hóa (luồng 2)

| Method | Endpoint | Quyền | Mô tả |
| --- | --- | --- | --- |
| POST | `/search/ai` | G | Body: `{ "query": "Thủ Đức dưới 3 triệu, gần chợ, có gác" }` (rate limit 10/phút; mục tiêu < 6 giây) |
| GET | `/me/saved` | R | Tin đã lưu |
| PUT | `/me/saved/:listingId` | R | Lưu tin (idempotent) |
| DELETE | `/me/saved/:listingId` | R | Bỏ lưu |
| GET | `/me/view-history` | R | Lịch sử xem (tự xóa sau 90 ngày) |
| GET | `/me/recommendations` | R | Tin tương tự dựa trên lịch sử xem và tin đã lưu |

### `POST /search/ai` – phản hồi

Thành công:
```json
{
  "success": true,
  "data": {
    "mode": "ai",
    "criteria": { "areaText": "Thủ Đức", "areaIds": ["..."], "minPrice": null, "maxPrice": 3000000, "amenities": ["market","supermarket"], "features": ["loft"] },
    "results": [
      { "listing": { }, "score": 0.82, "scoreDetail": { "amenity": 0.9, "price": 0.7, "features": 1 }, "reason": "Cách chợ 350 m, giá 2,6 triệu, có gác" }
    ],
    "meta": { "page": 1, "limit": 20, "total": 1 },
    "durationMs": 3120
  }
}
```
Cần hỏi lại (khu vực mơ hồ, không nhận ra hoặc thiếu): `200` với `{ "mode": "clarify", "question": "...", "options": [ { "areaId": "...", "name": "..." } ] }`. Tên khu vực cũ gom các phường hiện hành khi cùng `legacyProvince`; tên trùng giữa các tỉnh cũ trả `clarify`.

Dự phòng (AI lỗi, hết hạn mức, quá 6 giây, JSON sai sau 1 lần thử lại): `200` với `{ "mode": "fallback", "message": "AI tạm thời không khả dụng", "prefilledFilter": { } }` → frontend mở form bộ lọc, gọi `GET /listings`. Bộ lọc điền sẵn được suy ra bằng regex và synonyms; lỗi nhà cung cấp không trả `5xx`.

Quá 10 lượt/phút: `429 RATE_LIMITED` (mời dùng bộ lọc).

Quy trình nội bộ: LLM → JSON tiêu chí → kiểm tra (`criteriaValidator`, `areaResolver` đổi tên cũ sang danh sách phường hiện hành) → tái sử dụng bộ lọc nền của `GET /listings` (khu vực, giá, `approved`, `available`, chưa xóa; tối đa 300 ứng viên) → chấm điểm `0,4·tiện ích + 0,35·giá + 0,25·đặc điểm` (amenities/features chỉ là điểm; bỏ thành phần không được nhắc và chia lại trọng số) → sắp xếp/phân trang, tối đa 20 tin → ghi `searchLogs` kể cả `clarify`/`fallback`. Endpoint chỉ nhận câu hỏi tối đa 300 ký tự. Giới hạn 10 lượt/phút theo tài khoản hoặc IP; limiter được export để tái sử dụng cho chatbot.

Cấu hình backend: `LLM_PROVIDER=gemini|openai`, `LLM_API_KEY`, `LLM_MODEL`, `LLM_TIMEOUT_MS` (mặc định 3500), `SEARCH_AI_DEADLINE_MS` (mặc định 6000), `SEARCH_DB_RESERVE_MS` (mặc định 1500), `SEARCH_SCORE_WEIGHT_AMENITY`, `SEARCH_SCORE_WEIGHT_PRICE`, `SEARCH_SCORE_WEIGHT_FEATURES`, `SEARCH_AMENITY_MAX_DISTANCE_M` (mặc định 2000). Nếu không có `LLM_API_KEY`, endpoint dùng fallback.

Model mặc định hiện hành theo tài liệu nhà cung cấp: Gemini `gemini-3.5-flash-lite` qua `generateContent` với `responseMimeType=application/json` và `responseSchema`; OpenAI `gpt-6-luna` qua Responses API với `text.format.type=json_schema` và `strict=true`. Có thể override bằng `LLM_MODEL`. Tham khảo [Gemini models](https://aistudio.google.com/docs/models), [Gemini structured outputs](https://aistudio.google.com/docs/structured-output), [OpenAI models](https://developers.openai.com/api/docs/models), và [OpenAI structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs).

Tạo/đo bộ câu thử: `npm run generate:ai-testset` tạo `scripts/data/ai-testset.json` (bản nháp cần người yêu cầu duyệt); `npm run eval:ai` gọi provider 50 lần, nghỉ 6,5 giây giữa các lần và ghi kết quả vào `scripts/data/ai-eval-report.json` (đã gitignore). Mục tiêu tách đúng ít nhất `43/50`; câu chỉ đúng khi mọi trường tiêu chí và `expectedMode` khớp.

---

## 5. Lịch hẹn xem phòng (luồng 3.1)

| Method | Endpoint | Quyền | Mô tả |
| --- | --- | --- | --- |
| POST | `/appointments` | R | Body: `listingId, time, note`. Kiểm tra: tin `approved` + `available`; giờ tương lai, đúng khung 30 phút; không trùng lịch `confirmed`; người thuê ≤ 3 lịch `pending`. `respondBy = min(now+24h, time)` |
| GET | `/appointments/me` | R | Lịch của tôi; lọc `status, bucket=action\|upcoming\|done\|closed`; `listingId` có tên, địa chỉ, giá, ảnh và vị trí; `meta.tabCounts` có số theo toàn bộ lịch và `waiting` |
| GET | `/landlord/appointments` | L | Lịch gửi tới tôi; lọc `status, listingId, bucket=response\|upcoming\|result\|closed`; `listingId` có tên, địa chỉ, giá, ảnh và vị trí; `renterId` chỉ có tên (không có điện thoại); `meta.tabCounts` có số theo toàn bộ lịch |
| GET | `/appointments/:id` | R, L (liên quan) | Chi tiết appointment kèm metadata tin và tên hai bên; chỉ bên thuộc lịch được xem |
| POST | `/appointments/:id/confirm` | L | `pending` → `confirmed` |
| POST | `/appointments/:id/reject` | L | `pending` → `rejected` |
| POST | `/appointments/:id/counter` | L | Body: `proposedTime` → `counter`; đặt `respondBy` mới cho người thuê |
| POST | `/appointments/:id/accept-counter` | R | `counter` → `confirmed`, `time = proposedTime` |
| POST | `/appointments/:id/cancel` | R, L | Hủy trước giờ hẹn; hủy < 2 giờ được ghi nhận (`cancelledAt`, `cancelledBy`) |
| POST | `/appointments/:id/complete` | L | Sau giờ hẹn: `confirmed` → `completed` |
| POST | `/appointments/:id/noshow` | L | Sau giờ hẹn: `confirmed` → `noshow` |
| POST | `/appointments/:id/arrived` | R | "Tôi đã đến" – chỉ khi chủ trọ chưa thao tác: → `completed`, `completedBy = renter` |

Job nền chạy mỗi phút. Nhắc người thuê và chủ trọ trước giờ hẹn 24 giờ/1 giờ; nhắc đúng bên phản hồi khi còn tối đa 2 giờ tới `respondBy`; sau giờ hẹn 1 giờ nhắc chốt kết quả; `pending/counter` quá `respondBy` → `expired`; `confirmed` quá 48 giờ sau giờ hẹn mà không ai thao tác → `unconfirmed`. Mỗi mốc được claim nguyên tử trong `appointments.reminders`, không lặp khi cron chạy lại. Nội dung dùng múi giờ `Asia/Ho_Chi_Minh`.

---

## 6. Đánh giá (luồng 5.1)

| Method | Endpoint | Quyền | Mô tả |
| --- | --- | --- | --- |
| POST | `/listings/:id/reviews` | R | Body: `appointmentId, rating (1–5), comment`. Phải có lịch `completed` của chính mình cho tin đó. *Transaction*: tạo review + cập nhật `avgRating, reviewCount`; báo chủ trọ |
| PATCH | `/reviews/:id` | R (tác giả) | Sửa lại, cập nhật bộ đếm |
| POST | `/reviews/:id/reply` | L (chủ tin) | Body: `ownerReply` – chỉ một lần |

---

## 7. Xác nhận người đang thuê & Ở ghép (luồng 6)

### 7.1. Tenancies

| Method | Endpoint | Quyền | Mô tả |
| --- | --- | --- | --- |
| POST | `/tenancies` | L | Body: `listingId, renterEmail` → `pending`; thông báo người thuê. Chặn trùng `(listingId, renterId)` đang `pending/active` |
| GET | `/landlord/tenancies` | L | Lọc `listingId, status` |
| POST | `/tenancies/:id/revoke` | L | *Transaction*: `active` → `revoked`; đóng mọi `roommatePosts` của tenancy này |
| GET | `/tenancies/me` | R | Lời mời và phòng đang thuê |
| POST | `/tenancies/:id/accept` | R | `pending` → `active` (mở quyền đăng bài) |
| POST | `/tenancies/:id/decline` | R | `pending` → `declined` |

Job nền: `pending` quá 7 ngày → `expired`.

### 7.2. Bài ở ghép

| Method | Endpoint | Quyền | Mô tả |
| --- | --- | --- | --- |
| GET | `/roommate-posts` | G | Lọc `areaId, minPrice, maxPrice, page`. Chỉ `status=looking` (bài đóng xem được qua `/:id`) |
| GET | `/roommate-posts/:id` | G | Chi tiết (không số điện thoại, không số phòng) |
| POST | `/roommate-posts` | R | Không nhận `tenancyId/listingId`; server tra tenancy `active` gần nhất của tài khoản và lấy khu vực từ listing. Không đủ quyền trả `403 TENANCY_REQUIRED`, `TENANCY_PENDING`, `TENANCY_REJECTED`, `TENANCY_EXPIRED` hoặc `TENANCY_REVOKED`. Chặn số điện thoại → `400 PHONE_NUMBER_DETECTED`. Hiển thị ngay, không cần duyệt |
| PATCH | `/roommate-posts/:id` | R (chủ bài) | Sửa |
| POST | `/roommate-posts/:id/close` | R (chủ bài) | → `filled` hoặc `closed` |
| DELETE | `/roommate-posts/:id` | R (chủ bài) | Xóa mềm |
| GET | `/me/roommate-posts` | R | Bài của tôi |
| GET | `/me/roommate-posting` | R | Trạng thái tenancy pending/active để hiển thị quyền đăng bài; POST vẫn tự kiểm tra lại |
| POST | `/roommate-posts/:id/like` | A | Bật/tắt like (xóa bản ghi khi bỏ). Trả `{ liked, likeCount }`. Bài đóng không nhận like mới |
| GET | `/roommate-posts/:id/comments` | G | Bình luận gốc + trả lời (một cấp) |
| POST | `/roommate-posts/:id/comments` | A | Body: `content, parentId?`. Chỉ trả lời bình luận gốc. Tăng `commentCount`, báo chủ bài |
| PATCH / DELETE | `/comments/:id` | A (tác giả) | Sửa, xóa mềm |
| POST | `/roommate-posts/:id/conversation` | A | Mở hoặc lấy hội thoại riêng `roommate` gắn với bài và chủ bài |

Khi truy vấn feed hoặc bài của tôi: bài `looking` quá 60 ngày không cập nhật → `closed`, tạo thông báo `post_closed`.

---

## 8. Chat, Chatbot & CSKH (luồng 3.2, 4)

### 8.1. Người dùng

| Method | Endpoint | Quyền | Mô tả |
| --- | --- | --- | --- |
| POST | `/chat/bot/messages` | G | Body: `content, conversationId?, guestSessionId?`. Tạo hội thoại `bot` nếu chưa có; trả câu trả lời bot. Lỗi AI → thông báo lỗi + gợi ý chuyển CSKH |
| POST | `/chat/conversations/:id/escalate` | A | Chuyển CSKH khi: bấm "Gặp nhân viên", bot không chắc 2 lần liên tiếp, hoặc nội dung khiếu nại/báo cáo. `status → waiting_cskh`, giữ toàn bộ `messages`. Khách phải đăng nhập (gắn hội thoại theo `guestSessionId` vào tài khoản) |
| POST | `/chat/conversations/landlord` | R | Body: `listingId`. Tìm/tạo hội thoại riêng theo renter + tin; trả `{ conversationId, conversation, created }`. Tạo mới transactionally thêm một `listing_card` snapshot và câu chào mẫu; lặp lại trả `created:false`, không gửi lại. Tin hidden/locked/hết phòng chỉ cho phép mở hội thoại đã tồn tại |
| POST | `/chat/conversations/appointment` | R, L (bên của lịch) | Body: `appointmentId`. Mở đúng hội thoại theo cặp renter/listing; nếu chưa có thì tạo transactionally với system entry, không giả lập tin của renter và không gửi lại listing card |
| POST | `/listings/:id/conversations` | R | Alias tương thích cho mở/lấy hội thoại landlord |
| GET | `/chat/conversations` | R, L | Query: `type=landlord, listingId, page=1, limit=20` (tối đa 50). Sắp theo `lastMessageAt` giảm dần; trả đối phương, tin liên quan, `lastMessage`, `unreadCount` và `meta.unreadCount` tổng |
| GET | `/chat/conversations/:id` | R, L (thành viên) | Metadata hội thoại dùng cho deep link và hội thoại ngoài trang inbox hiện tại |
| GET | `/chat/conversations/:id/messages` | A (thành viên) | Cursor: `before=<messageId>&limit=30` (tối đa 100); kết quả mới nhất trước, thứ tự ổn định theo thời gian và ID |
| POST | `/chat/conversations/:id/messages` | R, L (thành viên) | Body: `content` (1–4000 ký tự sau chuẩn hóa), giới hạn 30 tin/phút/tài khoản; dùng khi gửi REST hoặc dự phòng Socket |
| POST | `/chat/conversations/:id/read` | R, L (thành viên) | Đánh dấu đã đọc đến thời điểm hiện tại và phát `message:read` |
| POST | `/chat/conversations/:id/rate` | A | Body: `satisfaction` (1–5) sau khi CSKH đóng |

Tin nhắn landlord có `type=text|listing_card|system`; `listing_card.listingSnapshot` giữ `listingId, title, price, area, address, areaName, imageUrl, roomStatus` tại thời điểm gửi. Conversation lưu `lastMessage`, `lastMessageAt` và `readState[{userId,lastReadAt}]`. Tài khoản khóa không gửi được; chủ trọ không thể nhắn chính mình; người ngoài bị từ chối ở REST và Socket.

Socket.IO: client xác thực JWT và tự vào `user:<id>`. Sự kiện client `conversation:join`, `conversation:leave`, `message:send`, `typing:start`, `typing:stop`; server phát `message:new`, `conversation:updated`, `message:read`, `typing:start`, `typing:stop`. Việc join/typing kiểm tra thành viên. Tin mới khi người nhận không đang xem hội thoại tạo hoặc gộp notification chưa đọc `chat_new_message` theo conversation.

### 8.2. CSKH

| Method | Endpoint | Quyền | Mô tả |
| --- | --- | --- | --- |
| GET | `/cskh/conversations` | C, AD | Hàng đợi, lọc `status=waiting_cskh \| cskh_handling` |
| POST | `/cskh/conversations/:id/claim` | C | Nhận xử lý bằng cập nhật nguyên tử `{status:'waiting_cskh'} → {cskh_handling, assignedTo}`; người đến sau nhận `409` |
| POST | `/cskh/conversations/:id/close` | C | → `closed` |

---

## 9. Báo cáo vi phạm (luồng 5.2, 5.3)

| Method | Endpoint | Quyền | Mô tả |
| --- | --- | --- | --- |
| POST | `/reports` | R, L | Body: `targetType (listing\|review\|roommatePost\|comment), targetId, reason, note`. Một người báo cáo một đối tượng một lần (`409 ALREADY_REPORTED`) |
| GET | `/cskh/reports` | C, AD | Lọc `status=new \| processing` |
| POST | `/cskh/reports/:id/claim` | C | `new` → `processing` (nguyên tử, không nhận trùng) |
| POST | `/cskh/reports/:id/resolve` | C | Body: `action` (`reject` \| `warn` \| `resolved`), `note`. `warn` gửi thông báo nhắc chủ nội dung. Không có quyền ẩn/khóa |
| POST | `/cskh/reports/:id/escalate` | C | **Chuyển admin**. Body bắt buộc: `checked` (đã kiểm tra gì), `why` (vì sao cần admin), `proposal` (đề xuất). → `waiting_admin`; thông báo admin |
| GET | `/admin/reports` | AD | Lọc `status=waiting_admin`, `targetType` |
| GET | `/admin/reports/:id` | AD | Kèm mô tả của CSKH và đối tượng bị báo cáo |
| POST | `/admin/reports/:id/decision` | AD | Body: `action` (`hide` \| `lock` \| `reject`), `reason`. *Transaction*: `hide` → tin `locked (violation)` / ẩn đánh giá, bài, bình luận; `lock` → khóa tài khoản chủ nội dung; thông báo chủ nội dung + người báo cáo; ghi audit |
| POST | `/reports/:id/appeal` | A (chủ nội dung) | Body: `content`. Phản đối kết quả qua CSKH; tài khoản bị khóa dùng email hỗ trợ |
| POST | `/admin/reports/:id/appeal-review` | AD | Xem lại **một lần**. Body: `result`, `note` |

---

## 10. Thông báo (mục 8)

| Method | Endpoint | Quyền | Mô tả |
| --- | --- | --- | --- |
| GET | `/notifications` | A | Phân trang, hỗ trợ `unread=true`; trả `title`, `message`, `refType`, `refId`, `refStatus` và `unreadCount` |
| GET | `/notifications/unread-count` | A | Số trên chuông |
| POST | `/notifications/:id/read` | A | Đánh dấu đã đọc |
| POST | `/notifications/read-all` | A | Đọc hết |

Loại thông báo (`type`): `listing_submitted`, `listing_approved`, `listing_rejected`, `listing_revision_rejected`, `appointment_new`, `appointment_updated`, `appointment_reminder`, `appointment_deadline`, `appointment_expired`, `appointment_need_result`, `appointment_unconfirmed`, `tenancy_invited`, `tenancy_confirmed`, `post_liked` (gộp nhiều like), `post_commented`, `comment_replied`, `report_new`, `report_escalated`, `report_resolved`, `conversation_waiting`. Notification appointment có `refStatus` để điều hướng theo vai trò và mở đúng tab/thẻ qua `refId`.

---

## 11. Thống kê & nhật ký (luồng 7.3)

| Method | Endpoint | Quyền | Mô tả |
| --- | --- | --- | --- |
| GET | `/admin/stats/overview` | AD | Số tin theo `status` và khu vực, người dùng theo vai trò |
| GET | `/admin/stats/appointments` | AD | Số lịch theo trạng thái, tỉ lệ hủy sát giờ |
| GET | `/admin/stats/reports` | AD | Số báo cáo, thời gian xử lý trung bình |
| GET | `/admin/stats/search` | AD | Số lượt tìm bằng AI, tỉ lệ `fallback`, `durationMs` trung bình/p95, độ chính xác trên bộ 50 câu thử |
| GET | `/admin/audit-logs` | AD | Lọc `actorId, action, targetType, from, to` |

---

## 12. Socket.IO

Kết nối: `io(BASE_URL, { auth: { token?, guestSessionId? } })`. Xác thực JWT khi handshake; kiểm tra `users.status`. Khách chỉ được vào phòng `conversation:<id>` của hội thoại `bot` mang đúng `guestSessionId`.

Phòng: `user:<id>` (thông báo cá nhân) · `conversation:<id>` · `cskh:queue` (CSKH đang trực tuyến).

| Hướng | Sự kiện | Dữ liệu |
| --- | --- | --- |
| Client → Server | `conversation:join` | `{ conversationId }` |
| Client → Server | `message:send` | `{ conversationId, content }` |
| Client → Server | `typing` | `{ conversationId, isTyping }` |
| Server → Client | `message:new` | `{ message }` |
| Server → Client | `conversation:escalated` | `{ conversationId }` → phát vào `cskh:queue` |
| Server → Client | `conversation:claimed` | `{ conversationId, assignedTo }` |
| Server → Client | `conversation:closed` | `{ conversationId }` |
| Server → Client | `notification:new` | Notification đã lưu (`title`, `message`, `refType`, `refId`, `refStatus`) → phòng `user:<id>`; client tải lại REST khi tải trang để phục hồi khi mất socket |

Không có CSKH trực tuyến: hội thoại ở lại hàng đợi, người dùng nhận thông báo "sẽ phản hồi trong giờ làm việc".

---

## 13. Job nền (cron)

| Job | Chu kỳ gợi ý | Việc làm |
| --- | --- | --- |
| `expireAppointments` | 1 phút | `pending/counter` quá `respondBy` → `expired`, báo hai bên |
| `appointmentReminders` | 1 phút | Nhắc trước hẹn 24h/1h cho hai bên; deadline 2h cho bên cần phản hồi; cần chốt kết quả sau 1h cho hai bên |
| `markUnconfirmedAppointments` | 1 phút | `confirmed` quá 48 giờ sau giờ hẹn → `unconfirmed`, báo hai bên và gợi ý người thuê liên hệ CSKH |
| `expireTenancyInvites` | 1 giờ | `pending` quá 7 ngày → `expired` |
| `closeStaleRoommatePosts` | 1 ngày | `looking` quá 60 ngày không cập nhật → `closed` |
| TTL `viewHistory` | MongoDB tự chạy | Xóa sau 90 ngày |

---

## 14. Ma trận quyền tóm tắt

| Nhóm endpoint | G | R | L | C | AD |
| --- | --- | --- | --- | --- | --- |
| `GET /listings*`, `/areas`, `/amenities`, `/search/ai`, `/chat/bot/messages` | ✔ | ✔ | ✔ | ✔ | ✔ |
| `/me/saved`, `/appointments` (đặt), `/reviews`, `/tenancies/:id/accept` | | ✔ | | | |
| `/landlord/*`, `/tenancies` (gửi), xử lý lịch hẹn | | | ✔ | | |
| `/roommate-posts` (đăng) | | ✔ (có tenancy `active`) | | | |
| `like`, `comments`, `/reports`, `/chat/conversations/*` | | ✔ | ✔ | | |
| `/cskh/*` | | | | ✔ | ✔ |
| `/admin/*` | | | | | ✔ |

---

## 15. Endpoint và quy tắc mới

| Method | Endpoint | Quyền | Mô tả |
| --- | --- | --- | --- |
| GET | `/listings/:id/slots` | G | Query: `date=YYYY-MM-DD`. Trả khung 30 phút trong ngày, mỗi phần tử `{ time, available }`; false nếu đã qua giờ hoặc đã có lịch `confirmed` của tin. |
| GET | `/directions` | G | Query: `fromLat, fromLng, toListingId` hoặc `toLat, toLng`. Gọi OSRM, trả `geometry` GeoJSON, `distance`, `duration`. Timeout và giới hạn tần suất được cấu hình ở backend. |
| GET | `/listings/:id/reviews/eligibility` | A | Trả `canReview`, `appointmentId`, `review` của người dùng hiện tại. |
| PUT | `/reviews/:id` | R | Sửa đánh giá của chính người dùng; rating 1–5. |
| POST | `/listings/:id/conversations` | R | Tìm/tạo hội thoại `landlord` giữa người thuê, chủ tin và tin đăng; trả `conversationId`. Tin hidden/locked hoặc tài khoản bị khóa không tạo hội thoại mới. |
