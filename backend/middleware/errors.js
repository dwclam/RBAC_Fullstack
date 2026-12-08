const { fail, detail } = require('../utils/http');
function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error.type === 'entity.parse.failed') return fail(res, 400, 'MALFORMED_JSON', 'Body không phải JSON hợp lệ.');
  if (error.type === 'entity.too.large') return fail(res, 400, 'VALIDATION_ERROR', 'Body vượt quá dung lượng cho phép.');
  if (error.code === 11000) {
    const email = Object.hasOwn(error.keyPattern || {}, 'email');
    return fail(res, 409, email ? 'EMAIL_ALREADY_EXISTS' : 'ROLE_CODE_EXISTS', email ? 'Email đã được sử dụng.' : 'Mã vai trò đã tồn tại.');
  }
  if (error.name === 'ValidationError') {
    const details = Object.values(error.errors).map(item => detail(item.path, 'INVALID_VALUE', `Trường ${item.path} không hợp lệ.`));
    return fail(res, 400, 'VALIDATION_ERROR', 'Dữ liệu đầu vào không hợp lệ.', details);
  }
  if (error.name === 'CastError') return fail(res, 400, 'VALIDATION_ERROR', 'Dữ liệu đầu vào không hợp lệ.', [detail(error.path, 'INVALID_VALUE', 'Giá trị không hợp lệ.')]);
  if (process.env.NODE_ENV !== 'test') console.error('API error:', error.message);
  return fail(res, 500, 'INTERNAL_ERROR', 'Đã xảy ra lỗi máy chủ. Vui lòng thử lại sau.');
}
module.exports = { errorHandler };
