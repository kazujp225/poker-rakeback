import { expect, test } from "@playwright/test";

test("200% zoom equivalent keeps every player tab reachable with a 44px target", async ({ page }) => {
  await page.setViewportSize({ width: 206, height: 458 });
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.locator("#login-email").fill("hanako@example.com");
  await page.locator("#login-password").fill("password123");
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(/\/player\/home/, { waitUntil: "commit", timeout: 45_000 });

  const nav = page.locator("body nav");
  await expect(nav).toBeVisible();
  const tabs = nav.getByRole("link");
  await expect(tabs).toHaveCount(6);

  for (let index = 0; index < 6; index += 1) {
    const tab = tabs.nth(index);
    await tab.scrollIntoViewIfNeeded();
    const box = await tab.boundingBox();
    expect(box, `tab ${index + 1} should have a box`).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }

  await tabs.last().click();
  await expect(page).toHaveURL(/\/player\/profile/);
});
