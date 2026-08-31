import { expect, test } from "@playwright/test";

test("黒×黄色の10案を6画面で比較できる", async ({ page }) => {
  await page.goto("/design-selector");

  await expect(
    page.getByRole("heading", { name: "Poker Banana UIデザイン比較" }),
  ).toBeVisible();
  await expect(page.getByText("♠ 黒×黄色・10案")).toBeVisible();

  const designOptions = page.locator("aside").getByRole("button");
  await expect(designOptions).toHaveCount(10);
  await expect(page.getByRole("button", { name: /Hyper Gold/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Acid Lime/ })).toBeVisible();

  await page.getByRole("button", { name: /Acid Lime/ }).click();
  await expect(page.getByRole("heading", { name: "Acid Lime", level: 2 })).toBeVisible();
  await expect(page.getByText("最適用途：新規獲得・SNS・キャンペーン")).toBeVisible();

  for (const screenName of [
    "プレイヤーホーム",
    "ホーム",
    "ツール",
    "ログイン",
    "管理者画面",
    "店舗画面",
  ]) {
    await expect(page.getByRole("button", { name: screenName, exact: true })).toBeVisible();
  }

  await page.getByRole("button", { name: "管理者画面", exact: true }).click();
  await expect(page.getByText("OPERATIONS CONSOLE")).toBeVisible();
  await expect(page.getByRole("heading", { name: "ダッシュボード" })).toBeVisible();

  await page.getByRole("button", { name: "店舗画面", exact: true }).click();
  await expect(page.getByRole("heading", { name: "フロア管理" })).toBeVisible();
});
