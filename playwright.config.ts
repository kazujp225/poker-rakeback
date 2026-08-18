import { defineConfig, devices } from "@playwright/test";
import path from "path";
import os from "os";

/**
 * Playwright config for poker-rakeback mock app.
 *
 * - Next.js dev server を自動起動 (http://localhost:3000)
 * - 既に dev server が上がっていればそれを再利用
 * - レポートや一時出力はプロジェクト外に置く。
 *   (Next.jsのdev mode が project root のファイル変更を Fast Refresh で拾って
 *    テスト中に rebuild を連発するのを避けるため)
 */
const OUT_ROOT = path.join(os.tmpdir(), "poker-rakeback-playwright");

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  outputDir: path.join(OUT_ROOT, "test-results"),
  reporter: [
    ["list"],
    ["html", { outputFolder: path.join(OUT_ROOT, "playwright-report"), open: "never" }],
  ],
  use: {
    baseURL: process.env.PLAYWRIGHT_TEST_BASE_URL || "http://localhost:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    actionTimeout: 10_000,
    navigationTimeout: 30_000,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Pixel 7"] },
    },
    {
      name: "webkit",
      testMatch: /(?:email-auth|zoom-navigation)\.spec\.ts/,
      use: { ...devices["iPhone 15"] },
    },
  ],
  // 既に dev が別ターミナルで起動済のときは PW_SKIP_SERVER=1 で二重起動を抑制
  webServer: process.env.PW_SKIP_SERVER
    ? undefined
    : {
        command: "npm run dev",
        url: "http://localhost:3000",
        reuseExistingServer: true,
        timeout: 120_000,
      },
});
