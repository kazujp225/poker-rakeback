import { test, expect } from "@playwright/test";
import path from "path";

const ARTIFACTS_DIR = path.join(__dirname, "artifacts");

/**
 * ジャーニーA: プレイヤー稼働フロー
 * taro_pokerでログイン → 稼働画面 → 休憩 → 再開 → 終了 → ポイント確認
 */
test("ジャーニーA: プレイヤー稼働フロー (taro_poker)", async ({ page }) => {
  // シード状態にリセット。まずトップページをロードしてから localStorage をクリアする
  await page.goto("/");
  await page.evaluate(() => window.localStorage.clear());

  // 1. /login → プレイヤータブ → taro_poker クリック
  await page.goto("/login");
  await page.getByRole("button", { name: "プレイヤー", exact: true }).click();
  await page.getByRole("button", { name: /taro_poker/ }).click();

  // 2. /player/home に遷移 + 「稼働画面へ」CTA を確認
  await page.waitForURL(/\/player\/home/, { timeout: 15_000 });
  const ctaGoActive = page.getByRole("link", { name: "稼働画面へ" });
  await expect(ctaGoActive).toBeVisible();

  // 3. 「稼働画面へ」→ /player/session/active
  await ctaGoActive.click();
  await page.waitForURL(/\/player\/session\/active/);
  await expect(page.locator("text=現在のステータス")).toBeVisible();
  await expect(page.locator("span").filter({ hasText: /^稼働中$/ }).first()).toBeVisible();

  // 4. 「休憩にする」→ ステータスが「休憩中」に
  await page.getByRole("button", { name: "休憩にする" }).click();
  await expect(page.locator("span").filter({ hasText: /^休憩中$/ }).first()).toBeVisible();

  // 5. 「プレイを再開する」→ ステータスが「稼働中」に戻る
  await page.getByRole("button", { name: "プレイを再開する" }).click();
  await expect(page.locator("span").filter({ hasText: /^稼働中$/ }).first()).toBeVisible();

  // 6. 「稼働を終了する」→ 確認モーダル「終了する」→ /player/session
  await page.getByRole("button", { name: "稼働を終了する" }).click();
  // モーダル内の「終了する」ボタンだけをクリック (「稼働を終了する」と衝突しないようexactで絞る)
  await page.getByRole("button", { name: "終了する", exact: true }).click();
  await page.waitForURL(/\/player\/session$/, { timeout: 10_000 });

  // 7. /player/points に遷移、承認待ちのエントリが存在することを確認
  await page.goto("/player/points");
  const pendingRows = page.locator("tr", { hasText: "承認待ち" });
  await expect(pendingRows.first()).toBeVisible();
  expect(await pendingRows.count()).toBeGreaterThan(0);

  // スクリーンショット (最終画面)
  await page.screenshot({
    path: path.join(ARTIFACTS_DIR, "journey-a-player-points.png"),
    fullPage: true,
  });
});
