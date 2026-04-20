import { test } from "@playwright/test";
import path from "path";

const ARTIFACTS_DIR = path.join(__dirname, "artifacts");

test("reference page (somuchpoker参考) のモバイルスクリーンショット", async ({ page }) => {
  // 一覧
  await page.goto("/reference/index.html");
  await page.waitForLoadState("networkidle");
  await page.screenshot({
    path: path.join(ARTIFACTS_DIR, "reference-mobile-index.png"),
    fullPage: true,
  });

  // プロモ詳細
  await page.goto("/reference/promo/1.html");
  await page.waitForLoadState("networkidle");
  await page.screenshot({
    path: path.join(ARTIFACTS_DIR, "reference-mobile-promo-detail.png"),
    fullPage: true,
  });

  // 広告詳細
  await page.goto("/reference/ad/1.html");
  await page.waitForLoadState("networkidle");
  await page.screenshot({
    path: path.join(ARTIFACTS_DIR, "reference-mobile-ad-detail.png"),
    fullPage: true,
  });
});
