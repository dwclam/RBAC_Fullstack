const express = require('express');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Role = require('../models/Role');
const { authenticate, requirePermission } = require('../middleware/auth');
const { missingPermissions, isLastSuperAdmin, loadUser, loadRole } = require('../utils/rbac');
const { bodyFields, validateStrings, validateQuery, parsePaging, parseSort, detail, fail, isObjectId, invalidBody, invalidQuery, escapeRegex, pageMeta, userView, roleSummary } = require('../utils/http');
const router = express.Router();
const userFields = {
  email: { min: 1, regex: /^\S+@\S+\.\S+$/, message: 'Email không đúng định dạng.' },
  fullName: { min: 2, max: 100, message: 'Họ tên phải có từ 2 đến 100 ký tự.' },
  phone: { nullable: true, regex: /^\+[1-9]\d{7,14}$/, message: 'Số điện thoại phải theo dạng E.164, ví dụ +84912345678.' },
};
router.use(authenticate);
router.get('/', requirePermission('users:read'), async (req, res) => {
  const query = req.query;
  const details = validateQuery(query, ['q', 'status', 'roleId', 'sort', 'page', 'limit']);
  const { page, limit } = parsePaging(query, details);
  const sort = parseSort(query.sort, ['fullName', 'email', 'createdAt', 'lastLoginAt'], '-createdAt', details);
  if (query.q !== undefined && (typeof query.q !== 'string' || query.q.trim().length < 2)) details.push(detail('q', 'INVALID_VALUE', 'Từ khóa phải có ít nhất 2 ký tự.'));
  if (query.status !== undefined && !['active', 'locked'].includes(query.status)) details.push(detail('status', 'INVALID_VALUE', 'status phải là active hoặc locked.'));
  if (query.roleId !== undefined && !isObjectId(query.roleId)) details.push(detail('roleId', 'INVALID_VALUE', 'roleId phải là ObjectId hợp lệ.'));
  if (details.length) return invalidQuery(res, details);
  const filter = { status: query.status || { $ne: 'deleted' } };
  if (query.roleId) filter.roles = query.roleId;
  if (query.q) {
    const re = { $regex: escapeRegex(query.q.trim()), $options: 'i' };
    filter.$or = [{ fullName: re }, { email: re }];
  }
  const [items, totalItems] = await Promise.all([
    User.find(filter).sort({ ...sort, _id: 1 }).skip((page - 1) * limit).limit(limit).populate('roles'),
    User.countDocuments(filter),
  ]);
  res.json({ data: items.map(userView), meta: pageMeta(page, limit, totalItems) });
});
router.post('/', requirePermission('users:create'), async (req, res) => {
  const body = req.body || {};
  const details = bodyFields(req.body, ['email', 'fullName', 'phone', 'password', 'roleIds']);
  details.push(...validateStrings(body, {
    ...userFields,
    password: { min: 8, trim: false, regex: /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/, issue: 'WEAK_PASSWORD', message: 'Mật khẩu tối thiểu 8 ký tự, có chữ hoa, chữ số và ký tự đặc biệt.' },
  }, ['email', 'fullName', 'password']));
  if (Object.hasOwn(body, 'roleIds') && (!Array.isArray(body.roleIds) || !body.roleIds.every(isObjectId))) details.push(detail('roleIds', 'INVALID_VALUE', 'roleIds phải là mảng ObjectId hợp lệ.'));
  if (details.length) return invalidBody(res, details);
  // Presence of roleIds is an explicit assignment request, even if the array is empty.
  if (Object.hasOwn(body, 'roleIds') && !req.permissions.has('roles:assign')) return fail(res, 403, 'FORBIDDEN', 'Gán vai trò cần quyền roles:assign.');
  const roleIds = [...new Set((body.roleIds || []).map(id => id.toLowerCase()))];
  let roles;
  if (roleIds.length) {
    roles = await Role.find({ _id: { $in: roleIds } });
    if (roles.length !== roleIds.length) return fail(res, 400, 'ROLE_NOT_FOUND', 'Có vai trò không tồn tại trong roleIds.');
    if (missingPermissions(roles.flatMap(role => role.permissions), req.permissions).length) return fail(res, 403, 'PRIVILEGE_ESCALATION', 'Không thể gán vai trò có quyền vượt quá quyền của bạn.');
  } else {
    roles = await Role.find({ code: 'member' });
    if (!roles.length) throw new Error('The member role is not seeded.');
  }
  const email = body.email.trim().toLowerCase();
  if (await User.exists({ email })) return fail(res, 409, 'EMAIL_ALREADY_EXISTS', 'Email đã được sử dụng.');
  const user = await User.create({ email, fullName: body.fullName.trim(), phone: body.phone?.trim() ?? null,
    passwordHash: await bcrypt.hash(body.password, 10), roles: roles.map(role => role._id) });
  await user.populate('roles');
  res.status(201).location(`${req.baseUrl}/${user._id}`).json(userView(user));
});
router.get('/:userId', requirePermission('users:read'), loadUser, (req, res) => res.json(userView(req.target)));
router.patch('/:userId', requirePermission('users:update'), loadUser, async (req, res) => {
  const body = req.body || {};
  const details = bodyFields(req.body, ['email', 'fullName', 'phone', 'status']);
  details.push(...validateStrings(body, userFields));
  if (Object.hasOwn(body, 'status') && !['active', 'locked'].includes(body.status)) details.push(detail('status', 'INVALID_VALUE', 'status phải là active hoặc locked.'));
  if (details.length) return invalidBody(res, details);
  const user = req.target;
  if (body.status === 'locked') {
    if (String(user._id) === String(req.user._id)) return fail(res, 403, 'SELF_ACTION_FORBIDDEN', 'Không thể tự khóa tài khoản của mình.');
    if (await isLastSuperAdmin(user)) return fail(res, 409, 'LAST_SUPER_ADMIN', 'Phải còn ít nhất một super-admin đang hoạt động.');
  }
  if (Object.hasOwn(body, 'email')) {
    const email = body.email.trim().toLowerCase();
    if (await User.exists({ email, _id: { $ne: user._id } })) return fail(res, 409, 'EMAIL_ALREADY_EXISTS', 'Email đã được sử dụng.');
  }
  for (const field of ['email', 'fullName', 'phone', 'status']) {
    if (Object.hasOwn(body, field)) user[field] = typeof body[field] === 'string' ? body[field].trim() : body[field];
  }
  await user.save();
  res.json(userView(user));
});
router.delete('/:userId', requirePermission('users:delete'), loadUser, async (req, res) => {
  if (String(req.target._id) === String(req.user._id)) return fail(res, 403, 'SELF_ACTION_FORBIDDEN', 'Không thể tự xóa tài khoản của mình.');
  if (await isLastSuperAdmin(req.target)) return fail(res, 409, 'LAST_SUPER_ADMIN', 'Phải còn ít nhất một super-admin đang hoạt động.');
  req.target.status = 'deleted';
  await req.target.save();
  res.status(204).end();
});
router.get('/:userId/roles', requirePermission('users:read'), loadUser, (req, res) => {
  res.json({ data: req.target.roles.map(roleSummary), meta: { totalItems: req.target.roles.length } });
});
router.put('/:userId/roles/:roleId', requirePermission('roles:assign'), loadUser, loadRole, async (req, res) => {
  if (missingPermissions(req.role.permissions, req.permissions).length) return fail(res, 403, 'PRIVILEGE_ESCALATION', 'Không thể gán vai trò có quyền vượt quá quyền của bạn.');
  await User.updateOne({ _id: req.target._id }, { $addToSet: { roles: req.role._id } });
  res.status(204).end();
});
router.delete('/:userId/roles/:roleId', requirePermission('roles:assign'), loadUser, loadRole, async (req, res) => {
  if (String(req.target._id) === String(req.user._id)) return fail(res, 403, 'SELF_ACTION_FORBIDDEN', 'Không thể tự gỡ vai trò của mình.');
  if (missingPermissions(req.role.permissions, req.permissions).length) return fail(res, 403, 'PRIVILEGE_ESCALATION', 'Không thể gỡ vai trò có quyền vượt quá quyền của bạn.');
  if (req.role.code === 'super-admin' && await isLastSuperAdmin(req.target)) return fail(res, 409, 'LAST_SUPER_ADMIN', 'Phải còn ít nhất một super-admin đang hoạt động.');
  await User.updateOne({ _id: req.target._id }, { $pull: { roles: req.role._id } });
  res.status(204).end();
});
module.exports = router;
