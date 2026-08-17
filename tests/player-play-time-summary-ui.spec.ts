import { expect, test, type Page } from "@playwright/test";

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill("password123");
  await page.getByRole("button", { name: /^ログイン$/ }).click();
}

test("管理者のプレイヤー詳細にプロモ別・月別・日別の稼働時間を表示する", async ({ page }) => {
  test.setTimeout(60_000);
  await login(page, "admin@example.com");
  await page.waitForURL(/\/admin\/dashboard/, { timeout: 15_000 });
  await page.goto("/admin/players/p-taro");

  const summary = page.getByRole("region", { name: "稼働時間サマリー" });
  await expect(summary).toBeVisible({ timeout: 30_000 });
  await expect(summary.getByText("全期間の累計", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(summary.getByRole("combobox", { name: "プロモーション期間別の集計" })).toBeVisible();
  await summary.getByRole("button", { name: "日別・店舗別" }).first().click();
  await expect(summary.getByRole("columnheader", { name: "稼働時間", exact: true })).toBeVisible();
});

test("プレイヤー本人のマイページに稼働時間サマリーを表示する", async ({ page }) => {
  test.setTimeout(60_000);
  await login(page, "taro@example.com");
  await page.waitForURL(/\/player\/home/, { timeout: 15_000 });
  await page.goto("/player/profile");

  const summary = page.getByRole("region", { name: "稼働時間サマリー" });
  await expect(summary).toBeVisible({ timeout: 30_000 });
  await expect(summary.getByText("プロモ期間の累計", { exact: true })).toBeVisible({ timeout: 30_000 });
});

test("店舗プレイヤー詳細は自店舗の稼働だけを返して表示する", async ({ page }) => {
  test.setTimeout(60_000);
  await login(page, "staff@rwm.ph");
  await page.waitForURL(/\/shop\/dashboard/, { timeout: 15_000 });
  await page.goto("/shop/players");
  await page.getByPlaceholder("スクリーンネーム / 実名 / メールアドレスで検索").fill("taro_poker");

  const taroRow = page.getByRole("row").filter({ hasText: "taro_poker" }).first();
  await expect(taroRow).toBeVisible({ timeout: 30_000 });
  await taroRow.getByRole("button", { name: "詳細を見る" }).click();

  const detail = page.getByRole("dialog", { name: /taro_poker・プレイヤー詳細/ });
  await expect(detail).toBeVisible();
  const summary = detail.getByRole("region", { name: "稼働時間サマリー" });
  await expect(summary.getByText(/店舗スタッフには自店舗/)).toBeVisible({ timeout: 30_000 });

  const scopedData = await page.evaluate(async () => {
    const response = await fetch("/api/players/play-time-summary?playerId=p-taro", { cache: "no-store" });
    return response.json();
  });
  expect(scopedData.scope).toBe("own_room");
  expect(scopedData.scopeRoomName).toBe("Resorts World Manila");
  expect(JSON.stringify(scopedData)).not.toContain("room-solaire");
  expect(JSON.stringify(scopedData)).not.toContain("Solaire Poker Room");
});
