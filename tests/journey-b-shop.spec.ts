import { test, expect } from "@playwright/test";
import path from "path";

const ARTIFACTS_DIR = path.join(__dirname, "artifacts");

/**
 * ジャーニーB: 店舗スタッフ席操作
 * Juan (Metro) でログイン → 席ダッシュボードで taro/hanako の席バッジ確認
 *   → Maria (Solaire) に切り替えてプロモ認証を承認
 */
test("ジャーニーB: 店舗スタッフ席操作 (Juan / Metro + Maria / Solaire)", async ({ page }) => {
  // シード状態にリセット
  await page.goto("/");
  await page.evaluate(() => window.localStorage.clear());

  // --- Juan (Metro) フェーズ ---
  await page.goto("/login");
  await page.getByRole("button", { name: /SHOP/ }).click();
  const juanBtn = page.getByRole("button", { name: /Juan \(Metro\)/ });
  await expect(juanBtn).toBeVisible();
  await juanBtn.click();

  // /shop/dashboard 遷移
  await page.waitForURL(/\/shop\/dashboard/, { timeout: 10_000 });
  await expect(page.getByRole("heading", { name: "席ダッシュボード" })).toBeVisible();

  // テーブルタブが表示されている（Metro には Table 1-3 がある）
  const tableTab2 = page.locator("button").filter({ hasText: /Table 2/ });
  await expect(tableTab2).toBeVisible({ timeout: 10_000 });
  await tableTab2.click();

  // taro_poker が Table 2 席#5 に表示
  await expect(page.getByText("taro_poker").first()).toBeVisible({ timeout: 5000 });

  // Table 1 → hanako_aces (席#2 on_break)
  const tableTab1 = page.locator("button").filter({ hasText: /Table 1/ });
  await tableTab1.click();
  await expect(page.getByText("hanako_aces").first()).toBeVisible({ timeout: 5000 });

  // ボトムナビの「認証」が見える
  const promoNav = page.getByRole("link").filter({ hasText: /認証/ });
  await expect(promoNav).toBeVisible();

  // --- Maria (Solaire) フェーズ: pending を承認 ---
  await page.goto("/login");
  await page.getByRole("button", { name: /SHOP/ }).click();
  const mariaBtn = page.getByRole("button", { name: /Maria \(Solaire\)/ });
  await expect(mariaBtn).toBeVisible();
  await mariaBtn.click();
  await page.waitForURL(/\/shop\/dashboard/, { timeout: 10_000 });

  // ボトムナビ「認証」→ promo-approvals
  const mariaPromoNav = page.getByRole("link").filter({ hasText: /認証/ });
  await expect(mariaPromoNav).toBeVisible();
  await mariaPromoNav.click();
  await page.waitForURL(/\/shop\/promo-approvals/);

  // pending フィルタで hanako の行が見える
  await page.getByRole("button", { name: "認証待ち" }).click();
  const hanakoRow = page.locator("tr", { hasText: "hanako_aces" });
  await expect(hanakoRow).toBeVisible();

  // 「承認」ボタンをクリック
  await hanakoRow.getByRole("button", { name: "承認" }).click();

  // 全件表示に切り替えて承認済を確認
  await page.getByRole("button", { name: "全件" }).click();
  const hanakoRowAfter = page.locator("tr", { hasText: "hanako_aces" });
  await expect(
    hanakoRowAfter.locator("span").filter({ hasText: /^承認$/ }).first()
  ).toBeVisible();

  // スクリーンショット
  await page.screenshot({
    path: path.join(ARTIFACTS_DIR, "journey-b-shop-promo-approvals.png"),
    fullPage: true,
  });
});
