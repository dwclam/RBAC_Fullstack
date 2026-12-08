# Kiểm thử API bằng Postman

Import `RBAC-T01-T24.postman_collection.json` vào Postman, mở **Variables** và kiểm tra `baseUrl`, email và mật khẩu bốn tài khoản. Tài khoản admin mặc định là `lam.nd235360@sis.hust.edu.vn` / `Admin@2026`.

Chạy **Collection Runner** với toàn bộ collection, đúng thứ tự **Setup → Test cases T01–T24 → Cleanup**. Mỗi request có script kiểm tra HTTP status; các lỗi kiểm tra thêm `error.code`. Các case có nhiều bước (T13, T15, T17) được tách thành nhiều request để quan sát từng response. Tất cả token, ID người dùng và ID vai trò được lấy tự động khi chạy.

Collection tạo người dùng/vai trò thử nghiệm; T15 tạm gỡ rồi gán lại vai trò của tài khoản manager. Dùng CSDL phát triển/kiểm thử. Nếu dừng giữa T15.1 và T15.3, chạy lại request T15.3 để khôi phục vai trò. Nếu dừng trước Cleanup, chạy hai request Cleanup theo thứ tự.

Các người dùng được xóa mềm nên email thử nghiệm được đặt theo thời gian chạy để có thể chạy collection nhiều lần mà không trùng email.

Nếu đã cài Newman, có thể chạy từ thư mục gốc dự án:

```bash
newman run postman/RBAC-T01-T24.postman_collection.json
```

Các tài khoản có thể thay qua collection variables hoặc tùy chọn `--env-var` của Newman. Bộ test tự động riêng trong `backend/test/api.test.js` sử dụng MongoDB tạm thời, không phụ thuộc dữ liệu đang chạy của ứng dụng.
