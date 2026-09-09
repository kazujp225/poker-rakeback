import { expect, test } from "@playwright/test";

test("200% zoom equivalent keeps every player tab reachable with a 44px target", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 206, height: 458 });
  const authSessionReady = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/auth/session" && response.status() === 200,
    { timeout: 60_000 },
  );
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await authSessionReady;
  await page.locator("#login-email").fill("hanako@example.com");
  await page.locator("#login-password").fill("password123");
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(/\/player\/home/, { waitUntil: "commit", timeout: 45_000 });

  const nav = page.locator("nav:visible");
  await expect(nav).toBeVisible();
  const tabs = nav.getByRole("link");
  await expect(tabs).toHaveCount(6);
  expect(await tabs.evaluateAll((links) => links.map((link) => link.getAttribute("href")))).toEqual([
    "/player/home",
    "/player/availability",
    "/player/session",
    "/player/points",
    "/player/pay",
    "/player/profile",
  ]);

  for (let index = 0; index < 6; index += 1) {
    const tab = tabs.nth(index);
    await tab.scrollIntoViewIfNeeded();
    const box = await tab.boundingBox();
    expect(box, `tab ${index + 1} should have a box`).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }

  const profileHref = await tabs.last().getAttribute("href");
  expect(profileHref).toBe("/player/profile");
  await tabs.last().focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/player\/profile/);
});
