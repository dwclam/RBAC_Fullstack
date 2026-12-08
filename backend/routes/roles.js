const express = require('express');
const Role = require('../models/Role');
const Permission = require('../models/Permission');
const { authenticate, requirePermission } = require('../middleware/auth');
const { loadRole, countUsers, checkPermissionList, missingPermissions } = require('../utils/rbac');
const { bodyFields, validateStrings, validateQuery, parsePaging, parseSort, escapeRegex, detail, invalidQuery, invalidBody, fail, roleView, permissionView, pageMeta } = require('../utils/http');
const router = express.Router();
const roleFields = {
  code: { regex: /^[a-z][a-z0-9-]{2,49}$/, trim: false, message: 'Mã vai trò phải có 3–50 ký tự, bắt đầu bằng chữ thường, chỉ gồm chữ thường, số và dấu -.' },
  name: { min: 2, max: 100, message: 'Tên vai trò phải có từ 2 đến 100 ký tự.' },
  description: {},
};
const view = async role => roleView(role, await countUsers(role._id));
router.use(authenticate);
router.get('/', requirePermission('roles:read'), async (req, res) => {
  const query = req.query;
  const details = validateQuery(query, ['q', 'page', 'limit', 'sort']);
  const { page, limit } = parsePaging(query, details);
  const sort = parseSort(query.sort, ['name', 'code', 'createdAt'], 'name', details);
  if (query.q !== undefined && (typeof query.q !== 'string' || query.q.trim().length < 2)) details.push(detail('q', 'INVALID_VALUE', 'Từ khóa phải có ít nhất 2 ký tự.'));
  if (details.length) return invalidQuery(res, details);
  const filter = {};
  if (query.q) {
    const re = { $regex: escapeRegex(query.q.trim()), $options: 'i' };
    filter.$or = [{ name: re }, { code: re }];
  }
  const [roles, totalItems] = await Promise.all([
    Role.find(filter).sort({ ...sort, _id: 1 }).skip((page - 1) * limit).limit(limit),
    Role.countDocuments(filter),
  ]);
  const data = await Promise.all(roles.map(view));
  res.json({ data, meta: pageMeta(page, limit, totalItems) });
});
router.post('/', requirePermission('roles:create'), async (req, res) => {
  const body = req.body || {};
  const details = bodyFields(req.body, ['code', 'name', 'description', 'permissions']);
  details.push(...validateStrings(body, roleFields, ['code', 'name']));
  if (details.length) return invalidBody(res, details);
  const permissionError = await checkPermissionList(body.permissions);
  if (permissionError) return fail(res, 400, permissionError.code, 'Danh sách quyền không hợp lệ.', permissionError.details);
  if (missingPermissions(body.permissions, req.permissions).length) return fail(res, 403, 'PRIVILEGE_ESCALATION', 'Không thể cấp quyền vượt quá quyền của bạn.');
  if (await Role.exists({ code: body.code })) return fail(res, 409, 'ROLE_CODE_EXISTS', 'Mã vai trò đã tồn tại.');
  const role = await Role.create({ code: body.code, name: body.name.trim(), description: body.description?.trim() ?? '', permissions: [...new Set(body.permissions)].sort() });
  res.status(201).location(`${req.baseUrl}/${role._id}`).json(await view(role));
});
router.get('/:roleId', requirePermission('roles:read'), loadRole, async (req, res) => res.json(await view(req.role)));
router.patch('/:roleId', requirePermission('roles:update'), loadRole, async (req, res) => {
  const body = req.body || {};
  const details = bodyFields(req.body, ['name', 'description']);
  details.push(...validateStrings(body, { name: roleFields.name, description: roleFields.description }));
  if (details.length) return invalidBody(res, details);
  for (const field of ['name', 'description']) if (Object.hasOwn(body, field)) req.role[field] = body[field].trim();
  await req.role.save();
  res.json(await view(req.role));
});
router.delete('/:roleId', requirePermission('roles:delete'), loadRole, async (req, res) => {
  if (req.role.isSystem) return fail(res, 409, 'SYSTEM_ROLE_PROTECTED', 'Không thể xóa vai trò hệ thống.');
  if (await countUsers(req.role._id)) return fail(res, 409, 'ROLE_IN_USE', 'Vai trò đang được gán cho người dùng.');
  await req.role.deleteOne();
  res.status(204).end();
});
router.get('/:roleId/permissions', requirePermission('roles:read'), loadRole, async (req, res) => {
  const permissions = await Permission.find({ code: { $in: req.role.permissions } }).sort({ resource: 1, code: 1 });
  res.json({ data: permissions.map(permissionView), meta: { totalItems: permissions.length } });
});
router.put('/:roleId/permissions', requirePermission('roles:update'), loadRole, async (req, res) => {
  const body = req.body || {};
  const details = bodyFields(req.body, ['permissions']);
  if (details.length) return invalidBody(res, details);
  if (req.role.isSystem) return fail(res, 409, 'SYSTEM_ROLE_PROTECTED', 'Không thể thay đổi bộ quyền của vai trò hệ thống.');
  const permissionError = await checkPermissionList(body.permissions);
  if (permissionError) return fail(res, 400, permissionError.code, 'Danh sách quyền không hợp lệ.', permissionError.details);
  const before = new Set(req.role.permissions);
  const after = new Set(body.permissions);
  const changed = [...before].filter(code => !after.has(code)).concat([...after].filter(code => !before.has(code)));
  if (missingPermissions(changed, req.permissions).length) return fail(res, 403, 'PRIVILEGE_ESCALATION', 'Không thể thêm hoặc gỡ quyền vượt quá quyền của bạn.');
  req.role.permissions = [...after].sort();
  await req.role.save();
  res.json(await view(req.role));
});
module.exports = router;
