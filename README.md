# Vinrent – Web tìm nhà trọ tích hợp AI

Stack: Next.js + Tailwind (frontend) · Node.js/Express + TypeScript + Mongoose (backend) · MongoDB · Socket.IO · Leaflet/OSM · Cloudinary · LLM API (Gemini/OpenAI).

Thiết kế API đầy đủ: [`docs/API.md`](docs/API.md)

## 1. Cấu trúc thư mục

```
vinrent/
├── docs/
│   ├── API.md                  # Thiết kế API (endpoint, quyền, socket, job nền)
│   ├── diagrams/               # Activity, Sequence, ERD (xuất từ công cụ vẽ)
│   └── database/               # Ghi chú collection, chỉ mục
│
├── backend/
│   ├── src/
│   │   ├── app.ts, server.ts   # Khởi tạo Express, gắn route, khởi động server + Socket.IO
│   │   ├── config/             # env, db, cloudinary, llm, rateLimit
│   │   ├── constants/          # roles, statuses, errorCodes
│   │   ├── middlewares/        # auth, requireRole, checkAccountStatus, validate, rateLimiter, errorHandler, upload
│   │   ├── utils/              # apiResponse, appError, pagination, geo, phoneDetector, slots, transaction
│   │   ├── sockets/            # chat.socket, notification.socket
│   │   ├── jobs/               # cron: hết hạn lịch hẹn, lời mời thuê, đóng bài ở ghép
│   │   ├── types/
│   │   └── modules/            # MỖI MODULE: routes · controller · service · validation · *.model
│   │       ├── auth/
│   │       ├── users/          (user.model)
│   │       ├── areas/          (area.model)
│   │       ├── amenities/      (amenity.model, amenityType.model)
│   │       ├── listings/       (listing.model)
│   │       ├── uploads/
│   │       ├── search/         (searchLog.model) + ai/ (LLM, validator, areaResolver) + scoring/
│   │       ├── saved/          (savedListing.model)
│   │       ├── history/        (viewHistory.model)
│   │       ├── appointments/   (appointment.model)
│   │       ├── reviews/        (review.model)
│   │       ├── tenancies/      (tenancy.model)
│   │       ├── roommate/       (roommatePost.model, like.model, comment.model)
│   │       ├── chat/           (conversation.model, message.model) + bot/
│   │       ├── reports/        (report.model)
│   │       ├── notifications/  (notification.model)
│   │       ├── audit/          (auditLog.model)
│   │       └── stats/
│   ├── scripts/                # seed dữ liệu, import OSM, tạo bộ 50 câu thử AI
│   └── tests/                  # unit, integration
│
├── frontend/
│   ├── public/
│   └── src/
│       ├── app/                # Next.js App Router, chia theo vai trò (route group)
│       │   ├── (public)/       # trang chủ, search, listings/[id], roommate, login, register, verify-email
│       │   ├── (renter)/me/    # saved, appointments, tenancies, roommate-posts, chat, history, reviews
│       │   ├── (landlord)/landlord/  # listings (+new, [id]/edit), appointments, tenants, chat
│       │   ├── (cskh)/cskh/    # conversations, reports
│       │   ├── (admin)/admin/  # listings, users, reports, areas, amenities, stats, audit-logs
│       │   └── notifications/
│       ├── features/           # logic theo chức năng: components · api · hooks · types
│       │   └── auth, listings, search, map, appointments, reviews, tenancies,
│       │       roommate, chat, reports, notifications, admin
│       ├── components/         # ui (nút, form), layout, map (Leaflet), common
│       ├── lib/                # apiClient (axios + JWT), socket, auth, formatters
│       ├── store/              # authStore, notificationStore, chatStore
│       ├── hooks/ · types/ · styles/
│
├── docker-compose.yml          # MongoDB (replica set cho transaction), backend, frontend
└── README.md
```

## 2. Quy ước để dễ sửa sau này

- **Muốn đổi một chức năng** → mở đúng thư mục module (backend) hoặc feature (frontend); không phải lục nhiều nơi.
- **Backend:** `routes` chỉ khai báo đường dẫn + middleware quyền; `controller` nhận/trả HTTP; `service` chứa nghiệp vụ và transaction; `validation` kiểm tra đầu vào; `model` là schema Mongoose (khớp tài liệu *Collection MongoDB*).
- **Frontend:** `app/` chỉ chứa trang (mỏng); logic gọi API nằm ở `features/<tên>/api`, giao diện tái dùng ở `features/<tên>/components`.
- **Hằng số** (trạng thái, mã lỗi, vai trò) đặt ở `backend/src/constants` và dùng chung, không viết chuỗi cứng rải rác.
- **Giá trị tinh chỉnh** (trọng số điểm 0,4/0,35/0,25, ngưỡng 2000 m, giới hạn 3 lịch, hạn 24 giờ) nên để ở `config` hoặc `constants`.
- Dữ liệu OpenStreetMap được phân phối theo giấy phép ODbL; bản đồ phải hiển thị ghi công **© OpenStreetMap contributors**.

## 3. Ánh xạ collection ↔ module

| Collection | Module backend |
| --- | --- |
| users | users, auth |
| areas | areas |
| amenityTypes, amenities | amenities |
| listings | listings |
| appointments | appointments |
| reviews | reviews |
| tenancies | tenancies |
| savedListings | saved |
| viewHistory | history |
| roommatePosts, likes, comments | roommate |
| conversations, messages | chat |
| reports | reports |
| notifications | notifications |
| searchLogs | search |
| auditLogs | audit |

## Tin đăng demo

`cd backend && npm run seed:listings` tạo 200 tin đăng `[DEMO]` từ tài khoản demo, dựa trên tọa độ tiện ích OSM và ảnh URL giữ chỗ; thêm `-- --purge` để chỉ xóa các tin `[DEMO]` thuộc tài khoản đó. `areaId` được chọn ngẫu nhiên trong danh sách phường đã seed nên **không khớp tọa độ**: dữ liệu khu vực hiện chưa có ranh giới phường để xác định quan hệ này. Seed bị chặn ở production trừ khi có `SEED_ALLOW_PRODUCTION=true`.

## 4. Chạy thử backend

```bash
docker compose up -d mongodb
cd backend
cp .env.example .env      # điền MONGODB_URI và JWT_SECRET (>= 16 ký tự)
npm install
npm run dev               # http://localhost:4000/api/v1
npm test                  # cần tải được MongoDB cho mongodb-memory-server
```

Chưa cấu hình `SMTP_HOST` thì liên kết xác thực email được in ra console (chỉ khi không phải production).

## 5. Thứ tự làm gợi ý (khớp kế hoạch 10 tuần)

1. Tuần 4: `auth`, `users`, `areas`, `amenities`, `listings`, `uploads`, admin duyệt tin
2. Tuần 5: `GET /listings`, `map`, tính `nearby`, import OSM
3. Tuần 6: `search/ai` + bộ 50 câu thử
4. Tuần 7: `appointments`, `notifications`, `reports`, `reviews`
5. Tuần 8: `tenancies`, `roommate`, `chat` (Socket.IO), chatbot, CSKH
6. Tuần 9: `history` + gợi ý tương tự, `stats`, kiểm thử, triển khai
