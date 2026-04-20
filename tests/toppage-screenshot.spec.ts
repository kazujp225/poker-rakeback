import { test } from "@playwright/test";
import path from "path";

const ARTIFACTS_DIR = path.join(__dirname, "artifacts");

test("新TopPageとプロモ/広告詳細のスクショ", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.screenshot({
    path: path.join(ARTIFACTS_DIR, "toppage-mobile.png"),
    fullPage: true,
  });

  await page.goto("/promotions/pr-promo-1");
  await page.waitForLoadState("networkidle");
  await page.screenshot({
    path: path.join(ARTIFACTS_DIR, "promo-detail-mobile.png"),
    fullPage: true,
  });

  await page.goto("/promotions/pr-ad-1");
  await page.waitForLoadState("networkidle");
  await page.screenshot({
    path: path.join(ARTIFACTS_DIR, "ad-detail-mobile.png"),
    fullPage: true,
  });
});
