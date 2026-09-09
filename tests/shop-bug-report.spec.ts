import { expect, test, type Page } from "@playwright/test";

test.setTimeout(90_000);

async function login(page: Page, email: string, landingPath: string) {
  await page.goto(`/login?callbackUrl=${encodeURIComponent(landingPath)}`);
  await page.getByLabel(/メールアドレス|email/i).fill(email);
  await page.getByLabel(/パスワード|password/i).fill("password123");
  await page.getByRole("button", { name: /^(ログイン|log in)$/i }).click();
  await page.waitForURL((url) => url.pathname === landingPath, { timeout: 60_000 });
}

test("店舗の稼働履歴詳細をDBデータから表示し、日付の前後関係を保つ", async ({ page }) => {
  await login(page, "staff@metrocard.ph", "/shop/dashboard");
  await page.route("**/api/sessions/shop-list", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        sessions: [{
          id: "session-regression-test",
          playerName: "test_player",
          playerRealName: "TEST PLAYER",
          status: "completed",
          startedAt: "2026-08-17T01:00:00.000Z",
          endedAt: "2026-08-17T03:00:00.000Z",
          totalPlayMinutes: 100,
          totalBreakMinutes: 20,
          currentRateLabel: "2/5 NL",
          endRequestAt: null,
        }],
      }),
    });
  });
  await page.route("**/api/sessions/shop-detail?id=session-regression-test", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        session: {
          id: "session-regression-test",
          playerId: "player-regression-test",
          player: {
            id: "player-regression-test",
            screenName: "test_player",
            realNameAlpha: "TEST PLAYER",
            email: "test@example.com",
            phone: null,
            dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
            registrationStage: "tier3",
            status: "active",
          },
          roomName: "Test Room",
          status: "completed",
          startedAt: "2026-08-17T01:00:00.000Z",
          endedAt: "2026-08-17T03:00:00.000Z",
          totalPlayMinutes: 100,
          totalBreakMinutes: 20,
          currentTableName: "Table 1",
          currentRateLabel: "2/5 NL",
          currentRateAmountMinor: 500,
          currentCurrencyCode: "PHP",
          currentSeatNo: 3,
          endedByActorType: "player",
          updatedAt: "2026-08-17T03:00:00.000Z",
        },
        events: [{
          id: "event-regression-test",
          eventType: "start",
          occurredAt: "2026-08-17T01:00:00.000Z",
          tableName: "Table 1",
          rateLabel: "2/5 NL",
          rateAmountMinor: 500,
          currencyCode: "PHP",
          seatNo: 3,
          performedByActorType: "player",
          editedAt: null,
          note: null,
        }],
      }),
    });
  });
  await page.goto("/shop/sessions", { waitUntil: "domcontentloaded", timeout: 60_000 });

  const dateFrom = page.getByLabel("開始日（以降）");
  const dateTo = page.getByLabel("開始日（以前）");
  await dateFrom.fill("2026-08-20");
  await dateTo.fill("2026-08-10");
  await expect(dateFrom).toHaveValue("2026-08-10");
  await expect(dateTo).toHaveValue("2026-08-10");
  await expect(dateFrom).toHaveAttribute("max", "2026-08-10");
  await expect(dateTo).toHaveAttribute("min", "2026-08-10");

  await page.getByRole("button", { name: "条件クリア" }).click();
  const detailLink = page.getByRole("link", { name: "詳細" }).first();
  await expect(detailLink).toBeVisible({ timeout: 20_000 });
  await detailLink.click();

  await expect(page.getByRole("heading", { name: "セッション詳細" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "プレイヤー情報" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "タイムライン" })).toBeVisible();
  await expect(page.getByText("セッション詳細を表示できません")).toHaveCount(0);
});

test("店舗のQR会計にカメラ再起動手段があり、不要なパスワード変更を表示しない", async ({ page }) => {
  await login(page, "staff@metrocard.ph", "/shop/dashboard");

  await page.goto("/shop/checkout");
  await expect(page.getByLabel("QRコード読み取り用カメラ")).toBeVisible();
  await expect(page.getByRole("button", { name: /カメラを(再)?起動/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "QR画像から読み取る" })).toBeVisible();
  await expect(page.locator("#payment-code")).toBeVisible();

  await page.goto("/shop/more");
  await expect(page.getByText("パスワード変更", { exact: true })).toHaveCount(0);
});

test("店舗画面にPC・スマホ共通の戻るボタンを表示する", async ({ page }) => {
  await login(page, "staff@metrocard.ph", "/shop/dashboard");
  const backButton = page.getByRole("button", { name: "前の画面に戻る" });

  await expect(backButton).toHaveCount(0);

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1280, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    const moreLink = page.getByRole("link", { name: "その他" });
    await expect(moreLink).toBeVisible();
    await expect(moreLink).toHaveAttribute("href", "/shop/more");
    await moreLink.focus();
    await moreLink.press("Enter");
    await expect(page).toHaveURL(/\/shop\/more$/);
    await expect(backButton).toBeVisible();
    await expect(backButton).toContainText("戻る");

    const buttonBox = await backButton.boundingBox();
    expect(buttonBox?.height).toBeGreaterThanOrEqual(44);

    await backButton.click();
    await expect(page).toHaveURL(/\/shop\/dashboard$/);
    await expect(backButton).toHaveCount(0);
  }
});

test("プレイヤー下部メニューで同じラベルを二重表示しない", async ({ page }) => {
  await login(page, "taro@example.com", "/player/home");

  const homeLink = page.locator('nav:visible a[href="/player/home"]');
  await expect(homeLink).toBeVisible();
  await expect(homeLink).toHaveText("ホーム");
  await expect(homeLink.locator("span")).toHaveCount(1);
});
