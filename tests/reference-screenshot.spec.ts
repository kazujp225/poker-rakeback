import { test } from "@playwright/test";
import path from "path";

const ARTIFACTS_DIR = path.join(__dirname, "artifacts");

test("reference page (somuchpoker参考) のスクリーンショット", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/reference/index.html");
  await page.waitForLoadState("networkidle");
  await page.screenshot({
    path: path.join(ARTIFACTS_DIR, "reference-desktop.png"),
    fullPage: true,
  });

  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/reference/index.html");
  await page.waitForLoadState("networkidle");
  await page.screenshot({
    path: path.join(ARTIFACTS_DIR, "reference-mobile.png"),
    fullPage: true,
  });
});
