import { expect, test } from "@playwright/test";

test("管理者がその他から店舗別テーブル・レートマスタを開ける", async ({ page }) => {
  await page.goto("/login");
  await page.locator('input[type="email"]').fill("admin@example.com");
  await page.locator('input[type="password"]').fill("password123");
  await page.getByRole("button", { name: /^ログイン$/ }).click();
  await page.waitForURL(/\/admin\/dashboard/, { timeout: 15_000 });

  await page.goto("/admin/more");
  const masterLink = page.getByRole("link", { name: /テーブル・レートマスタ/ });
  await expect(masterLink).toBeVisible();
  await masterLink.click();

  await expect(page).toHaveURL(/\/admin\/tables/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "テーブル・レートマスタ" })).toBeVisible();

  const roomSelect = page.locator("main select").first();
  await expect(roomSelect).toBeVisible();
  await expect(roomSelect).toBeEnabled({ timeout: 15_000 });
  await expect
    .poll(() => roomSelect.locator("option").count(), { timeout: 15_000 })
    .toBeGreaterThan(0);
  await expect(page.getByRole("button", { name: "＋ テーブル追加" })).toBeEnabled();

  const roomOptions = await roomSelect.locator("option").count();
  if (roomOptions > 1) {
    const secondRoomId = await roomSelect.locator("option").nth(1).getAttribute("value");
    if (secondRoomId) {
      await roomSelect.selectOption(secondRoomId);
      await expect(roomSelect).toHaveValue(secondRoomId);
    }
  }

  await page.getByRole("button", { name: "選択可能なレート" }).click();
  await expect(page.getByRole("button", { name: "＋ レート追加" })).toBeEnabled();
  await expect(
    page.getByText("レート表示名", { exact: true }).or(
      page.getByText(/レートがまだありません/),
    ),
  ).toBeVisible();

  await page.getByRole("button", { name: "＋ レート追加" }).click();
  const rateDialog = page.getByRole("dialog", { name: "レート追加" });
  await expect(rateDialog).toBeVisible();
  const currencySelect = rateDialog.getByRole("combobox", { name: "通貨コード" });
  await expect(currencySelect).toBeVisible();
  await expect(currencySelect.locator("option")).toHaveCount(6);
  await expect(currencySelect.locator("option")).toHaveText([
    "フィリピン（PHP）",
    "ベトナム（VND）",
    "中国（CNY）",
    "台湾（TWD）",
    "日本（JPY）",
    "韓国（KRW）",
  ]);
});
