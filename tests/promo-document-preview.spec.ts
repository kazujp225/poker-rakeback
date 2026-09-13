import { expect, test, type Locator, type Page } from "@playwright/test";

import { E2E_IDS, e2eEmail, loginAsQaUser, queryE2eDatabase } from "./e2e-helpers";

type ApplicationState = { id: string; adminStatus: string };

const ONE_PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

async function mockApprovedQaDocument(page: Page, applicationId: string) {
  const requestedUrls: string[] = [];
  await page.route("**/api/promo/document?**", async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get("applicationId") !== applicationId) {
      await route.continue();
      return;
    }
    requestedUrls.push(url.pathname + url.search);
    await route.fulfill({ status: 200, contentType: "image/png", body: ONE_PIXEL_PNG });
  });
  return requestedUrls;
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
  const approvedApplicationId = E2E_IDS.promoApplication[0];

  const unauthenticated = await page.request.get(
    `/api/promo/document?applicationId=${approvedApplicationId}&type=passport`,
    { maxRedirects: 0 },
  );
  expect(unauthenticated.status()).toBe(401);

  await loginAsQaUser(page, e2eEmail(E2E_IDS.shopStaff[0]));
  await page.waitForURL(/\/shop\/dashboard/, { timeout: 15_000 });

  const pendingApplications = await queryE2eDatabase<ApplicationState>(
    `SELECT id, "adminStatus"
       FROM promo_applications
      WHERE id = ANY($1::text[])
        AND "adminStatus" = 'pending'
      ORDER BY id`,
    [E2E_IDS.promoApplication.slice(1)],
  );
  expect(pendingApplications.length).toBeGreaterThan(0);
  expect(pendingApplications.every((application) => application.adminStatus === "pending")).toBe(true);
  const pendingApplicationId = pendingApplications[0].id;

  const forbidden = await page.request.get(
    `/api/promo/document?applicationId=${pendingApplicationId}&type=passport`,
    { maxRedirects: 0 },
  );
  expect(forbidden.status()).toBe(403);

  const requestedUrls = await mockApprovedQaDocument(page, approvedApplicationId);
  await page.goto("/shop/promo-approvals");

  const approvedRow = page.getByRole("table").getByRole("row", { name: /QAテスト花子/ });
  const passportLink = approvedRow.getByRole("link", { name: "パスポート ↗" });
  await expect(passportLink).toBeVisible({ timeout: 30_000 });
  const href = await passportLink.getAttribute("href");
  expect(href).toBe(`/api/promo/document?applicationId=${approvedApplicationId}&type=passport`);

  const response = await page.evaluate(async (documentUrl) => {
    const result = await fetch(documentUrl, { cache: "no-store" });
    return {
      ok: result.ok,
      contentType: result.headers.get("content-type"),
      byteLength: (await result.arrayBuffer()).byteLength,
    };
  }, href!);
  expect(response).toEqual({ ok: true, contentType: "image/png", byteLength: ONE_PIXEL_PNG.length });
  expect(requestedUrls).toContain(href);
});

test("管理者のプロモ承認一覧で書類画像を一覧表示し拡大できる", async ({ page }) => {
  test.setTimeout(60_000);
  const approvedApplicationId = E2E_IDS.promoApplication[0];
  const requestedUrls = await mockApprovedQaDocument(page, approvedApplicationId);
  await loginAsQaUser(page, e2eEmail(E2E_IDS.admin[0]));
  await page.waitForURL(/\/admin\/dashboard/, { timeout: 15_000 });
  await page.goto("/admin/promo-applications");
  await page.getByRole("button", { name: "全件", exact: true }).click();

  const approvedRow = page.getByRole("row").filter({ hasText: "QAテスト花子" }).filter({ hasText: "承認済" }).first();
  const passportButton = approvedRow.getByRole("button", { name: "QAテスト花子のパスポートを拡大表示" });
  await expect(passportButton).toBeVisible({ timeout: 30_000 });
  await passportButton.scrollIntoViewIfNeeded();
  await expectImageLoaded(passportButton.locator("img"));
  await passportButton.click();

  const preview = page.getByRole("dialog", { name: "パスポート", exact: true });
  await expect(preview).toBeVisible();
  await expectImageLoaded(preview.locator("img"));
  await expect(preview.locator("img")).toHaveAttribute(
    "src",
    `/api/promo/document?applicationId=${approvedApplicationId}&type=passport`,
  );
  expect(requestedUrls).toContain(
    `/api/promo/document?applicationId=${approvedApplicationId}&type=passport`,
  );
});
