import { expect, test, type Page } from "@playwright/test";
import { disableDevelopmentReloads } from "./e2e-helpers";

test.setTimeout(90_000);

async function login(page: Page, email: string) {
  await disableDevelopmentReloads(page);
  await page.goto("/login");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill("password123");
  await page.getByRole("button", { name: /^ログイン$/ }).click();
}

test("プレイヤーQRを店舗が読み取り、商品をポイントで即時決済できる", async ({
  browser,
}) => {
  const playerContext = await browser.newContext();
  const shopContext = await browser.newContext({
    permissions: [],
  });
  const adminContext = await browser.newContext();
  const playerPage = await playerContext.newPage();
  const shopPage = await shopContext.newPage();
  const adminPage = await adminContext.newPage();
  const voidReason = `E2E誤決済取消-${Date.now()}`;

  try {
    await login(playerPage, "taro@example.com");
    await playerPage.waitForURL(/\/player\/home/, {
      waitUntil: "commit",
      timeout: 15_000,
    });
    await playerPage.goto("/player/pay");

    await expect(
      playerPage.getByRole("heading", { name: "ポイントを使う" }),
    ).toBeVisible();
    const codeButton = playerPage.getByRole("button", {
      name: "受付コードをコピー",
    });
    await expect(codeButton).toHaveText(/\d{4}\s\d{4}/, { timeout: 15_000 });
    const shortCode = (await codeButton.innerText()).replace(/\s/g, "");

    await login(shopPage, "staff@solaire.ph");
    await shopPage.waitForURL(/\/shop\/dashboard/, {
      waitUntil: "commit",
      timeout: 15_000,
    });
    await shopPage.goto("/shop/checkout");

    await shopPage.locator("#payment-code").fill(shortCode);
    await shopPage.getByRole("button", { name: "確認", exact: true }).click();
    await expect(shopPage.getByText("taro_poker", { exact: true })).toBeVisible();

    await shopPage
      .getByRole("button", { name: "このプレイヤーで会計" })
      .click();
    await shopPage
      .getByRole("button", { name: /ディナービュッフェ 1名様/ })
      .click();
    await expect(shopPage.getByText("決済後残高")).toBeVisible();

    await shopPage
      .getByRole("button", { name: /ptで決済を確定/ })
      .click();
    await expect(
      shopPage.getByRole("heading", { name: "決済が完了しました" }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(shopPage.getByText("ディナービュッフェ 1名様")).toBeVisible();
    await expect
      .poll(
        async () => {
          const nextCode = (await codeButton.innerText()).replace(/\s/g, "");
          return /^\d{8}$/.test(nextCode) && nextCode !== shortCode;
        },
        { timeout: 15_000 },
      )
      .toBe(true);

    await shopPage.getByRole("button", { name: "次の会計を始める" }).click();
    await shopPage.locator("#payment-code").fill(shortCode);
    await shopPage.getByRole("button", { name: "確認", exact: true }).click();
    await expect(shopPage.getByText(/すでに使用されています/)).toBeVisible();

    await playerPage.reload();
    await expect(
      playerPage.getByRole("heading", { name: "最近の利用履歴" }),
    ).toBeVisible();
    await expect(
      playerPage.getByText("ディナービュッフェ 1名様").last(),
    ).toBeVisible({ timeout: 15_000 });

    await login(adminPage, "admin@example.com");
    await adminPage.waitForURL(/\/admin\/dashboard/, {
      waitUntil: "commit",
      timeout: 15_000,
    });
    await adminPage.goto("/admin/point-purchases");
    const purchaseRow = adminPage
      .getByRole("row")
      .filter({ hasText: "taro_poker" })
      .filter({ hasText: "ディナービュッフェ 1名様" })
      .first();
    await expect(purchaseRow).toBeVisible({ timeout: 15_000 });
    await purchaseRow.getByRole("button", { name: "取消・返却" }).click();
    await adminPage.locator("#void-reason").fill(voidReason);
    await adminPage
      .getByRole("button", { name: "ポイントを返却して取消" })
      .click();
    await expect(adminPage.getByText(/ptを返却し、決済を取り消しました/))
      .toBeVisible({ timeout: 15_000 });
    await expect(
      adminPage
        .getByRole("row")
        .filter({ hasText: voidReason })
        .getByText(/^(取消|キャンセル)$/),
    ).toBeVisible({ timeout: 15_000 });

    await playerPage.reload();
    const historySection = playerPage.locator("section").filter({
      has: playerPage.getByRole("heading", { name: "最近の利用履歴" }),
    });
    const voidedPurchase = historySection
      .locator("article")
      .filter({ hasText: "ディナービュッフェ 1名様" })
      .first();
    await expect(
      voidedPurchase.getByText(/^(取消|キャンセル)$/),
    ).toBeVisible({
      timeout: 15_000,
    });
  } finally {
    await playerContext.close();
    await shopContext.close();
    await adminContext.close();
  }
});

test("店舗がプレイヤーQRを確認してポイントを即時付与できる", async ({
  browser,
}) => {
  const playerContext = await browser.newContext();
  const shopContext = await browser.newContext({ permissions: [] });
  const playerPage = await playerContext.newPage();
  const shopPage = await shopContext.newPage();
  const grantReason = `E2E店舗付与-${Date.now()}`;

  try {
    await login(playerPage, "taro@example.com");
    await playerPage.waitForURL(/\/player\/home/, {
      waitUntil: "commit",
      timeout: 15_000,
    });
    await playerPage.goto("/player/pay");
    const codeButton = playerPage.getByRole("button", {
      name: "受付コードをコピー",
    });
    await expect(codeButton).toHaveText(/\d{4}\s\d{4}/, { timeout: 15_000 });
    const shortCode = (await codeButton.innerText()).replace(/\s/g, "");

    await login(shopPage, "staff@solaire.ph");
    await shopPage.waitForURL(/\/shop\/dashboard/, {
      waitUntil: "commit",
      timeout: 15_000,
    });
    await shopPage.goto("/shop/checkout");
    await shopPage.locator("#payment-code").fill(shortCode);
    await shopPage.getByRole("button", { name: "確認", exact: true }).click();
    await shopPage
      .getByRole("button", { name: "このプレイヤーへポイント付与" })
      .click();
    await shopPage.locator("#grant-points").fill("100");
    await shopPage.locator("#grant-reason").fill(grantReason);
    await shopPage.getByRole("button", { name: "残高へ付与" }).click();
    await expect(shopPage.getByText(/100ptを付与しました/)).toBeVisible({
      timeout: 15_000,
    });

    await shopPage.locator("#payment-code").fill(shortCode);
    await shopPage.getByRole("button", { name: "確認", exact: true }).click();
    await expect(shopPage.getByText(/すでに使用されています/)).toBeVisible();

    await playerPage.goto("/player/points");
    await expect(playerPage.getByText(grantReason)).toBeVisible({
      timeout: 15_000,
    });
  } finally {
    await playerContext.close();
    await shopContext.close();
  }
});
