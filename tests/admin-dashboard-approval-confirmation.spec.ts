import { expect, test, type Page } from "@playwright/test";

async function loginAsAdmin(page: Page) {
  await page.goto("/login");
  await page.locator('input[type="email"]').fill("admin@example.com");
  await page.locator('input[type="password"]').fill("password123");
  await page.getByRole("button", { name: /^ログイン$/ }).click();
  await page.waitForURL(/\/admin\/dashboard/, { timeout: 15_000 });
}

test("ダッシュボードのプロモ承認は確認ダイアログを経由する", async ({ page }) => {
  test.setTimeout(60_000);
  await loginAsAdmin(page);
  await page.getByRole("button", { name: /プロモ 承認待ち/ }).click();

  const listDialog = page.getByRole("dialog", { name: "プロモ承認待ち一覧" });
  await expect(listDialog).toBeVisible();
  const approveButton = listDialog.getByRole("button", { name: "承認", exact: true }).first();
  await expect(approveButton).toBeVisible({ timeout: 45_000 });
  await approveButton.click();

  const confirmDialog = page.getByRole("dialog", { name: "プロモ申込を承認しますか？" });
  await expect(confirmDialog).toBeVisible();
  await expect(confirmDialog.getByText("開催会場", { exact: true })).toBeVisible();
  await expect(confirmDialog.getByText("承認すると即時反映されます。内容を確認してから実行してください。")).toBeVisible();
  await confirmDialog.getByRole("button", { name: "キャンセル" }).click();
  await expect(confirmDialog).toHaveCount(0);
});

test("ダッシュボードのポイント承認は確認ダイアログを経由する", async ({ page }) => {
  test.setTimeout(60_000);
  await loginAsAdmin(page);
  await page.getByRole("button", { name: /ポイント承認待ち/ }).click();

  const listDialog = page.getByRole("dialog", { name: "ポイント承認待ち一覧" });
  await expect(listDialog).toBeVisible();
  const approveButton = listDialog.getByRole("button", { name: "承認", exact: true }).first();
  await expect(approveButton).toBeVisible({ timeout: 45_000 });
  await approveButton.click();

  const confirmDialog = page.getByRole("dialog", { name: "ポイント付与を承認しますか？" });
  await expect(confirmDialog).toBeVisible();
  await expect(confirmDialog.getByText("付与ポイント", { exact: true })).toBeVisible();
  await confirmDialog.getByRole("button", { name: "キャンセル" }).click();
  await expect(confirmDialog).toHaveCount(0);
});
