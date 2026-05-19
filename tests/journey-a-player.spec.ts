import { test, expect } from "@playwright/test";
import path from "path";

const ARTIFACTS_DIR = path.join(__dirname, "artifacts");

/**
 * ジャーニーA: プレイヤー稼働フロー
 * taro_pokerでログイン → 稼働画面 → 休憩 → 再開 → 終了 → ポイント確認
 */
test("ジャーニーA: プレイヤー稼働フロー (taro_poker)", async ({ page }) => {
  // シード状態にリセット
  await page.context().clearCookies();
  await page.goto("/");
  await page.evaluate(() => window.localStorage.clear());

  // 1. /login → PLAYERタブ → taro_poker クリック
  await page.goto("/login");
  await page.getByRole("button", { name: /PLAYER/ }).click();
  await page.getByRole("button", { name: /taro_poker/ }).click();

  // 2. /player/home に遷移
  await page.waitForURL(/\/player\/home/, { timeout: 15_000 });
  await expect(page.getByText("taro_pokerさん")).toBeVisible();

  // 3. 稼働画面へ遷移
  await page.goto("/player/session/active");

  // 4. ステータス表示を待つ（「ACTIVE」 or 「STATUS」が表示される）
  const activeStatus = page.getByText("ACTIVE").first();
  const noSession = page.getByText("アクティブなセッションがありません");
  await expect(activeStatus.or(noSession)).toBeVisible({ timeout: 10_000 });

  // セッションが表示されていることを確認
  await expect(activeStatus).toBeVisible();
  await expect(page.getByText("PLAY TIME")).toBeVisible();

  // 5. 「休憩にする」→ ステータスが「BREAK」に
  await page.getByRole("button", { name: "休憩にする" }).click();
  await expect(page.getByText("BREAK")).toBeVisible();

  // 6. 「プレイを再開する」→ ステータスが「ACTIVE」に戻る
  await page.getByRole("button", { name: "プレイを再開する" }).click();
  await expect(page.getByText("ACTIVE").first()).toBeVisible();

  // 7. 「稼働を終了する」→ 確認モーダル「終了する」→ /player/session
  await page.getByRole("button", { name: "稼働を終了する" }).click();
  await page.getByRole("button", { name: "終了する", exact: true }).click();
  await page.waitForURL(/\/player\/session$/, { timeout: 10_000 });

  // 8. /player/points に遷移、PENDING ポイントが存在することを確認
  await page.goto("/player/points");
  // PENDING セクションにポイントが表示されている
  await expect(page.getByText("PENDING")).toBeVisible();
  const pendingValue = page.locator("text=/\\d+\\s*pt/").nth(1); // 2番目のpt値がPENDING
  await expect(pendingValue).toBeVisible();

  // スクリーンショット
  await page.screenshot({
    path: path.join(ARTIFACTS_DIR, "journey-a-player-points.png"),
    fullPage: true,
  });
});
