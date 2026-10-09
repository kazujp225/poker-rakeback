import { expect, test } from "@playwright/test";

test("forgot-password does not disclose whether an email is registered", async ({ page }) => {
  await page.goto("/forgot-password", { waitUntil: "domcontentloaded" });
  await page.locator("#reset-email").fill(`not-registered-${Date.now()}@example.invalid`);
  await page.locator('button[type="submit"]').click();

  await expect(page.getByRole("heading", { name: "メールを確認してください" })).toBeVisible();
  await expect(page.getByText("登録済みのアドレスの場合にのみメールが届きます。", { exact: false })).toBeVisible();
});

test("signup requires a password and rejects an existing account", async ({ page }) => {
  test.setTimeout(90_000);
  const sessionReady = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/auth/session" &&
      response.status() === 200,
    { timeout: 60_000 },
  );
  await page.goto("/signup", { waitUntil: "domcontentloaded" });
  await sessionReady;
  await page.locator("#signup-screenName").fill("duplicate-check");
  await page.locator("#signup-email").fill("hanako@example.com");
  await page.locator("#signup-password").fill("password123");
  await page.locator("#signup-passwordConfirmation").fill("password123");
  for (let index = 1; index <= 6; index += 1) await page.getByLabel(`重要事項${index}`).check();
  await expect(page.locator("#signup-password")).toHaveAttribute("type", "password");
  await expect(page.locator("#signup-passwordConfirmation")).toHaveAttribute("type", "password");
  await page.locator('button[type="submit"]').click();

  await expect(page.getByText("このメールアドレスは既に登録されています").first()).toBeVisible();
  await expect(page).toHaveURL(/\/signup$/);
});

test("signup creates the account immediately and continues to onboarding", async ({ page }) => {
  test.setTimeout(90_000);
  const sessionReady = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/auth/session" &&
      response.status() === 200,
    { timeout: 60_000 },
  );
  await page.goto("/signup", { waitUntil: "domcontentloaded" });
  await sessionReady;
  await page.locator("#signup-screenName").fill("instant_signup");
  await page.locator("#signup-email").fill(`instant-${Date.now()}@example.invalid`);
  await page.locator("#signup-password").fill("password123");
  await page.locator("#signup-passwordConfirmation").fill("password123");
  for (let index = 1; index <= 6; index += 1) await page.getByLabel(`重要事項${index}`).check();
  await page.locator('button[type="submit"]').click();

  await expect(page).toHaveURL(/\/onboarding/, { timeout: 60_000 });
});

test("invalid email callback never exposes the URL token fragment", async ({ page }) => {
  await page.goto("/auth/email-verified?purpose=signup&attempt=invalid#access_token=invalid-token", {
    waitUntil: "domcontentloaded",
  });

  await expect(page).toHaveURL(/\/auth\/email-verified\?purpose=signup&attempt=invalid$/);
  await expect(page.getByRole("heading", { name: "認証を完了できませんでした" })).toBeVisible();
});

for (const [route, field] of [
  ["/login", "#login-email"],
  ["/signup", "#signup-email"],
  ["/forgot-password", "#reset-email"],
] as const) {
  test(`${route} waits for hydration before accepting input`, async ({ page }) => {
    let releaseScripts!: () => void;
    const scriptsReady = new Promise<void>((resolve) => { releaseScripts = resolve; });
    await page.route("**/_next/static/**/*.js*", async (request) => {
      await scriptsReady;
      await request.continue();
    });
    try {
      await page.goto(route, { waitUntil: "commit" });
      await expect(page.locator(field)).toBeVisible();
      await expect(page.locator(field)).toBeDisabled();
      await expect(page.locator('button[type="submit"]')).toBeDisabled();
    } finally {
      releaseScripts();
    }
    await expect(page.locator(field)).toBeEnabled();
    await page.locator(field).fill("hydration-check@example.invalid");
    await page.locator(field).blur();
    await expect(page.locator(field)).toHaveValue("hydration-check@example.invalid");
  });
}
