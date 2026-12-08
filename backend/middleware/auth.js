const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { fail, isObjectId } = require('../utils/http');
function authenticate(req, res, next) {
  return verifyRequest(req, res, next);
}
async function verifyRequest(req, res, next) {
  const header = req.get('Authorization');
  if (!header) return fail(res, 401, 'UNAUTHENTICATED', 'Bạn cần đăng nhập để tiếp tục.');
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  if (!match) return fail(res, 401, 'INVALID_TOKEN', 'Token không hợp lệ.');
  let payload;
  try {
    payload = jwt.verify(match[1], req.app.locals.jwtSecret, { algorithms: ['HS256'] });
  } catch (error) {
    return fail(res, 401, error.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN',
      error.name === 'TokenExpiredError' ? 'Phiên đăng nhập đã hết hạn.' : 'Token không hợp lệ.');
  }
  if (!isObjectId(payload.sub)) return fail(res, 401, 'INVALID_TOKEN', 'Token không hợp lệ.');
  // Deliberately fetch current roles every request; no client role header or token permissions are trusted.
  const user = await User.findById(payload.sub).populate('roles');
  if (!user || user.status === 'deleted') return fail(res, 401, 'INVALID_TOKEN', 'Tài khoản không còn hoạt động.');
  if (user.status === 'locked') return fail(res, 401, 'INVALID_TOKEN', 'Tài khoản không còn hoạt động.');
  req.user = user;
  req.permissions = new Set(user.roles.flatMap(role => role.permissions));
  next();
}
const requirePermission = permission => (req, res, next) => {
  if (!req.permissions.has(permission)) return fail(res, 403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này.');
  next();
};
module.exports = { authenticate, requirePermission };
