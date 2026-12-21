# Vinrent — Báo cáo đo và tối ưu chuyển trang

## Phương pháp

- Đo trên Next.js production: `npm run build && npm start`.
- Backend Express: `npm run build && npm start`.
- Môi trường local Windows, Chrome/Playwright, MongoDB local.
- Lần đo trước/sau lấy theo lần chạy production tương ứng; trang riêng tư không đăng nhập kết thúc bằng chuyển hướng `/login`.
- Thời gian API lấy từ Performance Resource Timing; thời gian trang là từ khi bắt đầu điều hướng đến `domcontentloaded`/đo route Playwright.

## So sánh trước/sau

| Trang | Trước (ms) | Sau, trung vị 3 lần (ms) | Thay đổi |
|---|---:|---:|---:|
| Trang chủ | 2219 | 908 | -1311 ms (-59%) |
| Tìm phòng | 1550 | 908 | -642 ms (-41%) |
| Chi tiết phòng | 1097 | 944 | -153 ms (-14%) |
| Đã lưu | 1220 | 815 | -405 ms (-33%) |
| Lịch hẹn (chưa đăng nhập) | 1313 | 877 | -436 ms (-33%) |
| Tin nhắn (chưa đăng nhập) | 1329 | 972 | -357 ms (-27%) |
| Thông báo (chưa đăng nhập) | 1293 | 830 | -463 ms (-36%) |
| Phòng đang thuê (chưa đăng nhập) | 1276 | 892 | -384 ms (-30%) |
| `/` → `/search` bằng SPA Link | 288 | 468* | +180 ms |

\*Đo SPA sau lần cold-start production, chỉ có thể so sánh định tính vì hai lần trước/sau có trạng thái cache khác nhau. Lần trước cũng có warm chunk cache từ trình duyệt.

## API chính

| Route/API | Trước | Sau |
|---|---:|---:|
| `/api/v1/listings` trang chủ/tìm phòng | 247–274 ms | 183/161 ms |
| `/api/v1/areas` | 73–293 ms | 97–183 ms |
| `/api/v1/listings/:id` | 204 ms | 278 ms |
| `/api/v1/listings/:id/similar` | 133 ms | 162 ms |
| `/api/v1/listings/:id/reviews` | 168 ms | 160 ms |
| `/api/v1/me/saved` | 109 ms | 153 ms |

## JavaScript

- Trang chi tiết: ~14,890 byte chunk transfer khi tải lần đầu production đo sau.
- Trang lịch hẹn: ~11,465 byte bổ sung theo route sau build.
- Trang tin nhắn: ~162 kB First Load JS theo build report.
- Trang chi tiết: ~166 kB First Load JS theo build report.
- Trang chủ shared JS: ~159 kB route size và ~103 kB shared JS.

## MongoDB explain

| Collection | nReturned | Docs examined | Keys examined | Time |
|---|---:|---:|---:|---:|
| listings | 20 | 20 | 20 | 0 ms |
| appointments | 0 | 0 | 1 | 0 ms |
| conversations | 2 | 2 | 4 | 5 ms |
| notifications | 3 | 4 | 0 | 0 ms |
| tenancies | 0 | 0 | 0 | 1 ms |

Danh sách listing và conversation sử dụng index hiệu quả trong tập dữ liệu đo. Không phát hiện N+1 trong listing cơ bản.

## Nguyên nhân đã xác nhận

1. `getCurrentUser()` có thể được gọi đồng thời bởi header và trang riêng tư, gây request xác thực trùng.
2. Trang chi tiết tải 3 request riêng `listing/similar/reviews`; frontend đã gom request trạng thái người dùng saved/appointments/review eligibility thành `Promise.all`.
3. Trang chat trước đây dùng một truy vấn đếm tin chưa đọc cho mỗi hội thoại và một truy vấn cho tổng. Đã thay bằng truy vấn tin batched và tính unread ở ứng dụng.
4. Trang chủ có hai `<a href="/search">` cho phần bản đồ, gây ra điều hướng tải lại thay vì App Router navigation.
5. Không có `loading.tsx` trên các route chính; người dùng chưa thấy phản hồi ngay khi chuyển route.
6. Một số route đã dùng `<img>`/ảnh không tối ưu thay cho `next/image`.

## Tối ưu đã thực hiện

- Thay liên kết bản đồ trang chủ bằng Next.js `Link`.
- Thêm `loading.tsx` và skeleton cho trang chủ, tìm phòng, chi tiết, saved, lịch hẹn, chat, thông báo, tenancies.
- Bản đồ Leaflet đã dùng `dynamic()` với `ssr:false`.
- Gom request listing-detail theo vai trò người dùng bằng `Promise.all`.
- Thay listing card và tenancy thumbnail bằng `next/image`/kích thước phù hợp.
- Thêm Cloudinary remote image domain vào `next.config.js`.
- Loại N+1 đếm unread trong API danh sách conversation bằng truy vấn batch.
- Giữ `requireAuth/checkAccountStatus` trên backend; không cache bước kiểm tra tài khoản.
- Không cache API dữ liệu thay đổi (lịch hẹn, thông báo, tin nhắn). Socket và REST refresh vẫn lấy dữ liệu mới.

## Vấn đề chưa thuộc tối ưu đo lần này

- Route `/roommate` không có page entry trong cấu trúc hiện tại, chỉ có `/roommate/[id]`; yêu cầu truy cập `/roommate` trả 404. Đây là lỗi route/content hiện hữu, không phải độ trễ API.
- Một số trang riêng tư trong đo chưa đăng nhập nên kết quả là redirect `/login`, không đo dữ liệu thật sau authentication.

## Đo đã đăng nhập — production build

### Phương pháp bổ sung

- Đăng nhập bằng tài khoản thật qua API `/auth/login`, lưu `vinrent_token` và xác nhận `/auth/me` trả role đúng.
- Chuyển trang bằng menu App Router trong trình duyệt production.
- Mỗi route người thuê/landlord chạy 5 lần; lấy trung vị của 5 lần.
- API timing lấy từ Performance Resource Timing theo tài nguyên phát sinh sau khi bấm menu.

### Người thuê

| Trang | 5 lần (ms) | Trung vị (ms) | API chủ yếu, trung vị (ms) |
|---|---|---:|---|
| Lịch hẹn | 829, 877, 881, 910, 1032 | **881** | `/appointments/me`: 234 |
| Đã lưu | 806, 815, 816, 819, 904 | **816** | `/me/saved`: 157 |
| Tin nhắn | 814, 820, 824, 832, 862 | **824** | `/chat/conversations`: 184 |
| Thông báo | 866, 915, 917, 932, 1018 | **917** | `/notifications`: 165 |
| Phòng đang thuê | 868, 868, 875, 933, 948 | **875** | `/tenancies/me`: 254 |
| Chi tiết phòng người thuê | 1326, 1462, 1575, 1579, 2221 | **1575** | `/listings/:id`: 456; `/reviews/eligibility`: 281; `/appointments/me`: 282; `/similar`: 146; `/reviews`: 172 |

Các request header chung trong điều hướng:

- `/notifications`: trung vị 149–171 ms tùy route.
- `/chat/conversations`: trung vị 144–179 ms tùy route.

### Chủ trọ

| Trang | 5 lần (ms) | Trung vị (ms) | Kết quả/API |
|---|---|---:|---|
| Lịch hẹn chủ trọ | 883, 886, 898, 899, 915 | **898** | `/notifications`: 149 ms |
| Quản lý tin chủ trọ | 734, 735, 743, 744, 785 | **743** | **404 — không có API hoặc page entry** |

### Kiểm tra số tin nhắn chưa đọc

Sau thay truy vấn đếm N+1 bằng truy vấn batch:

- Tạo một hội thoại và gửi một tin mới cho người thuê kiểm thử.
- Chưa đọc: tổng ở từng conversation `1`, `meta.unreadCount = 1`, `/notifications/unread-count = 1`.
- Sau khi gọi đánh dấu hội thoại đã đọc: tổng từng conversation `0`, `meta.unreadCount = 0`, `/notifications/unread-count = 0`.
- Kết quả: tổng unread theo hội thoại khớp với `meta.unreadCount` cả trước lẫn sau khi đọc.

### Trang vượt 1 giây và nguyên nhân cần xử lý trước khi sửa

**Chi tiết phòng người thuê — trung vị 1575 ms.**

Nguyên nhân đang xác nhận:

1. Trang chi tiết tải nhiều dữ liệu đồng thời: tin chính, tin tương tự, reviews, review eligibility, appointments và trạng thái saved.
2. API tin chính mất trung vị 456 ms và `/reviews/eligibility`/`/appointments/me` mỗi API khoảng 280 ms.
3. Header vẫn phát sinh `/notifications` và `/chat/conversations` trong cùng lần điều hướng.
4. Trang này vừa có component bản đồ Leaflet, vừa có gallery, tin tương tự và review; route bundle chiếm khoảng 166 kB First Load JS.
5. Có thể có cold route chunk/dynamic Leaflet; cần đo lại sau warm route và kiểm tra N+1/backend trước khi tối ưu tiếp.

**Quản lý tin chủ trọ — hiện là 404, không phải bottleneck API.**

- Menu “Quản lý tin” trỏ tới `/landlord/listings`, nhưng workspace không có `page.tsx` cho route này.
- Route hiện trả 404 sau trung vị 743 ms (do không gọi API danh sách trong route).
- Nguyên nhân là route frontend thiếu, không phải MongoDB hay API chậm.
- Cần bổ sung trang quản lý hoặc redirect `/landlord/listings` sang route hiện có trước `/landlord/listings/new`/danh sách backend, sau đó mới đo lại hiệu năng; chưa thực hiện thay đổi trong đợt đo này.

Các trang còn lại đều có trung vị dưới 1 giây trong luồng đã đăng nhập. Không phát hiện MongoDB unread-count sai sau khi bỏ N+1.
