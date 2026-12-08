# Đưa RBAC lên web: Render + MongoDB Atlas

Render chạy cả frontend và backend. MongoDB Atlas lưu database lâu dài. Không dùng `npm run demo` trên web.

## 1. Tạo MongoDB Atlas

1. Đăng ký hoặc đăng nhập tại [MongoDB Atlas](https://www.mongodb.com/cloud/atlas/register).
2. Tạo project/cluster, chọn gói **Free**. Có thể chọn khu vực Singapore để gần service Render trong cấu hình này nếu Atlas có lựa chọn đó.
3. Tạo **Database User** (tài khoản truy cập database, khác tài khoản đăng nhập Atlas). Cho phép user đọc/ghi database `rbac_fullstack`.
4. Chọn **Connect → Drivers → Node.js** và sao chép connection string. Đặt tên database ngay trước dấu `?`:

   ```text
   mongodb+srv://<database-user>:<database-password>@<cluster-host>/rbac_fullstack?retryWrites=true&w=majority
   ```

   Thay các phần trong `<...>` bằng thông tin Atlas cấp. Mật khẩu có ký tự đặc biệt phải URL-encode trong URI, ví dụ `@` thành `%40`. Mật khẩu database này khác mật khẩu đăng nhập ứng dụng RBAC.

5. Trong **Network Access / IP Access List**, cho phép IP dùng để kết nối. Bước 4 bên dưới sẽ thêm các dải IP của Render.

[Tài liệu kết nối Atlas](https://www.mongodb.com/docs/atlas/connect-to-database-deployment/) và [mật khẩu trong connection string](https://www.mongodb.com/docs/atlas/troubleshoot-connection/).

## 2. Đưa mã nguồn lên GitHub

Repository phải có cấu trúc gốc như sau; không đặt riêng `backend/` làm thư mục gốc khi tạo service:

```text
render.yaml
backend/
  package.json
  package-lock.json
  server.js
  seed.js
  ...
frontend/
  index.html
```

Đưa các file mã nguồn lên GitHub sau khi giải nén nếu dùng bản ZIP. Không chỉ upload nguyên file ZIP. Không upload `.env` hoặc `node_modules/`; `.gitignore` đã bỏ qua hai mục này.

## 3. Tạo service Render bằng cấu hình có sẵn

1. Đăng nhập [Render Dashboard](https://dashboard.render.com/) bằng GitHub.
2. Chọn **New → Blueprint**, kết nối repository của dự án. Render đọc `render.yaml` tại thư mục gốc.
3. Cấu hình có sẵn chọn Node.js, một web service gói Free, khu vực Singapore. Kiểm tra lại plan trước khi tạo.
4. Điền các biến Render yêu cầu:

| Biến                  | Điền gì                                                                              |
| --------------------- | ------------------------------------------------------------------------------------ |
| `MONGODB_URI`         | URI Atlas ở bước 1, có database `rbac_fullstack`                                     |
| `SEED_ADMIN_PASSWORD` | Tự đặt mật khẩu đăng nhập admin: ít nhất 8 ký tự, có chữ hoa, chữ số, ký tự đặc biệt |
| `SEED_DEMO_PASSWORD`  | Tự đặt mật khẩu mạnh cho các tài khoản mẫu ngoài admin                               |

`JWT_SECRET` được Blueprint tạo ngẫu nhiên. `NODE_ENV=production`, Node.js 22, TTL 3600 và tên/email admin của Lâm đã có trong `render.yaml`. Render tự cung cấp `PORT`.

Các mật khẩu seed chỉ dùng khi **tạo tài khoản mới**. Chạy lại không đặt lại mật khẩu tài khoản đã có. Vì vậy đặt mật khẩu mong muốn trước lần seed Atlas đầu tiên. Trên web không hiển thị nút điền tài khoản demo; đăng nhập bằng mật khẩu đã đặt trên Render.

[Tài liệu Blueprint](https://render.com/docs/blueprint-spec) và [triển khai Express](https://render.com/docs/deploy-node-express-app).

Nếu dùng **New → Web Service** thay Blueprint, điền:

| Cấu hình           | Giá trị                                 |
| ------------------ | --------------------------------------- |
| Language / Runtime | Node                                    |
| Root Directory     | Để trống                                |
| Build Command      | `npm --prefix backend ci --omit=dev`    |
| Start Command      | `npm --prefix backend run start:deploy` |
| Health Check Path  | `/`                                     |
| Instance Type      | Free                                    |

Thêm các biến ở bảng trên và `NODE_ENV=production`, `NODE_VERSION=22`, `JWT_SECRET` (chuỗi ngẫu nhiên dài), `SEED_ADMIN_NAME=Nguyễn Đức Lâm`, `SEED_ADMIN_EMAIL=lam.nd235360@sis.hust.edu.vn`. Không đặt `PORT` thành cổng MongoDB.

## 4. Cho Render kết nối được Atlas

1. Sau khi service đã được tạo, mở service đó trên Render.
2. Chọn **Connect → Outbound**, sao chép **tất cả** các dải IP/CIDR.
3. Trong Atlas **Network Access / IP Access List**, thêm các dải IP đó.
4. Nếu lần deploy đầu thất bại vì chưa có IP được phép, trên Render chọn **Manual Deploy → Deploy latest commit** sau khi thêm IP.

Đây là các bước theo [hướng dẫn outbound IP của Render](https://render.com/docs/outbound-ip-addresses) và [kết nối Render với Atlas](https://render.com/docs/connect-to-mongodb-atlas).

## 5. Kiểm tra và nộp link

Khi Render báo **Live**, mở URL `https://<ten-service>.onrender.com` mà Render hiển thị.

- Đăng nhập admin bằng `lam.nd235360@sis.hust.edu.vn` và `SEED_ADMIN_PASSWORD` đã đặt.
- Đăng nhập `manager@example.com`, `auditor@example.com`, `member@example.com` bằng `SEED_DEMO_PASSWORD` đã đặt để kiểm tra các quyền.
- Thử tạo/sửa/khóa một user, tải lại trang để xác nhận dữ liệu còn trong Atlas.
- Dùng Postman: đặt `baseUrl=https://<ten-service>.onrender.com/api/v1`, cập nhật các mật khẩu trong collection variables theo mật khẩu seed mới trước khi chạy T01–T24.

Không cần sửa địa chỉ API thủ công: frontend tự dùng domain hiện tại khi deploy. Nếu chạy frontend riêng bằng Live Server trên localhost, frontend vẫn gọi backend ở cổng 3001; có thể override bằng `window.RBAC_API_BASE`.

Render Free có thể tạm dừng sau 15 phút không có truy cập; lượt mở sau đó có thể mất khoảng một phút để khởi động. Dữ liệu nằm trên Atlas nên không mất theo lần khởi động lại của Render. Xem [giới hạn gói Free](https://render.com/docs/free).

## Lỗi thường gặp

| Hiện tượng                          | Kiểm tra                                                                             |
| ----------------------------------- | ------------------------------------------------------------------------------------ |
| Log báo thiếu mật khẩu production   | Đã điền cả `SEED_ADMIN_PASSWORD` và `SEED_DEMO_PASSWORD`, đủ mạnh                    |
| MongoDB authentication failed       | Database User, mật khẩu URL-encode và URI Atlas                                      |
| MongoDB server selection timeout    | IP Access List đã có đủ các dải outbound của Render; cluster đã sẵn sàng             |
| Đăng nhập trả 401 dù seed không lỗi | Mật khẩu được đặt lúc tạo user lần đầu; đổi biến seed không đổi tài khoản đã tồn tại |
| Website vẫn gọi localhost           | Repository/deploy đã chứa frontend mới dùng API cùng domain                          |
| Trang tải lâu ở lần đầu             | Chờ service Free khởi động lại sau thời gian không truy cập                          |
