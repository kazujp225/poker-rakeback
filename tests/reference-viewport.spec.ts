import { test } from "@playwright/test";
import path from "path";

/** モバイル viewport の初期表示（fullPage=false）を撮って、
 *  「画面を開いた瞬間に題名まで見える」を確認する。 */
test("reference 詳細 viewport (初期表示) のスクショ", async ({ page }) => {
  await page.goto("/reference/items/manila-spring-2026.html");
  await page.waitForLoadState("networkidle");
  await page.screenshot({
    path: path.join(__dirname, "artifacts", "reference-promo-viewport.png"),
    fullPage: false,
  });

  await page.goto("/reference/items/jopt-manila-2026.html");
  await page.waitForLoadState("networkidle");
  await page.screenshot({
    path: path.join(__dirname, "artifacts", "reference-ad-viewport.png"),
    fullPage: false,
  });
});
