import { expect, test, type Locator, type Page } from "@playwright/test";

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill("password123");
  await page.getByRole("button", { name: /^ログイン$/ }).click();
}

async function expectImageLoaded(image: Locator) {
  await expect(image).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(
      () => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0),
      { timeout: 30_000 },
    )
    .toBe(true);
}

test("店舗の来店予定一覧では高速な書類リンクを表示する", async ({ page }) => {
  test.setTimeout(60_000);
  await login(page, "staff@rwm.ph");
  await page.waitForURL(/\/shop\/dashboard/, { timeout: 15_000 });
  await page.goto("/shop/promo-approvals");

  const passportLink = page.getByRole("link", { name: "パスポート ↗" }).first();
  await expect(passportLink).toBeVisible({ timeout: 30_000 });
  const href = await passportLink.getAttribute("href");
  expect(href).toMatch(/^https:\/\//);

  const response = await page.request.get(href!);
  expect(response.ok()).toBe(true);
  expect(response.headers()["content-type"]).toMatch(/^image\//);
});

test("管理者のプロモ承認一覧で書類画像を一覧表示し拡大できる", async ({ page }) => {
  test.setTimeout(60_000);
  await login(page, "admin@example.com");
  await page.waitForURL(/\/admin\/dashboard/, { timeout: 15_000 });
  await page.goto("/admin/promo-applications");
  await page.getByRole("button", { name: "全件", exact: true }).click();

  const passportButton = page.getByRole("button", { name: /のパスポートを拡大表示/ }).first();
  await expect(passportButton).toBeVisible({ timeout: 30_000 });
  await passportButton.scrollIntoViewIfNeeded();
  await expectImageLoaded(passportButton.locator("img"));
  await passportButton.click();

  const preview = page.getByRole("dialog", { name: /・パスポート$/ });
  await expect(preview).toBeVisible();
  await expectImageLoaded(preview.locator("img"));
});
