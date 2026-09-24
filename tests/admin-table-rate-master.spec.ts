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
  const confirmRate = tableDialog.getByRole("button", { name: "レートを確定", exact: true });

  // レート名だけを入れる形。金額の欄は出さない。
  await expect(tableDialog.locator('input[type="number"]')).toHaveCount(1);

  // 登録済みのレート（seed の 1/2 NL）はそのまま確定できる。
  await rateInput.fill("1/2 NL");
  await confirmRate.click();
  await expect(rateInput).toHaveValue("");
  await expect(tableDialog.locator("span", { hasText: "1/2 NL" })).toBeVisible();

  // 未登録のレートも 25/50 の形なら、そのまま書いて確定できる（金額は「/」の右側の数字で自動で作る）。
  const newLabel = `${Date.now() % 1000 + 1}/${(Date.now() % 1000 + 1) * 2}`;
  await rateInput.fill(newLabel);
  await confirmRate.click();
  await expect(rateInput).toHaveValue("");
  await expect(tableDialog.locator("span", { hasText: newLabel })).toBeVisible();

  // 数字が読めない名前は確定せず、書き方を知らせる（金額0のレートを作らない）。
  await rateInput.fill("High Stakes");
  await confirmRate.click();
  await expect(rateInput).toHaveValue("High Stakes");
  await expect(page.getByText("レート「High Stakes」は「25/50」のように数字で入力してください")).toBeVisible();
});
