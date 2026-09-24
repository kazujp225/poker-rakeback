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

  await expect(roomSelect.locator('option[value="room-metro"]')).toHaveCount(1);
  await roomSelect.selectOption("room-metro");
  await expect(roomSelect).toHaveValue("room-metro");

  await page.getByRole("button", { name: "＋ テーブル追加" }).click();
  const tableDialog = page.getByRole("dialog", { name: "テーブル追加" });
  await expect(tableDialog).toBeVisible();
  await expect(tableDialog.locator('input[placeholder="例: Table 4"]')).toBeVisible();
  await expect(tableDialog.locator('input[type="number"]')).toHaveValue("9");

  const rateInput = tableDialog.locator('input[placeholder="例: 1/2 NL"]');
  const amountInput = tableDialog.getByLabel("新しいレートの金額（最小通貨単位）");
  const confirmRate = tableDialog.getByRole("button", { name: "レートを確定", exact: true });

  // 登録済みのレート（seed の 1/2 NL）は金額の欄を出さず、そのまま確定できる。
  await rateInput.fill("1/2 NL");
  await expect(amountInput).toHaveCount(0);
  await confirmRate.click();
  await expect(rateInput).toHaveValue("");
  await expect(tableDialog.locator("span", { hasText: "1/2 NL" })).toBeVisible();

  // 未登録のレートは金額の欄が必ず出て、金額が無いと確定しない（金額0のレートを作らない）。
  const newLabel = `QA ${Date.now().toString(36)}`;
  await rateInput.fill(newLabel);
  await expect(amountInput).toBeVisible();
  await confirmRate.click();
  await expect(rateInput).toHaveValue(newLabel);
  await expect(tableDialog.locator("span", { hasText: newLabel })).toHaveCount(0);
  await amountInput.fill("200");
  await confirmRate.click();
  await expect(rateInput).toHaveValue("");
  await expect(tableDialog.locator("span", { hasText: `${newLabel}（新規 200 PHP）` })).toBeVisible();
});
