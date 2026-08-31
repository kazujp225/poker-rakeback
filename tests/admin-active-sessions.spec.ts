import { expect, test, type Page } from "@playwright/test";

async function loginAsAdmin(page: Page) {
  await page.goto("/login");
  await page.locator('input[type="email"]').fill("admin@example.com");
  await page.locator('input[type="password"]').fill("password123");
  await page.getByRole("button", { name: /^ログイン$/ }).click();
  await page.waitForURL(/\/admin\/dashboard/, { timeout: 15_000 });
}

test("管理者が稼働中セッションの強制終了画面を開ける", async ({ page }) => {
  test.setTimeout(90_000);
  await loginAsAdmin(page);

  const activeSessionsLink = page.getByRole("link", { name: "稼動の強制終了" });
  await expect(activeSessionsLink).toHaveAttribute("href", "/admin/active-sessions");
  await Promise.all([
    page.waitForURL(/\/admin\/active-sessions/, {
      waitUntil: "commit",
      timeout: 45_000,
    }),
    activeSessionsLink.click(),
  ]);
  await expect(
    page.getByRole("heading", { name: "稼動の強制終了" }),
  ).toBeVisible();
  await expect(page.getByText("強制終了は取り消せません")).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "稼働中セッションを検索" })).toBeVisible();

  const forceEndButtons = page.getByRole("button", { name: "強制終了", exact: true });
  if ((await forceEndButtons.count()) > 0) {
    await forceEndButtons.first().click();
    const dialog = page.getByRole("dialog", { name: "セッションを強制終了" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("強制終了の理由")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "強制終了を実行" })).toBeVisible();
    await dialog.getByRole("button", { name: "キャンセル" }).click();
    await expect(dialog).toHaveCount(0);
  }
});
