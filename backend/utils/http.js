const isObjectId = value => typeof value === 'string' && /^[a-fA-F0-9]{24}$/.test(value);
const detail = (field, issue, message) => ({ field, issue, message });
function fail(res, status, code, message, details) {
  const error = { code, message };
  if (details?.length) error.details = details;
  return res.status(status).json({ error });
}
function bodyFields(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return [detail('body', 'INVALID_TYPE', 'Body phải là một đối tượng JSON.')];
  }
  return Object.keys(body).filter(key => !allowed.includes(key))
    .map(key => detail(key, 'FIELD_NOT_ALLOWED', `Không được gửi trường '${key}'.`));
}
function validateStrings(body, fields, required = []) {
  const errors = [];
  for (const [field, options] of Object.entries(fields)) {
    if (!Object.hasOwn(body, field)) {
      if (required.includes(field)) errors.push(detail(field, 'REQUIRED', `Thiếu ${field}.`));
      continue;
    }
    const value = body[field];
    if (options.nullable && value === null) continue;
    if (typeof value !== 'string') {
      errors.push(detail(field, 'INVALID_TYPE', `${field} phải là chuỗi.`));
      continue;
    }
    const text = options.trim === false ? value : value.trim();
    if ((options.min != null && text.length < options.min) || (options.max != null && text.length > options.max) || (options.regex && !options.regex.test(text))) {
      errors.push(detail(field, options.issue || 'INVALID_VALUE', options.message || `${field} không hợp lệ.`));
    }
  }
  return errors;
}
function validateQuery(query, allowed) {
  const errors = [];
  for (const [key, value] of Object.entries(query)) {
    if (!allowed.includes(key)) errors.push(detail(key, 'FIELD_NOT_ALLOWED', `Tham số '${key}' không được hỗ trợ.`));
    else if (typeof value !== 'string') errors.push(detail(key, 'INVALID_TYPE', `${key} phải có một giá trị chuỗi.`));
  }
  return errors;
}
function parsePaging(query, errors) {
  const parse = (name, fallback, max = Number.MAX_SAFE_INTEGER) => {
    const raw = query[name];
    if (raw === undefined) return fallback;
    if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) > max) {
      errors.push(detail(name, 'INVALID_VALUE', `${name} phải là số nguyên từ 1 đến ${max}.`));
      return fallback;
    }
    return Number(raw);
  };
  const page = parse('page', 1);
  const limit = parse('limit', 10, 100);
  if (!Number.isSafeInteger((page - 1) * limit)) errors.push(detail('page', 'INVALID_VALUE', 'Số trang quá lớn.'));
  return { page, limit };
}
function parseSort(value, allowed, fallback, errors) {
  const selected = value === undefined ? fallback : value;
  if (typeof selected !== 'string' || !allowed.includes(selected.replace(/^-/, ''))) {
    errors.push(detail('sort', 'INVALID_VALUE', `sort chỉ nhận ${allowed.join(', ')} (có thể thêm dấu -).`));
    return {};
  }
  return { [selected.replace(/^-/, '')]: selected.startsWith('-') ? -1 : 1 };
}
const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const pageMeta = (page, limit, totalItems) => ({ page, limit, totalItems, totalPages: Math.ceil(totalItems / limit) });
const roleSummary = role => ({ id: String(role._id), code: role.code, name: role.name });
function userView(user) {
  return { id: String(user._id), email: user.email, fullName: user.fullName, phone: user.phone ?? null,
    status: user.status, roles: (user.roles || []).filter(Boolean).map(roleSummary), lastLoginAt: user.lastLoginAt ?? null,
    createdAt: user.createdAt, updatedAt: user.updatedAt };
}
function roleView(role, userCount = 0) {
  return { id: String(role._id), code: role.code, name: role.name, description: role.description ?? '', isSystem: role.isSystem,
    permissions: [...role.permissions].sort(), userCount, createdAt: role.createdAt, updatedAt: role.updatedAt };
}
const permissionView = permission => ({ code: permission.code, resource: permission.resource, action: permission.action, description: permission.description });
const invalidBody = (res, details) => fail(res, 400, 'VALIDATION_ERROR', 'Dữ liệu đầu vào không hợp lệ.', details);
const invalidQuery = (res, details) => fail(res, 400, 'INVALID_QUERY_PARAMETER', 'Tham số truy vấn không hợp lệ.', details);
module.exports = { isObjectId, detail, fail, bodyFields, validateStrings, validateQuery, parsePaging, parseSort, escapeRegex, pageMeta, roleSummary, userView, roleView, permissionView, invalidBody, invalidQuery };
