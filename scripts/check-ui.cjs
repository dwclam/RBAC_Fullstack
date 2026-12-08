const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs/promises");
const { createRequire } = require("node:module");
const fromBackend = createRequire(
  path.resolve(__dirname, "../backend/package.json"),
);
const { chromium } = fromBackend("playwright-core");
const baseURL = process.env.RBAC_BASE_URL || "http://localhost:3001";
const output = path.resolve(__dirname, "../output/screenshots");
async function main() {
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox"],
  });
  const failures = [];
  let activePage;
  const accounts = [
    [
      "01-super-admin",
      process.env.SEED_ADMIN_EMAIL || "lam.nd235360@sis.hust.edu.vn",
      process.env.SEED_ADMIN_PASSWORD || "Admin@2026",
      true,
      true,
    ],
    ["02-user-manager", "manager@example.com", "Manager@2026", true, false],
    ["03-auditor", "auditor@example.com", "Auditor@2026", false, false],
    ["04-member", "member@example.com", "Member@2026", false, false],
  ];
  try {
    for (const [name, email, password, canCreate, canDelete] of accounts) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 1050 },
        locale: "vi-VN",
      });
      const page = await context.newPage();
      activePage = page;
      page.setDefaultTimeout(15000);
      page.on("pageerror", (error) =>
        failures.push(`${name}: ${error.message}`),
      );
      await page.goto(baseURL, { waitUntil: "networkidle" });
      await page.locator("#login-email").fill(email);
      await page.locator("#login-password").fill(password);
      await page
        .getByRole("button", { name: "Đăng nhập", exact: true })
        .click();
      await page.getByRole("button", { name: /Đăng xuất/ }).waitFor();
      console.log(`Checking ${name}…`);
      if (name === "04-member") {
        assert.equal(await page.locator("nav").getByRole("button").count(), 1);
        await page
          .getByRole("heading", { name: "Hồ sơ của tôi", exact: true })
          .waitFor();
        const denied = await page.evaluate(async () => {
          const result = await fetch("/api/v1/users", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${sessionStorage.getItem("rbac_access_token")}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              email: "forbidden@example.com",
              fullName: "Forbidden User",
              password: "Forbidden@2026",
            }),
          });
          return result.status;
        });
        assert.equal(denied, 403);
      } else {
        await page.locator("tbody tr").first().waitFor();
        assert.equal(
          await page
            .getByRole("button", { name: "+ Thêm người dùng", exact: true })
            .count(),
          canCreate ? 1 : 0,
        );
        assert.equal(
          (await page
            .locator("tbody")
            .getByRole("button", { name: "Xóa", exact: true })
            .count()) > 0,
          canDelete,
        );
      }
      await page.waitForFunction(
        () => document.querySelectorAll(".toast").length === 0,
        null,
        { timeout: 12000 },
      );
      await page.screenshot({
        path: path.join(output, `${name}.png`),
        fullPage: true,
      });
      if (name === "01-super-admin") {
        const unique = Date.now();
        const testEmail = `ui-${unique}@example.com`;
        const testName = `Kiểm thử giao diện ${unique}`;
        await page
          .getByRole("button", { name: "+ Thêm người dùng", exact: true })
          .click();
        await page.locator("#user-email").fill(testEmail);
        await page.locator("#user-fullName").fill(testName);
        await page.locator("#user-password").fill("Testing@2026");
        await page
          .getByRole("button", { name: "Lưu người dùng", exact: true })
          .click();
        await page.getByRole("dialog").waitFor({ state: "hidden" });
        await page
          .getByRole("button", { name: testName, exact: true })
          .waitFor();
        let row = page.locator("tbody tr").filter({ hasText: testEmail });
        await row.getByRole("button", { name: "Sửa", exact: true }).click();
        await page.locator("#user-phone").fill("+84911222333");
        await page
          .getByRole("button", { name: "Lưu người dùng", exact: true })
          .click();
        await page.getByRole("dialog").waitFor({ state: "hidden" });
        await row.getByRole("button", { name: "Vai trò", exact: true }).click();
        await page
          .getByRole("dialog")
          .locator("label.check")
          .filter({ hasText: "auditor" })
          .getByRole("checkbox")
          .check();
        await page
          .getByRole("dialog")
          .getByRole("button", { name: /Lưu/ })
          .click();
        await page.getByRole("dialog").waitFor({ state: "hidden" });
        await row.getByText("Kiểm toán viên", { exact: true }).waitFor();
        await row.getByRole("button", { name: "Khóa", exact: true }).click();
        await page
          .getByRole("dialog")
          .getByRole("button", { name: "Khóa tài khoản", exact: true })
          .click();
        await page.getByRole("dialog").waitFor({ state: "hidden" });
        await row
          .getByRole("button", { name: "Mở khóa", exact: true })
          .waitFor();
        await row.getByRole("button", { name: "Mở khóa", exact: true }).click();
        await page
          .getByRole("dialog")
          .getByRole("button", { name: "Mở khóa", exact: true })
          .click();
        await page.getByRole("dialog").waitFor({ state: "hidden" });
        await row.getByRole("button", { name: "Khóa", exact: true }).waitFor();
        await row.getByRole("button", { name: "Xóa", exact: true }).click();
        await page
          .getByRole("dialog")
          .getByRole("button", { name: "Xóa người dùng", exact: true })
          .click();
        await page.getByRole("dialog").waitFor({ state: "hidden" });
        await row.waitFor({ state: "hidden" });
        await page
          .locator("nav")
          .getByRole("button", { name: "Vai trò", exact: true })
          .click();
        await page
          .getByRole("heading", { name: "Vai trò", exact: true })
          .waitFor();
        await page
          .getByRole("button", { name: "+ Thêm vai trò", exact: true })
          .click();
        await page.locator("#role-code").fill(`ui-role-${unique}`);
        await page.locator("#role-name").fill(`Vai trò UI ${unique}`);
        await page
          .getByRole("dialog")
          .locator("label.check")
          .filter({ hasText: "users:read" })
          .getByRole("checkbox")
          .check();
        await page
          .getByRole("button", { name: "Lưu vai trò", exact: true })
          .click();
        await page.getByRole("dialog").waitFor({ state: "hidden" });
        const roleRow = page
          .locator("tbody tr")
          .filter({ hasText: `ui-role-${unique}` });
        await roleRow.waitFor();
        await roleRow.getByRole("button", { name: "Sửa", exact: true }).click();
        await page
          .locator("#role-description")
          .fill("Được cập nhật qua kiểm thử giao diện.");
        await page
          .getByRole("button", { name: "Lưu vai trò", exact: true })
          .click();
        await page.getByRole("dialog").waitFor({ state: "hidden" });
        await roleRow
          .getByText("Được cập nhật qua kiểm thử giao diện.", { exact: true })
          .waitFor();
        await roleRow.getByRole("button", { name: "Xóa", exact: true }).click();
        await page
          .getByRole("dialog")
          .getByRole("button", { name: "Xóa vai trò", exact: true })
          .click();
        await page.getByRole("dialog").waitFor({ state: "hidden" });
        await roleRow.waitFor({ state: "hidden" });
        await page.waitForFunction(
          () => document.querySelectorAll(".toast").length === 0,
          null,
          { timeout: 12000 },
        );
        await page.screenshot({
          path: path.join(output, "05-roles.png"),
          fullPage: true,
        });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.screenshot({
          path: path.join(output, "06-mobile.png"),
          fullPage: true,
        });
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
          "Mobile page should not overflow horizontally",
        );
      }
      if (name === "02-user-manager") {
        const ownRow = page.locator("tbody tr").filter({ hasText: email });
        assert.ok(
          await ownRow
            .getByRole("button", { name: "Khóa", exact: true })
            .isDisabled(),
        );
        await page
          .getByRole("button", { name: "+ Thêm người dùng", exact: true })
          .click();
        assert.ok(
          await page
            .getByRole("dialog")
            .locator("label.check")
            .filter({ hasText: "super-admin" })
            .getByRole("checkbox")
            .isDisabled(),
        );
        await page.getByRole("button", { name: "Hủy", exact: true }).click();
      }
      // Removing a token through DevTools must return the UI to login on the next action.
      await page.evaluate(() => sessionStorage.removeItem("rbac_access_token"));
      if (name === "04-member")
        await page.getByRole("button", { name: /Làm mới/ }).click();
      else await page.getByRole("button", { name: /Tải lại/ }).click();
      await page.locator("#login-email").waitFor();
      await page
        .getByText("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", {
          exact: true,
        })
        .waitFor();
      console.log(
        `PASS ${name}: navigation, permissions, session and screenshot`,
      );
      await context.close();
    }
    // Simulate a deployed HTTPS domain while forwarding its requests to the local API.
    const hostedOrigin = "https://rbac-deploy.test";
    const hostedContext = await browser.newContext();
    await hostedContext.route(`${hostedOrigin}/**`, async (route) => {
      const url = new URL(route.request().url());
      const response = await route.fetch({
        url: `${baseURL}${url.pathname}${url.search}`,
      });
      await route.fulfill({ response });
    });
    const hostedPage = await hostedContext.newPage();
    activePage = hostedPage;
    hostedPage.setDefaultTimeout(15000);
    hostedPage.on("pageerror", (error) =>
      failures.push(`hosted: ${error.message}`),
    );
    const hostedRequests = [];
    hostedPage.on("request", (request) => {
      if (request.url().includes("/api/v1/"))
        hostedRequests.push(request.url());
    });
    await hostedPage.goto(hostedOrigin, { waitUntil: "networkidle" });
    assert.equal(await hostedPage.locator(".demo-accounts").count(), 0);
    await hostedPage.locator("#login-email").fill(accounts[0][1]);
    await hostedPage.locator("#login-password").fill(accounts[0][2]);
    await hostedPage
      .getByRole("button", { name: "Đăng nhập", exact: true })
      .click();
    await hostedPage.locator("tbody tr").first().waitFor();
    assert.ok(
      hostedRequests.some(
        (url) => url === `${hostedOrigin}/api/v1/auth/tokens`,
      ),
    );
    assert.ok(
      hostedRequests.every((url) => url.startsWith(`${hostedOrigin}/api/v1/`)),
      "Hosted UI must call its own HTTPS domain",
    );
    await hostedContext.close();
    console.log(
      "PASS hosted HTTPS origin: login/API use current domain; demo autofill hidden.",
    );
    assert.deepEqual(failures, [], "Unexpected browser runtime errors");
    console.log(
      "PASS UI CRUD users/roles, assignment, lock/unlock, mobile, 4 accounts.",
    );
  } catch (error) {
    if (activePage && !activePage.isClosed())
      await activePage.screenshot({
        path: path.join(output, "debug-failure.png"),
        fullPage: true,
      });
    throw error;
  } finally {
    await browser.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
