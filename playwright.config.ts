import { defineConfig, devices } from "@playwright/test";
import path from "path";
import os from "os";

import {
  E2E_BASE_URL,
  E2E_DATABASE_URL,
  createIsolatedE2eEnvironment,
} from "./scripts/e2e-test-environment";

/**
 * Playwright config for poker-rakeback mock app.
 *
 * - 隔離DBのmigration/QA seed後にNext.js dev serverを自動起動
 * - 任意の起動済みserverは再利用しない
 * - レポートや一時出力はプロジェクト外に置く。
 *   (Next.jsのdev mode が project root のファイル変更を Fast Refresh で拾って
 *    テスト中に rebuild を連発するのを避けるため)
 */
const SHARD_ID = process.env.E2E_SHARD_ID
if (SHARD_ID && !/^(?:[1-9]|1[0-2])$/.test(SHARD_ID)) throw new Error("E2E_SHARD_ID must be between 1 and 12")
const OUT_ROOT = path.join(
  os.tmpdir(),
  "poker-rakeback-playwright",
  ...(SHARD_ID ? [`shard-${SHARD_ID}`] : []),
);

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  // E2E サーバーは next dev で動くため、初回アクセスのルートは
  // その場で JIT コンパイルされる。CI ランナーではこの分だけ
  // 素の操作時間より数倍遅くなる（実測: ローカル8-10s に対し CI 20-33s）。
  // 既定の30秒では最初のジャーニーが恒常的に落ちるため余裕を持たせる。
  timeout: 90_000,
  expect: {
    // expect.poll / toBeVisible の既定は5秒。CI では next dev の
    // 初回コンパイルを挟むリクエストがこれを超える（journey C は
    // ローカル8.7s に対し CI 35.2s）。待ち時間を延ばすだけで、
    // 判定条件は緩めない。
    timeout: 20_000,
  },
  outputDir: path.join(OUT_ROOT, "test-results"),
  reporter: [
    ["list"],
    ["html", { outputFolder: path.join(OUT_ROOT, "playwright-report"), open: "never" }],
  ],
  use: {
    baseURL: E2E_BASE_URL,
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
  webServer: {
    command: "npm run e2e:server",
    url: E2E_BASE_URL,
    env: {
      ...createIsolatedE2eEnvironment(process.env),
      DATABASE_URL: E2E_DATABASE_URL,
      DIRECT_DATABASE_URL: E2E_DATABASE_URL,
    },
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
