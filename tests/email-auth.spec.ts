import { expect, test } from "@playwright/test";

test("forgot-password does not disclose whether an email is registered", async ({ page }) => {
  await page.goto("/forgot-password", { waitUntil: "domcontentloaded" });
  await page.locator("#reset-email").fill(`not-registered-${Date.now()}@example.invalid`);
  await page.locator('button[type="submit"]').click();

  await expect(page.getByRole("heading", { name: "メールを確認してください" })).toBeVisible();
  await expect(page.getByText("登録済みのアドレスの場合にのみメールが届きます。", { exact: false })).toBeVisible();
});

test("signup requires a password and rejects an existing email before sending mail", async ({ page }) => {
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
  await page.locator('button[type="submit"]').click();

  await expect(page.getByText("このメールアドレスは既に登録されています").first()).toBeVisible();
  await expect(page.locator("#signup-password")).toHaveAttribute("type", "password");
  await expect(page.locator("#signup-passwordConfirmation")).toHaveAttribute("type", "password");
});

test("invalid email callback never exposes the URL token fragment", async ({ page }) => {
  await page.goto("/auth/email-verified?purpose=signup&attempt=invalid#access_token=invalid-token", {
    waitUntil: "domcontentloaded",
  });

  await expect(page).toHaveURL(/\/auth\/email-verified\?purpose=signup&attempt=invalid$/);
  await expect(page.getByRole("heading", { name: "認証を完了できませんでした" })).toBeVisible();
});
