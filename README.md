# Fullstack RBAC — Nguyễn Đức Lâm · 20235360

Node.js/Express, MongoDB/Mongoose; frontend React CDN và Axios.

## Chạy trên máy

Cần Node.js 20 trở lên. Tạo `backend/.env` từ `backend/.env.example` nếu chưa có; giữ nguyên `.env` hiện tại đã kết nối Atlas.

Các biến chính: `MONGODB_URI`, `JWT_SECRET`, `SEED_ADMIN_NAME`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_DEMO_PASSWORD`. Hai mật khẩu seed cần ít nhất 8 ký tự, có chữ hoa, số và ký tự đặc biệt. Đặt mật khẩu mong muốn trước lần seed đầu tiên; chạy lại seed không đổi mật khẩu tài khoản đã có.

```bash
cd backend
npm ci
npm run seed
npm start
```

Mở `http://localhost:3001`. API: `http://localhost:3001/api/v1`. Chạy `npm run dev` nếu muốn server tự khởi động lại khi sửa mã.

| Tài khoản | Email | Mật khẩu |
| --- | --- | --- |
| Super-admin | lam.nd235360@sis.hust.edu.vn | `SEED_ADMIN_PASSWORD` khi tạo user |
| User-manager | manager@example.com | `SEED_DEMO_PASSWORD` khi tạo user |
| Auditor | auditor@example.com | `SEED_DEMO_PASSWORD` khi tạo user |
| Member | member@example.com | `SEED_DEMO_PASSWORD` khi tạo user |

Nếu chưa đặt `SEED_DEMO_PASSWORD` khi seed trong development, mật khẩu mặc định lần lượt là `Manager@2026`, `Auditor@2026`, `Member@2026`. Production bắt buộc đặt cả hai biến mật khẩu.

## Deploy Render + Atlas

1. Đưa mã nguồn lên GitHub, giữ `backend/`, `frontend/` và `render.yaml` cùng thư mục gốc. Không đưa `.env`, `node_modules/` lên GitHub.
2. Trên Render chọn **New → Blueprint**, kết nối repo, nhánh `main`. `render.yaml` cấu hình service Free, build và start. Điền `MONGODB_URI` Atlas, `SEED_ADMIN_PASSWORD`, `SEED_DEMO_PASSWORD`; `JWT_SECRET` được tạo ngẫu nhiên.
3. Mở service Render → **Connect → Outbound**, thêm tất cả dải IP vào Atlas **Network Access / IP Access List**. Nếu lần đầu lỗi kết nối, chọn **Manual Deploy → Deploy latest commit** sau khi thêm IP.
4. Khi báo **Live**, mở URL Render cấp. Lệnh `start:deploy` tự seed rồi chạy server. Chạy một instance API.

Frontend tự gọi API cùng domain khi deploy. Khi dùng backend khác, đặt `window.RBAC_API_BASE` hoặc đổi `API_BASE` trong `frontend/index.html`.

## Kiểm thử và nộp bài

- `cd backend` rồi `npm test`: kiểm thử backend bằng database riêng.
- Import `postman/RBAC-T01-T24.postman_collection.json`; chỉnh `baseUrl` và mật khẩu theo môi trường. Chạy **Setup → T01–T24 → Cleanup**. Nếu dừng giữa T15, chạy bước khôi phục vai trò manager trước khi thử tiếp.
- Khi nộp: backend (bỏ `node_modules/`, `.env`), `frontend/index.html`, `.env.example`, collection Postman và ảnh ba vai trò.
- Tên/email các thành viên nhóm trong `backend/seed.js` hiện vẫn là dữ liệu mẫu.
