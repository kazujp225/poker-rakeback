import { defineConfig, devices } from "@playwright/test"
import os from "node:os"
import path from "node:path"

const outputRoot = path.join(os.tmpdir(), "poker-rakeback-playwright-qa-safety")

export default defineConfig({
  testDir: "./tests",
  testMatch: /qa-data-safety\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  outputDir: path.join(outputRoot, "test-results"),
  reporter: [["list"]],
  use: {
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: undefined,
})
