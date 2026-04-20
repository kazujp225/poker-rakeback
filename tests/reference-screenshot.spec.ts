import { test } from "@playwright/test";
import path from "path";

const ARTIFACTS_DIR = path.join(__dirname, "artifacts");

test("reference page (somuchpoker参考) のモバイルスクリーンショット", async ({ page }) => {
  await page.goto("/reference/index.html");
  await page.waitForLoadState("networkidle");
  await page.screenshot({
    path: path.join(ARTIFACTS_DIR, "reference-mobile-index.png"),
    fullPage: true,
  });

  await page.goto("/reference/items/manila-spring-2026.html");
  await page.waitForLoadState("networkidle");
  await page.screenshot({
    path: path.join(ARTIFACTS_DIR, "reference-mobile-promo-detail.png"),
    fullPage: true,
  });

  await page.goto("/reference/items/jopt-manila-2026.html");
  await page.waitForLoadState("networkidle");
  await page.screenshot({
    path: path.join(ARTIFACTS_DIR, "reference-mobile-ad-detail.png"),
    fullPage: true,
  });
});
