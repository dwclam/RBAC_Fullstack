# Fullstack RBAC — Nguyễn Đức Lâm · 20235360

Ứng dụng quản lý người dùng và vai trò theo đề **Ex3. Fullstack RBAC - 20261**: Node.js/Express, MongoDB/Mongoose, JWT, React CDN và Axios. API tại `http://localhost:3001/api/v1`; giao diện tại `http://localhost:3001`.

## Chạy nhanh

Yêu cầu Node.js 20 trở lên (đã dùng Node.js 22 khi kiểm tra).

```bash
cd backend
npm ci
npm run demo
```

Chế độ demo khởi động một tiến trình MongoDB thật bằng `mongodb-memory-server`, seed và phục vụ giao diện/API. Lần đầu cần Internet để tải MongoDB; các lần sau dùng binary đã lưu trong cache tự động. **Dữ liệu demo mất khi dừng tiến trình.** Dùng cách bên dưới nếu muốn lưu dữ liệu lâu dài.

| Tài khoản mẫu                | Email                        | Mật khẩu demo |
| ---------------------------- | ---------------------------- | ------------- |
| Super-admin — Nguyễn Đức Lâm | lam.nd235360@sis.hust.edu.vn | Admin@2026    |
| Quản lý người dùng           | manager@example.com          | Manager@2026  |
| Kiểm toán viên               | auditor@example.com          | Auditor@2026  |
| Thành viên                   | member@example.com           | Member@2026   |
| Tài khoản bị khóa            | locked@example.com           | Locked@2026   |

Các mật khẩu trên chỉ dùng cho dữ liệu bài tập. Seed không đặt lại mật khẩu hoặc quyền của tài khoản đã tồn tại khi chạy lại.

## Chạy với MongoDB lưu bền

1. Khởi động MongoDB cục bộ hoặc dùng URI MongoDB của bạn.
2. Sao chép `backend/.env.example` thành `backend/.env` và điền cấu hình. File ví dụ không chứa secret thật; `.env` đã được bỏ qua trong Git.

```dotenv
PORT=3001
MONGODB_URI=mongodb://127.0.0.1:27017/rbac_fullstack
JWT_SECRET=<chuỗi-ngẫu-nhiên-dài-ít-nhất-32-ký-tự>
ACCESS_TOKEN_TTL=3600
CORS_ORIGINS=http://localhost:3001,http://127.0.0.1:3001
SEED_ADMIN_NAME=Nguyễn Đức Lâm
SEED_ADMIN_EMAIL=lam.nd235360@sis.hust.edu.vn
SEED_ADMIN_PASSWORD=<mật-khẩu-mạnh-của-bạn>
```

```bash
cd backend
npm ci
npm run seed
npm start
```

Giao diện được Express phục vụ trực tiếp. Có thể dùng Live Server cho thư mục `frontend/`; khi đó thêm origin của Live Server vào `CORS_ORIGINS`. Để chấm giao diện với backend khác, đổi duy nhất hằng `API_BASE` trong `frontend/index.html` hoặc đặt `window.RBAC_API_BASE` trước script ứng dụng. Không mở bằng `file://`.

## Triển khai lên web

Dùng **Render + MongoDB Atlas** theo [DEPLOY.md](DEPLOY.md). File `render.yaml` đã cấu hình service, lệnh build/start và các biến cần điền.

## Chạy bằng Docker Compose

Docker và Docker Compose cần đang hoạt động. Tại thư mục gốc:

```bash
export JWT_SECRET="$(openssl rand -hex 32)"
export SEED_ADMIN_PASSWORD='Admin@2026'
docker compose up -d --build
docker compose exec app node seed.js
```

Mở `http://localhost:3001`. MongoDB lưu dữ liệu trong volume `mongo_data`; không mở cổng MongoDB ra máy chủ. Dừng dịch vụ bằng `docker compose down` (giữ volume).

## Kiểm thử

```bash
cd backend
npm test
npm run demo
# Mở terminal khác, tại backend:
npm run check:ui
```

Kết quả kiểm tra: **38/38 test tích hợp**, **40 request / 87 kiểm tra Postman** và kiểm tra trình duyệt với **4 vai trò** đã thành công. Đã kiểm tra CRUD người dùng/vai trò, gán vai trò, khóa/mở khóa, hết phiên khi xóa token và bố cục mobile. Docker Compose được cung cấp để chạy triển khai; chưa chạy Docker Compose trong môi trường này.

Bộ test tích hợp dùng cơ sở dữ liệu riêng, chạy API HTTP qua Supertest và MongoDB thật. Bộ kiểm tra giao diện dùng Chrome đã cài trên máy (`CHROME_PATH` để đổi đường dẫn), tạo ảnh của ba vai trò trong `output/screenshots/`. Có thể đặt `RBAC_BASE_URL` khi ứng dụng chạy ở địa chỉ khác.

Postman: import collection trong `postman/`, dùng `baseUrl=http://localhost:3001/api/v1`, chỉnh `adminEmail`/mật khẩu nếu đổi seed, rồi chạy toàn bộ collection theo thứ tự. Phần chuẩn bị tạo dữ liệu và lấy token/ID; các mục T01–T24 có kiểm tra HTTP status. Các ca T15/T17 chủ động gỡ quyền/xóa mềm tài khoản thử; chạy trên dữ liệu bài tập.

## Nội dung đã triển khai

| Nhóm               | Tính năng                                                                                                                                                                     |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Xác thực           | `POST /auth/tokens`, `GET /me`; JWT chỉ mang `sub` và thời gian; bcrypt; token trong sessionStorage                                                                           |
| Người dùng         | Danh sách, tìm kiếm, lọc trạng thái/vai trò, sắp xếp, phân trang; xem chi tiết, tạo, PATCH, khóa/mở khóa, xóa mềm                                                             |
| Vai trò người dùng | Xem, gán/gỡ idempotent; gán nhiều vai trò và báo kết quả từng thao tác bằng `Promise.allSettled`                                                                              |
| Vai trò            | Danh sách có `userCount`, chi tiết, tạo/sửa/xóa; xem/thay toàn bộ bộ quyền                                                                                                    |
| Danh mục quyền     | 10 quyền cố định, seed; chỉ đọc, lọc theo resource                                                                                                                            |
| Giao diện          | Bố cục đơn giản gồm form, bảng và tab. Đăng nhập, Người dùng, Vai trò, Hồ sơ; hiển thị theo quyền, modal, xác nhận xóa, toast, trạng thái đang tải/lỗi/rỗng, responsive 768px |
| API                | Response thống nhất, `id`, ISO date, mã lỗi theo đề, `Location` khi tạo, 204 không body, CORS OPTIONS                                                                         |

Ứng dụng chạy một tiến trình API; các thao tác ghi được tuần tự hóa để bảo vệ super-admin cuối cùng và quan hệ vai trò/người dùng. Nếu triển khai nhiều tiến trình API, cần dùng transaction hoặc khóa phân tán cho các bất biến này.

Các quy tắc BR-01 đến BR-09 được thực thi ở backend: email vẫn duy nhất sau xóa mềm; chặn gán/gỡ/cấp quyền vượt quyền; chặn tự khóa/xóa/gỡ vai trò; bảo vệ super-admin cuối cùng; bảo vệ quyền/vòng đời vai trò hệ thống; không xóa vai trò đang dùng; đọc quyền hiện hành từ CSDL mỗi request; chặn tài khoản locked/deleted; bỏ qua thông tin phân quyền tự khai ở header.

## Cấu trúc

```text
backend/
  app.js, server.js, seed.js
  config/, models/, middleware/, routes/, utils/
  test/
  .env.example, package.json, package-lock.json
frontend/
  index.html
postman/
  ...postman_collection.json
scripts/
  demo.cjs, check-ui.cjs
output/screenshots/
Dockerfile, compose.yaml
```

## Dữ liệu cần hoàn thiện trước khi nộp

Tài khoản super-admin đã dùng tên/email thật do bạn cung cấp. Tên/email các thành viên nhóm, user-manager, auditor và các bạn ngồi gần hiện là dữ liệu minh họa; thay trong danh sách seed trước khi seed CSDL mới. Có vai trò tùy chỉnh được gán sẵn để đáp ứng yêu cầu dữ liệu tối thiểu.

Nộp mã nguồn `backend/` (bỏ `node_modules/`, `.env`), `frontend/index.html`, `.env.example`, collection Postman và ảnh giao diện ba vai trò. Không cần nộp các binary MongoDB/cache. Các phần cộng điểm như refresh token, đổi mật khẩu và triển khai online không nằm trong phạm vi bắt buộc của bản này.

## Ghi chú để giải thích bài

- Quyền hiệu lực là hợp các quyền của mọi vai trò. Route kiểm tra permission, chỉ dùng mã `super-admin` cho bất biến “còn ít nhất một super-admin”.
- JWT không chứa quyền: nếu vai trò bị gỡ, token cũ mất quyền ngay ở request tiếp theo.
- 401 là chưa xác thực, 403 là người gọi bị cấm, 409 là xung đột trạng thái dữ liệu.
- PATCH chỉ cập nhật trường gửi lên; whitelist ngăn sửa mật khẩu/vai trò qua đường cập nhật thông tin.
- `$addToSet`/`$pull` giúp gán/gỡ vai trò idempotent; tìm kiếm phải escape regex.
- Ẩn nút là hành vi giao diện; backend vẫn kiểm tra mọi thao tác độc lập với frontend.
