import { expect, test, type Page } from "@playwright/test";
import { E2E_BASE_URL } from "../scripts/e2e-test-environment";

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill("password123");
  await page.getByRole("button", { name: /^ログイン$/ }).click();
}

test("管理者がプロモの対象店舗を全店舗または複数店舗から選べる", async ({ page }) => {
  await login(page, "admin@example.com");
  await page.waitForURL(/\/admin\/dashboard/, { waitUntil: "commit", timeout: 15_000 });
  await page.goto("/admin/content");

  await expect(page.getByRole("heading", { name: "コンテンツ管理" })).toBeVisible();
  await page.getByRole("button", { name: "+ 新規作成" }).click();
  await expect(page.getByText(/対象店舗（開催会場）/)).toBeVisible();
  await expect(page.getByLabel("全店舗", { exact: true })).toBeChecked();
  await expect(page.getByText("この会員限定特典のポイント付与")).toBeVisible();
  await expect(
    page.getByText(/この特典に申し込み、承認されたプレイヤーの稼働だけに適用/),
  ).toBeVisible();
  await expect(page.getByText("付与内容：0時間達成後、60分ごとに10pt")).toBeVisible();

  const modal = page.getByRole("dialog", { name: "コンテンツを新規作成" });
  await modal.getByRole("combobox", { name: /^付与方式/ }).selectOption("achievement");
  await expect(page.getByText("付与内容：累計10時間で500pt")).toBeVisible();

  await page.getByLabel("特定の店舗", { exact: true }).check();
  const roomCheckboxes = page.locator('input[type="checkbox"]');
  await expect.poll(() => roomCheckboxes.count(), { timeout: 15_000 }).toBeGreaterThan(1);
  await roomCheckboxes.nth(0).check();
  await roomCheckboxes.nth(1).check();
  await expect(page.getByText("会場：2店舗を選択中", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "キャンセル" }).click();
});

test.describe(() => {
  // Next.js の dev middleware は loopback のリダイレクト先を localhost に正規化する。
  // この旧URLのケースはログインから同じホストで実際のリダイレクトを確認する。
  const loopbackAlias = new URL(E2E_BASE_URL);
  loopbackAlias.hostname = "localhost";
  test.use({ baseURL: loopbackAlias.origin });

  test("店舗別の旧設定はプロモーション別ポイント設定へ統合される", async ({ page }) => {
    await login(page, "admin@example.com");
    await page.waitForURL(/\/admin\/dashboard/, { waitUntil: "commit", timeout: 15_000 });
    await expect(page).toHaveURL(new URL("/admin/dashboard", loopbackAlias).href);
    await page.goto("/admin/more");

    await expect(page.getByRole("link", { name: /会員限定特典別ポイント設定/ })).toBeVisible();
    await expect(page.getByText("店舗別ポイント設定", { exact: true })).toHaveCount(0);

    await page.goto("/admin/room-point-settings");
    await expect(page).toHaveURL(/\/admin\/content/);
    await expect(page).toHaveURL(new URL("/admin/content", loopbackAlias).href);
  });
});

test("管理者は承認前の申込でも開催会場を確認できる", async ({ page }) => {
  await login(page, "admin@example.com");
  await page.waitForURL(/\/admin\/dashboard/, { waitUntil: "commit", timeout: 15_000 });
  await page.goto("/admin/promo-applications");

  const venue = await page.evaluate(async () => {
    const response = await fetch("/api/promo/list", { cache: "no-store" });
    const data = (await response.json()) as {
      records?: Array<{ promotionId?: string | null; promotionVenue?: string }>;
    };
    return data.records?.find((record) => record.promotionId)?.promotionVenue ?? null;
  });

  expect(venue).not.toBeNull();
  await expect(page.getByText(venue!, { exact: true }).first()).toBeVisible();
});

test("プレイヤーのプロモ一覧と詳細に会場が表示される", async ({ page }) => {
  await login(page, "taro@example.com");
  await page.waitForURL(/\/player\/home/, { timeout: 15_000 });
  const promotion = await page.evaluate(async () => {
    const response = await fetch("/api/content/published", { cache: "no-store" });
    const items = (await response.json()) as Array<{ id: string; kind: string; rooms?: string; targetAllRooms?: boolean; targetRooms?: Array<{ name: string }> }>;
    return items.find((item) => item.kind === "promo") ?? null;
  });
  expect(promotion).not.toBeNull();
  const venue = promotion!.targetAllRooms ? "全店舗" : promotion!.rooms || promotion!.targetRooms?.map((room) => room.name).join("、") || "全店舗";
  const card = page.getByRole("link", { name: /^募集中/ }).and(page.locator(`a[href="/promotions/${promotion!.id}"]`));
  await expect(card).toContainText(venue);
  await card.click();
  await expect(page).toHaveURL(new RegExp(`/promotions/${promotion!.id}$`));
  await expect(page.getByText(/^会場：/).first()).toBeVisible({ timeout: 15_000 });
});

test("店舗は管理者承認済みの対象プロモ情報を閲覧のみで確認できる", async ({ page }) => {
  await login(page, "staff@metrocard.ph");
  await page.waitForURL(/\/shop\/dashboard/, { waitUntil: "commit", timeout: 15_000 });
  await page.goto("/shop/promo-approvals");

  await expect(page.getByRole("heading", { name: "特典来店予定一覧" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^(承認|却下)$/ })).toHaveCount(0);

  const detailButtons = page.getByRole("button", { name: "詳細を見る" });
  if ((await detailButtons.count()) > 0) {
    await detailButtons.first().click();
    await expect(page.getByText("プレイヤー情報", { exact: true })).toBeVisible();
    await expect(page.getByText("提出書類", { exact: true })).toBeVisible();
    await expect(page.getByText(/この画面は閲覧専用です/)).toBeVisible();
    await expect(page.getByText("パスポート写真", { exact: true })).toBeVisible();
    await expect(page.getByText("航空券", { exact: true })).toBeVisible();
  }
});

test("Resort World の初期パスワード利用時は変更画面を表示する", async ({ page }) => {
  await login(page, "staff@rwm.ph");
  await page.waitForURL(/\/shop\/dashboard/, { timeout: 15_000 });

  await expect(page.getByRole("heading", { name: "初回パスワード変更" })).toBeVisible();
  await expect(page.getByText(/初期パスワードから新しいパスワードへ変更するまで/)).toBeVisible();
  await expect(page.getByRole("button", { name: "パスワードを変更する" })).toBeVisible();
});
