import { test } from "@playwright/test";
import path from "path";

/**
 * fullPage=false で viewport 内のみキャプチャ。「画面を開いた時点でタイトルまで見えるか」を確認する用。
 */
test("reference 詳細 viewport (初期表示) のスクショ", async ({ page }) => {
  await page.goto("/reference/promo/1.html");
  await page.waitForLoadState("networkidle");
  await page.screenshot({
    path: path.join(__dirname, "artifacts", "reference-promo1-viewport.png"),
    fullPage: false,
  });

  await page.goto("/reference/ad/1.html");
  await page.waitForLoadState("networkidle");
  await page.screenshot({
    path: path.join(__dirname, "artifacts", "reference-ad1-viewport.png"),
    fullPage: false,
  });
});
