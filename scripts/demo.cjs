// MongoDB thật nhưng tạm thời: tiện chạy bài mà chưa cài MongoDB/Docker.
const path = require("node:path");
const { createRequire } = require("node:module");
const { randomBytes } = require("node:crypto");
const fromBackend = createRequire(
  path.resolve(__dirname, "../backend/package.json"),
);
process.env.MONGOMS_DOWNLOAD_DIR ||= "/tmp/rbac-mongodb-binaries";
process.env.MONGOMS_DISTRO ||= "ubuntu-22.04";
process.env.JWT_SECRET ||= randomBytes(48).toString("hex");
process.env.CORS_ORIGINS ||= "http://localhost:3001,http://127.0.0.1:3001";
async function main() {
  const { MongoMemoryServer } = fromBackend("mongodb-memory-server");
  const mongoose = fromBackend("mongoose");
  const { createApp } = fromBackend("./app");
  const { seedDatabase } = fromBackend("./seed");
  const database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri("rbac_demo"));
  await seedDatabase({ log: true });
  const server = createApp().listen(
    Number(process.env.PORT || 3001),
    "0.0.0.0",
    () => {
      console.log(`RBAC demo: http://localhost:${process.env.PORT || 3001}`);
      console.log(
        "Dữ liệu demo sẽ mất khi dừng. Xem README để dùng MongoDB lưu bền.",
      );
    },
  );
  async function stop() {
    server.close(async () => {
      await mongoose.disconnect();
      await database.stop();
      process.exit(0);
    });
  }
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
