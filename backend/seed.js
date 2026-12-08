require('dotenv').config({ path: require('node:path').join(__dirname, '.env'), quiet: true });
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const Permission = require('./models/Permission');
const Role = require('./models/Role');
const User = require('./models/User');
const permissionDescriptions = {
  'users:read': 'Xem danh sách và chi tiết người dùng',
  'users:create': 'Tạo người dùng',
  'users:update': 'Sửa thông tin, khóa/mở khóa người dùng',
  'users:delete': 'Xóa người dùng',
  'roles:read': 'Xem vai trò và quyền của vai trò',
  'roles:create': 'Tạo vai trò',
  'roles:update': 'Sửa vai trò, thay bộ quyền của vai trò',
  'roles:delete': 'Xóa vai trò',
  'roles:assign': 'Gán / gỡ vai trò cho người dùng',
  'permissions:read': 'Xem danh mục quyền',
};
const roleDefinitions = [
  { code: 'super-admin', name: 'Quản trị viên tối cao', description: 'Toàn bộ quyền quản trị hệ thống.', isSystem: true, permissions: Object.keys(permissionDescriptions).sort() },
  { code: 'user-manager', name: 'Quản lý người dùng', description: 'Quản lý thông tin và gán vai trò trong phạm vi được cấp.', isSystem: true, permissions: ['users:read', 'users:create', 'users:update', 'roles:read', 'roles:assign', 'permissions:read'].sort() },
  { code: 'auditor', name: 'Kiểm toán viên', description: 'Chỉ xem người dùng, vai trò và danh mục quyền.', isSystem: true, permissions: ['users:read', 'roles:read', 'permissions:read'].sort() },
  { code: 'member', name: 'Thành viên', description: 'Xem hồ sơ cá nhân.', isSystem: true, permissions: [] },
  { code: 'tro-giang', name: 'Trợ giảng', description: 'Hỗ trợ xem danh sách người dùng và vai trò.', isSystem: false, permissions: ['users:read', 'roles:read'] },
];
async function seedDatabase({ log = false } = {}) {
  const production = process.env.NODE_ENV === 'production';
  const passwordPattern = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
  // Validate before the first database write; never include password values in errors or logs.
  for (const key of ['SEED_ADMIN_PASSWORD', 'SEED_DEMO_PASSWORD']) {
    const value = process.env[key];
    if ((production || value) && !passwordPattern.test(value || '')) {
      throw new Error(`${key} must be explicitly configured with at least 8 characters, an uppercase letter, a digit and a special character.`);
    }
  }
  const demoPassword = process.env.SEED_DEMO_PASSWORD;
  for (const [code, description] of Object.entries(permissionDescriptions)) {
    const [resource, action] = code.split(':');
    await Permission.updateOne({ code }, { $set: { resource, action, description } }, { upsert: true });
  }
  const roles = {};
  for (const definition of roleDefinitions) {
    let role = await Role.findOne({ code: definition.code });
    if (!role) role = await Role.create(definition);
    roles[definition.code] = role;
  }
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || 'lam.nd235360@sis.hust.edu.vn').trim().toLowerCase();
  const people = [
    { email: adminEmail, fullName: process.env.SEED_ADMIN_NAME || 'Nguyễn Đức Lâm', password: process.env.SEED_ADMIN_PASSWORD || 'Admin@2026', roles: ['super-admin'] },
    { email: 'manager@example.com', fullName: 'Trần Minh Quản', password: 'Manager@2026', roles: ['user-manager'] },
    { email: 'auditor@example.com', fullName: 'Lê Thu Kiểm', password: 'Auditor@2026', roles: ['auditor'] },
    { email: 'member@example.com', fullName: 'Nguyễn Văn An', password: 'Member@2026', roles: ['member'] },
    { email: 'locked@example.com', fullName: 'Phạm Ngọc Khóa', password: 'Locked@2026', roles: ['member'], status: 'locked' },
    { email: 'assistant@example.com', fullName: 'Vũ Minh Trợ', password: 'Member@2026', roles: ['member', 'tro-giang'] },
    { email: 'nguyen.binh@example.com', fullName: 'Nguyễn Thanh Bình', password: 'Member@2026', roles: ['member'] },
    { email: 'tran.chi@example.com', fullName: 'Trần Minh Chi', password: 'Member@2026', roles: ['member'] },
    { email: 'le.dung@example.com', fullName: 'Lê Hoàng Dũng', password: 'Member@2026', roles: ['member'] },
    { email: 'pham.ha@example.com', fullName: 'Phạm Thu Hà', password: 'Member@2026', roles: ['member'] },
    { email: 'hoang.linh@example.com', fullName: 'Hoàng Mai Linh', password: 'Member@2026', roles: ['member'] },
    { email: 'do.nam@example.com', fullName: 'Đỗ Phương Nam', password: 'Member@2026', roles: ['member'] },
    { email: 'bui.phuong@example.com', fullName: 'Bùi Anh Phương', password: 'Member@2026', roles: ['member'] },
    { email: 'ngo.quang@example.com', fullName: 'Ngô Minh Quang', password: 'Member@2026', roles: ['member'] },
  ];
  // Password overrides apply only to newly inserted users; rerunning seed never resets existing credentials.
  // Stable timestamps put the student administrator first under the default -createdAt ordering.
  const latest = new Date();
  for (let index = 0; index < people.length; index += 1) {
    const person = people[index];
    if (await User.exists({ email: person.email })) continue;
    const createdAt = new Date(latest.getTime() - index * 60_000);
    await User.create({ email: person.email, fullName: person.fullName, phone: index === 0 ? null : `+8491234${String(index).padStart(4, '0')}`,
      passwordHash: await bcrypt.hash(index === 0 ? person.password : demoPassword || person.password, 10), status: person.status || 'active', roles: person.roles.map(code => roles[code]._id), createdAt, updatedAt: createdAt });
  }
  await Promise.all([Permission.init(), Role.init(), User.init()]);
  if (log) console.log(`Đã seed ${Object.keys(permissionDescriptions).length} quyền, ${roleDefinitions.length} vai trò và dữ liệu mẫu. Admin: ${adminEmail}`);
  return { roles, adminEmail };
}
if (require.main === module) {
  (async () => {
    try {
      await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/rbac_fullstack');
      await seedDatabase({ log: true });
    } catch (error) {
      console.error('Không thể seed:', error.message);
      process.exitCode = 1;
    } finally {
      await mongoose.disconnect();
    }
  })();
}
module.exports = { seedDatabase };
