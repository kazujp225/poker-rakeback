import { expect, test } from "@playwright/test";

import { E2E_IDS, e2eEmail, loginAsQaUser } from "./e2e-helpers";

test("管理者のプレイヤー詳細にプロモ別・月別・日別の稼働時間を表示する", async ({ page }) => {
  test.setTimeout(60_000);
  const playerId = E2E_IDS.player[1];
  await loginAsQaUser(page, e2eEmail(E2E_IDS.admin[0]));
  await page.waitForURL(/\/admin\/dashboard/, { timeout: 15_000 });
  await page.goto(`/admin/players/${playerId}`);

  const summary = page.getByRole("region", { name: "稼働時間サマリー" });
  await expect(summary).toBeVisible({ timeout: 30_000 });
  await expect(summary.getByText("全期間の累計", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(summary.getByRole("combobox", { name: "プロモーション期間別の集計" })).toBeVisible();
  await summary.getByRole("button", { name: "日別・店舗別" }).first().click();
  await expect(summary.getByRole("columnheader", { name: "稼働時間", exact: true })).toBeVisible();
});

test("プレイヤー本人のマイページに稼働時間サマリーを表示する", async ({ page }) => {
  test.setTimeout(60_000);
  const playerId = E2E_IDS.player[1];
  await loginAsQaUser(page, e2eEmail(playerId));
  await page.waitForURL(/\/player\/home/, { timeout: 15_000 });
  await page.goto("/player/profile");

  const summary = page.getByRole("region", { name: "稼働時間サマリー" });
  await expect(summary).toBeVisible({ timeout: 30_000 });
  await expect(summary.getByText("プロモ期間の累計", { exact: true })).toBeVisible({ timeout: 30_000 });
});

test("店舗プレイヤー詳細は自店舗の稼働だけを返して表示する", async ({ page }) => {
  test.setTimeout(60_000);
  const playerId = E2E_IDS.player[2];
  await loginAsQaUser(page, e2eEmail(E2E_IDS.shopStaff[0]));
  await page.waitForURL(/\/shop\/dashboard/, { timeout: 15_000 });
  await page.goto("/shop/players");
  await page.getByPlaceholder("スクリーンネーム / 実名 / メールアドレスで検索").fill("QAテスト次郎");

  const playerRow = page.getByRole("row").filter({ hasText: "QAテスト次郎" }).first();
  await expect(playerRow).toBeVisible({ timeout: 30_000 });
  await playerRow.getByRole("button", { name: "詳細を見る" }).click();

  const detail = page.getByRole("dialog", { name: /QAテスト次郎・プレイヤー詳細/ });
  await expect(detail).toBeVisible();
  const summary = detail.getByRole("region", { name: "稼働時間サマリー" });
  await expect(summary.getByText(/店舗スタッフには自店舗/)).toBeVisible({ timeout: 30_000 });

  const scopedData = await page.evaluate(async (targetPlayerId) => {
    const response = await fetch(`/api/players/play-time-summary?playerId=${encodeURIComponent(targetPlayerId)}`, { cache: "no-store" });
    return response.json();
  }, playerId);
  expect(scopedData.scope).toBe("own_room");
  expect(scopedData.scopeRoomName).toBe("QA E2E Room");
  expect(JSON.stringify(scopedData)).not.toContain("room-solaire");
  expect(JSON.stringify(scopedData)).not.toContain("Solaire Poker Room");
});
