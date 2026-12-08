const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { seedDatabase } = require('../seed');
const Permission = require('../models/Permission');
const User = require('../models/User');

function preserveEnvironment(t) {
  const keys = ['NODE_ENV', 'SEED_ADMIN_EMAIL', 'SEED_ADMIN_PASSWORD', 'SEED_DEMO_PASSWORD'];
  const original = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  t.after(() => {
    for (const key of keys) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
  });
}

test('Production seed rejects missing or weak credentials before touching the database', async t => {
  preserveEnvironment(t);
  process.env.NODE_ENV = 'production';
  const updateOne = Permission.updateOne;
  let databaseWrites = 0;
  Permission.updateOne = () => { databaseWrites += 1; throw new Error('Unexpected database write'); };
  t.after(() => { Permission.updateOne = updateOne; });

  for (const [admin, demo, rejectedKey] of [
    [undefined, 'Samples@2026', 'SEED_ADMIN_PASSWORD'],
    ['Admin@2026', undefined, 'SEED_DEMO_PASSWORD'],
    ['123', 'Samples@2026', 'SEED_ADMIN_PASSWORD'],
    ['Admin@2026', 'weak-password', 'SEED_DEMO_PASSWORD'],
  ]) {
    if (admin === undefined) delete process.env.SEED_ADMIN_PASSWORD;
    else process.env.SEED_ADMIN_PASSWORD = admin;
    if (demo === undefined) delete process.env.SEED_DEMO_PASSWORD;
    else process.env.SEED_DEMO_PASSWORD = demo;
    await assert.rejects(seedDatabase(), error => {
      assert.match(error.message, new RegExp(rejectedKey));
      if (admin) assert.ok(!error.message.includes(admin));
      if (demo) assert.ok(!error.message.includes(demo));
      return true;
    });
  }
  assert.equal(databaseWrites, 0);
});

test('Production seed applies explicit passwords to all new users and preserves existing credentials on reseed', { timeout: 180000 }, async t => {
  preserveEnvironment(t);
  process.env.NODE_ENV = 'production';
  process.env.SEED_ADMIN_EMAIL = 'production-admin@example.com';
  process.env.SEED_ADMIN_PASSWORD = 'PrivateAdmin@2026';
  process.env.SEED_DEMO_PASSWORD = 'PrivateSamples@2026';
  const mongo = process.env.TEST_MONGODB_URI ? null : await MongoMemoryServer.create();
  t.after(async () => {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    if (mongo) await mongo.stop();
  });
  await mongoose.connect(process.env.TEST_MONGODB_URI || mongo.getUri(), { dbName: `rbac_production_seed_${process.pid}_${Date.now()}` });
  await seedDatabase();
  const users = await User.find().select('+passwordHash');
  assert.equal(users.length, 14);
  const originalHashes = new Map();
  for (const user of users) {
    const expected = user.email === process.env.SEED_ADMIN_EMAIL ? process.env.SEED_ADMIN_PASSWORD : process.env.SEED_DEMO_PASSWORD;
    assert.ok(await bcrypt.compare(expected, user.passwordHash), `Explicit password missing for ${user.email}`);
    originalHashes.set(String(user._id), user.passwordHash);
  }
  process.env.SEED_ADMIN_PASSWORD = 'DifferentAdmin@2026';
  process.env.SEED_DEMO_PASSWORD = 'DifferentSamples@2026';
  await seedDatabase();
  const reseeded = await User.find().select('+passwordHash');
  assert.equal(reseeded.length, users.length);
  for (const user of reseeded) assert.equal(user.passwordHash, originalHashes.get(String(user._id)));
});
