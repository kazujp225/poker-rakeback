import { expect, test } from "@playwright/test";

test("ライトメインの15案を8画面で比較できる", async ({ page }) => {
  await page.goto("/design-selector");

  await expect(
    page.getByRole("heading", { name: "Poker Banana UIデザイン比較" }),
  ).toBeVisible();
  await expect(page.getByText("ライトテーマ中心・15案")).toBeVisible();
  await expect(page.getByRole("button", { name: /Banana Pure White/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Metro Transit Light/ })).toBeVisible();
  await expect(page.getByText("LINE風")).toHaveCount(0);
  await expect(page.getByText("X \(Twitter\) 風")).toHaveCount(0);

  await page.getByRole("button", { name: /Light Coral Pop/ }).click();
  await expect(page.getByRole("heading", { name: "Light Coral Pop", level: 2 })).toBeVisible();
  await expect(page.getByText("ソーシャルフィード・プロモ発見")).toBeVisible();

  await page.getByRole("button", { name: "管理ダッシュボード" }).click();
  await expect(page.getByText("ADMIN CONTROL")).toBeVisible();

  await page.getByRole("button", { name: "8画面を一覧" }).click();
  await expect(page.getByRole("button", { name: "1画面で比較" })).toBeVisible();
  await expect(page.getByText("プレイヤーホーム", { exact: true }).last()).toBeVisible();
  await expect(page.getByText("管理メニュー", { exact: true }).last()).toBeVisible();
});
