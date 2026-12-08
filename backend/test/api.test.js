const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'integration-test-secret-with-at-least-32-characters';
process.env.ACCESS_TOKEN_TTL = '3600';
process.env.SEED_ADMIN_EMAIL = 'admin@example.com';
process.env.SEED_ADMIN_NAME = 'Integration Administrator';
process.env.SEED_ADMIN_PASSWORD = 'Admin@2026';
process.env.CORS_ORIGINS = 'http://localhost:5500';

const { createApp } = require('../app');
const { seedDatabase } = require('../seed');
const User = require('../models/User');
const Role = require('../models/Role');

let mongo, api, tokens, roles, manager, createdUser, usedRole, usedUser;
const auth = (req, who = 'admin') => req.set('Authorization', `Bearer ${tokens[who]}`);
const error = (response, status, code) => {
  assert.equal(response.status, status, JSON.stringify(response.body));
  assert.equal(response.body.error.code, code);
  assert.equal(typeof response.body.error.message, 'string');
};
const assertSafe = (value) => {
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    assert.ok(!['password', 'passwordHash', '_id', '__v'].includes(key), `Exposed field: ${key}`);
    assertSafe(child);
  }
};
async function login(email, password) {
  const res = await api.post('/api/v1/auth/tokens').send({ grantType: 'password', email, password });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.accessToken;
}
async function fixtureUser(email, roleIds) {
  return User.create({ email, fullName: 'Security Test User', passwordHash: await bcrypt.hash('Fixture@2026', 4), roles: roleIds, status: 'active' });
}

before(async () => {
  // TEST_MONGODB_URI permits testing with an already-running isolated MongoDB.
  const uri = process.env.TEST_MONGODB_URI;
  if (!uri) mongo = await MongoMemoryServer.create();
  await mongoose.connect(uri || mongo.getUri(), { dbName: `rbac_test_${process.pid}_${Date.now()}` });
  await seedDatabase({ log: false });
  api = request(createApp());
  tokens = {};
  for (const [who, email, password] of [
    ['admin', 'admin@example.com', 'Admin@2026'],
    ['manager', 'manager@example.com', 'Manager@2026'],
    ['auditor', 'auditor@example.com', 'Auditor@2026'],
    ['member', 'member@example.com', 'Member@2026'],
  ]) tokens[who] = await login(email, password);
  roles = Object.fromEntries((await Role.find()).map(role => [role.code, role]));
  manager = await User.findOne({ email: 'manager@example.com' });
  usedRole = await Role.create({ code: 'integration-used', name: 'Integration in-use role', permissions: ['users:read'] });
  usedUser = await fixtureUser('in-use@example.com', [usedRole._id]);
}, { timeout: 180000 });

after(async () => {
  if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
});

test('T01: missing token gives 401 UNAUTHENTICATED', async () => {
  error(await api.get('/api/v1/users'), 401, 'UNAUTHENTICATED');
});
test('T02: member cannot list users', async () => {
  error(await auth(api.get('/api/v1/users'), 'member'), 403, 'FORBIDDEN');
});
test('T03: auditor receives sorted paginated users and correct metadata', async () => {
  const res = await auth(api.get('/api/v1/users?page=2&limit=3&sort=fullName'), 'auditor');
  assert.equal(res.status, 200);
  assert.equal(res.body.meta.page, 2);
  assert.equal(res.body.meta.limit, 3);
  assert.equal(res.body.meta.totalPages, Math.ceil(res.body.meta.totalItems / 3));
  assert.equal(res.body.data.length, 3);
  assertSafe(res.body);
  for (const user of res.body.data) assert.match(user.id, /^[a-f0-9]{24}$/);
});
test('T04: search matches name/email case-insensitively and filters status', async () => {
  const res = await auth(api.get('/api/v1/users?q=MANAGER&status=active'), 'auditor');
  assert.equal(res.status, 200);
  assert.ok(res.body.data.length > 0);
  assert.ok(res.body.data.every(user => user.status === 'active' && /manager/i.test(`${user.fullName} ${user.email}`)));
});
test('T05: out-of-range limit is rejected with query details', async () => {
  const res = await auth(api.get('/api/v1/users?limit=500'), 'auditor');
  error(res, 400, 'INVALID_QUERY_PARAMETER');
  assert.ok(res.body.error.details.some(detail => detail.field === 'limit'));
});
test('T06: manager creates user with Location, default member role and no secrets', async () => {
  const res = await auth(api.post('/api/v1/users'), 'manager').send({ email: 'created@example.com', fullName: 'Created Test User', password: 'Created@2026', phone: '+84912345678' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  createdUser = res.body;
  assert.equal(res.headers.location, `/api/v1/users/${createdUser.id}`);
  assert.ok(createdUser.roles.some(role => role.code === 'member'));
  assertSafe(res.body);
});
test('T07: duplicate email is a 409 including normalized email', async () => {
  error(await auth(api.post('/api/v1/users'), 'manager').send({ email: ' CREATED@EXAMPLE.COM ', fullName: 'Duplicate User', password: 'Created@2026' }), 409, 'EMAIL_ALREADY_EXISTS');
});
test('T08: weak password produces WEAK_PASSWORD field issue', async () => {
  const res = await auth(api.post('/api/v1/users'), 'manager').send({ email: 'weak@example.com', fullName: 'Weak Password', password: '123' });
  error(res, 400, 'VALIDATION_ERROR');
  assert.ok(res.body.error.details.some(detail => detail.field === 'password' && detail.issue === 'WEAK_PASSWORD'));
});
test('T09: manager cannot create a super-admin', async () => {
  error(await auth(api.post('/api/v1/users'), 'manager').send({ email: 'escalation@example.com', fullName: 'Escalation Attempt', password: 'Created@2026', roleIds: [String(roles['super-admin']._id)] }), 403, 'PRIVILEGE_ESCALATION');
});
test('T10: PATCH changes only supplied fields', async () => {
  const res = await auth(api.patch(`/api/v1/users/${createdUser.id}`), 'manager').send({ phone: '+84911222333' });
  assert.equal(res.status, 200);
  assert.equal(res.body.phone, '+84911222333');
  for (const field of ['email', 'fullName', 'status', 'createdAt']) assert.equal(res.body[field], createdUser[field]);
  assert.deepEqual(res.body.roles, createdUser.roles);
});
test('T11: roles cannot be changed through user PATCH', async () => {
  const res = await auth(api.patch(`/api/v1/users/${createdUser.id}`), 'manager').send({ roles: [] });
  error(res, 400, 'VALIDATION_ERROR');
  assert.ok(res.body.error.details.some(detail => detail.field === 'roles' && detail.issue === 'FIELD_NOT_ALLOWED'));
});
test('T12: users cannot lock themselves', async () => {
  error(await auth(api.patch(`/api/v1/users/${manager.id}`), 'manager').send({ status: 'locked' }), 403, 'SELF_ACTION_FORBIDDEN');
});
test('T13: role assignment is idempotent and returns empty 204 twice', async () => {
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await auth(api.put(`/api/v1/users/${createdUser.id}/roles/${roles.auditor.id}`), 'manager');
    assert.equal(res.status, 204);
    assert.equal(res.text, '');
  }
  const res = await auth(api.get(`/api/v1/users/${createdUser.id}/roles`), 'manager');
  assert.equal(res.body.data.filter(role => role.id === roles.auditor.id).length, 1);
});
test('T14: manager cannot assign super-admin', async () => {
  error(await auth(api.put(`/api/v1/users/${createdUser.id}/roles/${roles['super-admin'].id}`), 'manager'), 403, 'PRIVILEGE_ESCALATION');
});
test('T15: revoked role takes effect on the existing token immediately', async () => {
  const url = `/api/v1/users/${manager.id}/roles/${roles['user-manager'].id}`;
  try {
    assert.equal((await auth(api.delete(url))).status, 204);
    error(await auth(api.get('/api/v1/users'), 'manager'), 403, 'FORBIDDEN');
  } finally {
    assert.equal((await auth(api.put(url))).status, 204);
  }
});
test('T16: manager cannot delete users', async () => {
  error(await auth(api.delete(`/api/v1/users/${createdUser.id}`), 'manager'), 403, 'FORBIDDEN');
});
test('T17: soft deletion hides user, invalidates login and retains unique email', async () => {
  const token = await login('created@example.com', 'Created@2026');
  const res = await auth(api.delete(`/api/v1/users/${createdUser.id}`));
  assert.equal(res.status, 204);
  assert.equal(res.text, '');
  error(await auth(api.get(`/api/v1/users/${createdUser.id}`)), 404, 'USER_NOT_FOUND');
  error(await api.post('/api/v1/auth/tokens').send({ grantType: 'password', email: 'created@example.com', password: 'Created@2026' }), 401, 'INVALID_CREDENTIALS');
  error(await api.get('/api/v1/me').set('Authorization', `Bearer ${token}`), 401, 'INVALID_TOKEN');
  error(await auth(api.post('/api/v1/users')).send({ email: 'created@example.com', fullName: 'Reused Email', password: 'Created@2026' }), 409, 'EMAIL_ALREADY_EXISTS');
  assert.equal((await User.findById(createdUser.id)).status, 'deleted');
});
test('T18: malformed ObjectId is 404 rather than database error', async () => {
  error(await auth(api.get('/api/v1/users/abc')), 404, 'USER_NOT_FOUND');
});
test('T19: role code must be unique', async () => {
  error(await auth(api.post('/api/v1/roles')).send({ code: 'member', name: 'Duplicate Member', permissions: [] }), 409, 'ROLE_CODE_EXISTS');
});
test('T20: system role permission set is protected', async () => {
  error(await auth(api.put(`/api/v1/roles/${roles.member.id}/permissions`)).send({ permissions: [] }), 409, 'SYSTEM_ROLE_PROTECTED');
});
test('T21: role assigned to a nondeleted user cannot be deleted', async () => {
  error(await auth(api.delete(`/api/v1/roles/${usedRole.id}`)), 409, 'ROLE_IN_USE');
});
test('T22: unknown permissions produce PERMISSION_NOT_FOUND', async () => {
  error(await auth(api.put(`/api/v1/roles/${usedRole.id}/permissions`)).send({ permissions: ['users:fly'] }), 400, 'PERMISSION_NOT_FOUND');
});
test('T23: forged role header never grants authority', async () => {
  error(await auth(api.get('/api/v1/users'), 'member').set('X-User-Role', 'admin'), 403, 'FORBIDDEN');
});
test('T24: malformed JSON receives unified JSON error', async () => {
  error(await auth(api.post('/api/v1/users'), 'manager').set('Content-Type', 'application/json').send('{"email":'), 400, 'MALFORMED_JSON');
});

test('Authentication: token contains no roles/permissions and rejects invalid/expired JWTs', async () => {
  const decoded = jwt.decode(tokens.admin);
  assert.deepEqual(Object.keys(decoded).sort(), ['exp', 'iat', 'sub']);
  assert.equal(decoded.exp - decoded.iat, 3600);
  error(await api.get('/api/v1/me').set('Authorization', 'Bearer invalid'), 401, 'INVALID_TOKEN');
  const expired = jwt.sign({ sub: decoded.sub }, process.env.JWT_SECRET, { expiresIn: -1 });
  error(await api.get('/api/v1/me').set('Authorization', `Bearer ${expired}`), 401, 'TOKEN_EXPIRED');
  const me = await auth(api.get('/api/v1/me'));
  assert.equal(me.status, 200);
  assert.deepEqual(me.body.permissions, [...new Set(me.body.permissions)].sort());
  assertSafe(me.body);
});
test('Authentication: locked accounts cannot log in and existing tokens stop working', async () => {
  const target = await fixtureUser('lock-check@example.com', [roles.member._id]);
  const token = await login(target.email, 'Fixture@2026');
  assert.equal((await auth(api.patch(`/api/v1/users/${target.id}`)).send({ status: 'locked' })).status, 200);
  error(await api.post('/api/v1/auth/tokens').send({ grantType: 'password', email: target.email, password: 'Fixture@2026' }), 403, 'ACCOUNT_LOCKED');
  const oldToken = await api.get('/api/v1/me').set('Authorization', `Bearer ${token}`);
  assert.equal(oldToken.status, 401);
  assert.equal(oldToken.body.error.code, 'INVALID_TOKEN');
});
test('Validation: malformed body types and unknown fields cannot bypass allowlists', async () => {
  for (const body of [[], { email: {} }, { email: 'typed@example.com', fullName: ['Not a string'], password: 'Fixture@2026' }, { email: 'typed@example.com', fullName: 'Typed User', password: 'Fixture@2026', roleIds: 'member' }, { email: 'typed@example.com', fullName: 'Typed User', password: 'Fixture@2026', isAdmin: true }]) {
    error(await auth(api.post('/api/v1/users')).send(body), 400, 'VALIDATION_ERROR');
  }
  error(await auth(api.patch(`/api/v1/users/${usedUser.id}`)).send({ password: 'Changed@2026' }), 400, 'VALIDATION_ERROR');
  error(await auth(api.patch(`/api/v1/roles/${usedRole.id}`)).send({ code: 'immutable-code' }), 400, 'VALIDATION_ERROR');
});
test('Queries: invalid parameters are rejected and regex syntax is literal text', async () => {
  for (const query of ['q=a', 'page=0', 'page=1.5', 'limit=abc', 'sort=password', 'status=deleted', 'roleId=abc', 'q=ab&q=cd']) {
    error(await auth(api.get(`/api/v1/users?${query}`)), 400, 'INVALID_QUERY_PARAMETER');
  }
  const res = await auth(api.get('/api/v1/users').query({ q: '((' }));
  assert.equal(res.status, 200);
  assert.equal(res.body.meta.totalItems, 0);
  const rolesRes = await auth(api.get('/api/v1/roles?limit=100'));
  assert.equal(rolesRes.status, 200);
  assert.equal(rolesRes.body.data.find(role => role.id === usedRole.id).userCount, 1);
});
test('RBAC: self-delete, self-role removal and removing superior roles are forbidden', async () => {
  const admin = await User.findOne({ email: 'admin@example.com' });
  error(await auth(api.delete(`/api/v1/users/${admin.id}`)), 403, 'SELF_ACTION_FORBIDDEN');
  error(await auth(api.delete(`/api/v1/users/${admin.id}/roles/${roles['super-admin'].id}`)), 403, 'SELF_ACTION_FORBIDDEN');
  error(await auth(api.delete(`/api/v1/users/${admin.id}/roles/${roles['super-admin'].id}`), 'manager'), 403, 'PRIVILEGE_ESCALATION');
});
test('RBAC: last active super-admin is protected even from another fully authorized user', async () => {
  const delegatedRole = await Role.create({ code: 'delegated-admin', name: 'Delegated Administrator', permissions: roles['super-admin'].permissions });
  const delegate = await fixtureUser('delegate@example.com', [delegatedRole._id]);
  const token = await login(delegate.email, 'Fixture@2026');
  const admin = await User.findOne({ email: 'admin@example.com' });
  for (const res of [
    await api.patch(`/api/v1/users/${admin.id}`).set('Authorization', `Bearer ${token}`).send({ status: 'locked' }),
    await api.delete(`/api/v1/users/${admin.id}`).set('Authorization', `Bearer ${token}`),
    await api.delete(`/api/v1/users/${admin.id}/roles/${roles['super-admin'].id}`).set('Authorization', `Bearer ${token}`),
  ]) error(res, 409, 'LAST_SUPER_ADMIN');
});
test('RBAC: editing a role may neither add nor remove a permission the caller lacks', async () => {
  const editorRole = await Role.create({ code: 'limited-editor', name: 'Limited Role Editor', permissions: ['roles:update', 'users:read'] });
  const editor = await fixtureUser('role-editor@example.com', [editorRole._id]);
  const protectedRole = await Role.create({ code: 'sensitive-custom', name: 'Sensitive Custom Role', permissions: ['users:read', 'users:delete'] });
  const token = await login(editor.email, 'Fixture@2026');
  error(await api.put(`/api/v1/roles/${protectedRole.id}/permissions`).set('Authorization', `Bearer ${token}`).send({ permissions: ['users:read'] }), 403, 'PRIVILEGE_ESCALATION');
  error(await api.put(`/api/v1/roles/${protectedRole.id}/permissions`).set('Authorization', `Bearer ${token}`).send({ permissions: ['users:read', 'users:delete', 'users:create'] }), 403, 'PRIVILEGE_ESCALATION');
  const allowed = await api.put(`/api/v1/roles/${protectedRole.id}/permissions`).set('Authorization', `Bearer ${token}`).send({ permissions: ['users:delete'] });
  assert.equal(allowed.status, 200, JSON.stringify(allowed.body));
});
test('CORS: authenticated mutation preflight allows Authorization and PATCH/PUT/DELETE', async () => {
  for (const method of ['PATCH', 'PUT', 'DELETE']) {
    const res = await api.options('/api/v1/users/example').set('Origin', 'http://localhost:5500').set('Access-Control-Request-Method', method).set('Access-Control-Request-Headers', 'authorization,content-type');
    assert.equal(res.status, 204);
    assert.equal(res.headers['access-control-allow-origin'], 'http://localhost:5500');
    assert.ok(res.headers['access-control-allow-methods'].includes(method));
    assert.match(res.headers['access-control-allow-headers'].toLowerCase(), /authorization/);
  }
});
test('Unknown endpoints return JSON and permission catalog can only be read', async () => {
  error(await auth(api.get('/api/v1/not-a-route')), 404, 'ENDPOINT_NOT_FOUND');
  const res = await auth(api.get('/api/v1/permissions?resource=users'));
  assert.equal(res.status, 200);
  assert.equal(res.body.data.length, 4);
  assert.ok(res.body.data.every(permission => permission.resource === 'users'));
  error(await auth(api.post('/api/v1/permissions')).send({ code: 'users:fly' }), 404, 'ENDPOINT_NOT_FOUND');
});
