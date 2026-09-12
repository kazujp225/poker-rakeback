import { defineConfig, devices } from "@playwright/test"
import os from "node:os"
import path from "node:path"

// tests/release/sweep.spec.ts lives under the default config's testDir ("./tests"),
// so it would also be collected by `npm run e2e`. This flag lets the spec skip
// itself unless the sweep config is the one running.
process.env.RELEASE_SWEEP = "1"

// 既定値を置くと素の `npm run e2e:release:sweep` が本番を数百ページ巡回してしまうので、
// 対象 URL は必ず明示させる。
const BASE_URL = process.env.RELEASE_BASE_URL?.trim()
if (!BASE_URL) {
  throw new Error(
    "RELEASE_BASE_URL is required. Example: RELEASE_BASE_URL=https://poker-rakeback.onrender.com npm run e2e:release:sweep",
  )
}

// スイープ後に残る本番セッション storageState と成果物は `npm run e2e:release:clean` で消す。
const OUT_ROOT = path.join(os.tmpdir(), "poker-rakeback-release")
const SWEEP = /sweep\.spec\.ts/

// 小型スマホ幅（Chromium）。sweep.spec.ts 側で既定は ja のみに絞る
const narrow = (width: number, height: number) => ({
  ...devices["Pixel 7"],
  viewport: { width, height },
  screen: { width, height },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
})

export default defineConfig({
  testDir: "./tests/release",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  // 1テストが多数ページを巡回するため長め
  timeout: 600_000,
  expect: { timeout: 20_000 },
  outputDir: path.join(OUT_ROOT, "test-results"),
  reporter: [
    ["list"],
    ["html", { outputFolder: path.join(OUT_ROOT, "playwright-report"), open: "never" }],
  ],
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    screenshot: "off",
    video: "off",
    actionTimeout: 15_000,
    navigationTimeout: 60_000,
  },
  projects: [
    {
      name: "setup",
      testMatch: /auth\.setup\.ts/,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "desktop",
      testMatch: SWEEP,
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    {
      name: "mobile",
      testMatch: SWEEP,
      dependencies: ["setup"],
      use: { ...devices["Pixel 7"] },
    },
    {
      name: "mobile-webkit",
      testMatch: SWEEP,
      dependencies: ["setup"],
      use: { ...devices["iPhone 15"] },
    },
    { name: "narrow-320", testMatch: SWEEP, dependencies: ["setup"], use: narrow(320, 568) },
    { name: "narrow-375", testMatch: SWEEP, dependencies: ["setup"], use: narrow(375, 667) },
  ],
  webServer: undefined,
})
