const Role = require('../models/Role');
const User = require('../models/User');
const Permission = require('../models/Permission');
const { detail, fail, isObjectId } = require('./http');
const missingPermissions = (codes, mine) => [...new Set(codes)].filter(code => !mine.has(code));
const countUsers = roleId => User.countDocuments({ roles: roleId, status: { $ne: 'deleted' } });
async function isLastSuperAdmin(user) {
  if (user.status !== 'active') return false;
  const role = await Role.findOne({ code: 'super-admin' });
  if (!role || !user.roles.some(item => String(item._id || item) === String(role._id))) return false;
  return await User.countDocuments({ _id: { $ne: user._id }, status: 'active', roles: role._id }) === 0;
}
async function loadUser(req, res, next) {
  req.target = isObjectId(req.params.userId)
    ? await User.findOne({ _id: req.params.userId, status: { $ne: 'deleted' } }).populate('roles') : null;
  if (!req.target) return fail(res, 404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng.');
  next();
}
async function loadRole(req, res, next) {
  req.role = isObjectId(req.params.roleId) ? await Role.findById(req.params.roleId) : null;
  if (!req.role) return fail(res, 404, 'ROLE_NOT_FOUND', 'Không tìm thấy vai trò.');
  next();
}
async function checkPermissionList(perms) {
  if (!Array.isArray(perms) || !perms.every(item => typeof item === 'string')) {
    return { code: 'VALIDATION_ERROR', details: [detail('permissions', 'INVALID_TYPE', 'permissions phải là mảng mã quyền.')] };
  }
  const known = new Set((await Permission.find({ code: { $in: perms } })).map(item => item.code));
  const unknown = [...new Set(perms)].filter(code => !known.has(code));
  if (unknown.length) return { code: 'PERMISSION_NOT_FOUND', details: unknown.map(code => detail('permissions', 'NOT_FOUND', `Quyền '${code}' không tồn tại.`)) };
  return null;
}
// Serialize writes within this one Node process, keeping the last-admin check and write together.
// Every mutation handler (including error handlers) must await all writes before ending its response.
// A disconnected client must not release the queue while its handler is still awaiting a write.
// A deployment with multiple API processes should use MongoDB transactions / a distributed lock.
function mutationQueue() {
  let busy = false;
  const waiters = [];
  return async (req, res, next) => {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
    if (busy) await new Promise(resolve => waiters.push(resolve));
    else busy = true;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      const wake = waiters.shift();
      if (wake) wake();
      else busy = false;
    };
    if (req.aborted || res.destroyed) {
      release();
      return;
    }
    const end = res.end;
    res.end = function (...args) {
      try {
        return end.apply(this, args);
      } finally {
        // end() is still called by the handler after a client disconnects, when finish may never fire.
        release();
      }
    };
    res.once('finish', release);
    next();
  };
}
module.exports = { missingPermissions, countUsers, isLastSuperAdmin, loadUser, loadRole, checkPermissionList, mutationQueue };
