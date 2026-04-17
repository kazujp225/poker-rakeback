import { test, expect } from "@playwright/test";
import path from "path";

const ARTIFACTS_DIR = path.join(__dirname, "artifacts");

/**
 * ジャーニーC: 管理者操作
 * 管理者 一郎でログイン → プロモ申込承認 → ポイント承認
 */
test("ジャーニーC: 管理者操作 (管理者 一郎)", async ({ page }) => {
  // シード状態にリセット
  await page.goto("/");
  await page.evaluate(() => window.localStorage.clear());

  // 1. /login → 管理者タブ → 「管理者 一郎」クリック
  await page.goto("/login");
  await page.getByRole("button", { name: "管理者", exact: true }).click();
  // タブ切替で admin リストが出るのを待ってからクリック
  const adminBtn = page.getByRole("button", { name: /管理者 一郎/ });
  await expect(adminBtn).toBeVisible();
  await adminBtn.click();

  // 2. /admin/dashboard、サマリーカード表示
  await page.waitForURL(/\/admin\/dashboard/, { timeout: 10_000 });
  await expect(page.getByRole("heading", { name: "ダッシュボード" })).toBeVisible();
  await expect(page.getByText("稼働中プレイヤー")).toBeVisible();

  // 3. /admin/promo-applications に移動、pendingのkenta_bluffの申込が表示
  await page.goto("/admin/promo-applications");
  await expect(page.getByRole("heading", { name: "プロモ申込承認" })).toBeVisible();

  const kentaRow = page.locator("tr", { hasText: "kenta_bluff" });
  await expect(kentaRow).toBeVisible();

  // 4. kentaの行の「承認」ボタンをクリック
  await kentaRow.getByRole("button", { name: "承認" }).click();

  // フィルタを「全件」に切り替えてステータスが「承認済」になっていることを確認
  await page.getByRole("button", { name: "全件" }).click();
  const kentaRowAfter = page.locator("tr", { hasText: "kenta_bluff" });
  await expect(kentaRowAfter.getByText("承認済")).toBeVisible();

  // 5. /admin/point-approvals に移動、pendingエントリが表示
  await page.goto("/admin/point-approvals");
  await expect(page.getByRole("heading", { name: "ポイント付与承認" })).toBeVisible();

  const pendingRows = page.locator("tr", { hasText: "承認待ち" });
  await expect(pendingRows.first()).toBeVisible();
  const pendingCountBefore = await pendingRows.count();
  expect(pendingCountBefore).toBeGreaterThan(0);

  // 6. 1件承認 → ステータスが「確定」に
  const firstApprove = page
    .locator("tr", { hasText: "承認待ち" })
    .first()
    .getByRole("button", { name: "承認" });
  await firstApprove.click();

  // 「全件」に切り替えて「確定」タグが表示される
  await page.getByRole("button", { name: "全件" }).click();
  await expect(page.locator("span").filter({ hasText: /^確定$/ }).first()).toBeVisible();

  // スクリーンショット (最終画面)
  await page.screenshot({
    path: path.join(ARTIFACTS_DIR, "journey-c-admin-point-approvals.png"),
    fullPage: true,
  });
});
