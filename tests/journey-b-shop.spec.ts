import { test, expect } from "@playwright/test";
import path from "path";

const ARTIFACTS_DIR = path.join(__dirname, "artifacts");

/**
 * ジャーニーB: 店舗スタッフ席操作
 * Juan (Metro) でログイン → 席ダッシュボードで taro/hanako の席バッジ確認
 *   → (Metro向けの pending が 0 件 のため) 同一テストで Maria (Solaire) に切り替えてプロモ認証を承認
 *
 * Note: Juan (Metro / r-ph-1) は seed 上 pending = 0。
 *       hanako のプロモ認証 pending は Solaire と RWM のみ。
 *       そのため承認アクションは Maria(Solaire) で実施する。
 */
test("ジャーニーB: 店舗スタッフ席操作 (Juan / Metro + Maria / Solaire)", async ({ page }) => {
  // シード状態にリセット
  await page.goto("/");
  await page.evaluate(() => window.localStorage.clear());

  // --- Juan (Metro) フェーズ ---
  // 1. /login → 店舗スタッフタブ → Juan (Metro) クリック
  await page.goto("/login");
  await page.getByRole("button", { name: "店舗スタッフ", exact: true }).click();
  const juanBtn = page.getByRole("button", { name: /Juan \(Metro\)/ });
  await expect(juanBtn).toBeVisible();
  await juanBtn.click();

  // 2. /shop/dashboard 遷移、「席ダッシュボード」タイトル表示
  await page.waitForURL(/\/shop\/dashboard/, { timeout: 10_000 });
  await expect(page.getByRole("heading", { name: "席ダッシュボード" })).toBeVisible();

  // 3. アクティブなプレイヤーの席バッジが表示されている
  //    (テーブル名と定員表示が連結したaccessible nameになるので filter で指定)
  //    Metro Card Club: Table 2 → taro_poker (席#5 active)
  const tableTab2 = page.locator("button").filter({ hasText: /^Table 2\s*\d+\/\d+$/ });
  await tableTab2.scrollIntoViewIfNeeded();
  await tableTab2.click();
  await expect(page.getByText("taro_poker").first()).toBeVisible();

  //    Table 1 → hanako_aces (席#2 on_break)
  const tableTab1 = page.locator("button").filter({ hasText: /^Table 1\s*\d+\/\d+$/ });
  await tableTab1.scrollIntoViewIfNeeded();
  await tableTab1.click();
  await expect(page.getByText("hanako_aces").first()).toBeVisible();

  // 4. ボトムタブの「認証」が見える
  const promoNav = page.getByRole("link").filter({ hasText: /^認証\d*$/ });
  await expect(promoNav).toBeVisible();

  // --- Maria (Solaire) フェーズ: pending を承認するため ---
  // 5. ログアウトして Maria で再ログイン
  await page.goto("/login");
  await page.getByRole("button", { name: "店舗スタッフ", exact: true }).click();
  const mariaBtn = page.getByRole("button", { name: /Maria \(Solaire\)/ });
  await expect(mariaBtn).toBeVisible();
  await mariaBtn.click();
  await page.waitForURL(/\/shop\/dashboard/, { timeout: 10_000 });

  // Maria のボトムタブ「認証」 (Solaire向けのpending は 1件)
  const mariaPromoNav = page.getByRole("link").filter({ hasText: /^認証\d*$/ });
  await expect(mariaPromoNav).toBeVisible();
  await mariaPromoNav.click();
  await page.waitForURL(/\/shop\/promo-approvals/);

  // pending フィルタで対象行が見える
  await page.getByRole("button", { name: "認証待ち" }).click();
  const hanakoRow = page.locator("tr", { hasText: "hanako_aces" });
  await expect(hanakoRow).toBeVisible();

  // 該当行の「承認」ボタンをクリック
  await hanakoRow.getByRole("button", { name: "承認" }).click();

  // 全件表示に切り替えて、hanakoの行のステータスが「承認」になっていることを確認
  await page.getByRole("button", { name: "全件" }).click();
  const hanakoRowAfter = page.locator("tr", { hasText: "hanako_aces" });
  // StatusTag "承認" (span, 厳密一致) が表示される
  await expect(
    hanakoRowAfter.locator("span").filter({ hasText: /^承認$/ }).first()
  ).toBeVisible();

  // スクリーンショット (最終画面)
  await page.screenshot({
    path: path.join(ARTIFACTS_DIR, "journey-b-shop-promo-approvals.png"),
    fullPage: true,
  });
});
