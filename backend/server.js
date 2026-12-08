require('dotenv').config({ path: require('node:path').join(__dirname, '.env'), quiet: true });
const mongoose = require('mongoose');
const { createApp } = require('./app');
async function startServer() {
  const app = createApp();
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/rbac_fullstack');
  const port = Number(process.env.PORT || 3001);
  const server = app.listen(port, '0.0.0.0', () => console.log(`RBAC: http://localhost:${port} | API: http://localhost:${port}/api/v1`));
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
    server.close(async () => { await mongoose.disconnect(); process.exit(0); });
  });
  return server;
}
if (require.main === module) {
  (async () => { try { await startServer(); } catch (error) { console.error('Không thể khởi động:', error.message); process.exitCode = 1; } })();
}
module.exports = { startServer };
