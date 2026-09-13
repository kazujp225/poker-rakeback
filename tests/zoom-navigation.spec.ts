import { expect, test } from "@playwright/test";
import { disableDevelopmentReloads } from "./e2e-helpers";

test("200% zoom equivalent keeps every player tab reachable with a 44px target", { tag: "@smoke" }, async ({ page }) => {
  test.setTimeout(120_000);
  await disableDevelopmentReloads(page);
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

  for (const locale of ["ja", "en", "zh", "hk", "ko"] as const) {
    await page.setViewportSize({ width: 375, height: 458 });
    await page.getByRole("banner").locator('button[aria-haspopup="menu"]').filter({
      has: page.locator("[data-no-translate]"),
    }).click();
    await page.locator(`[data-locale="${locale}"]`).click();
    await expect(page.locator("html")).toHaveAttribute("data-i18n-locale", locale);
    await expect(page.locator("html")).not.toHaveAttribute("data-i18n-pending");
    for (const width of [206, 287, 288, 320, 375]) {
      await page.setViewportSize({ width, height: 458 });
      const boxes = await tabs.evaluateAll((links) => links.map((link) => {
        const box = link.getBoundingClientRect();
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return {
          x: box.x, y: box.y, right: box.right, bottom: box.bottom,
          width: box.width, height: box.height,
          hit: hit !== null && link.contains(hit),
        };
      }));
      for (const [index, box] of boxes.entries()) {
        const description = `${locale} ${width}px tab ${index + 1}`;
        expect(box.width, description).toBeGreaterThanOrEqual(44);
        expect(box.height, description).toBeGreaterThanOrEqual(44);
        expect(box.x, description).toBeGreaterThanOrEqual(0);
        expect(box.right, description).toBeLessThanOrEqual(width);
        expect(box.y, description).toBeGreaterThanOrEqual(0);
        expect(box.bottom, description).toBeLessThanOrEqual(458);
        expect(box.hit, `${description} center should reach its link`).toBe(true);
        for (const other of boxes.slice(index + 1)) {
          const overlaps = Math.min(box.right, other.right) > Math.max(box.x, other.x)
            && Math.min(box.bottom, other.bottom) > Math.max(box.y, other.y);
          expect(overlaps, `${description} should not overlap another tab`).toBe(false);
        }
      }
      expect(new Set(boxes.map((box) => Math.round(box.y))).size, `${locale} ${width}px rows`).toBe(width < 288 ? 2 : 1);
      if (width < 288) {
        // The last content remains above both tab rows, including session-status height.
        await expect.poll(async () => page.evaluate(() => {
          window.scrollTo(0, document.documentElement.scrollHeight);
          const main = document.querySelector("main")!;
          const bar = document.querySelector("[data-app-bottom-bar]")!;
          const lastContent = main.lastElementChild!;
          return lastContent.getBoundingClientRect().bottom <= bar.getBoundingClientRect().top;
        }), { message: `${locale} ${width}px bottom bar should not cover the end of the content` }).toBe(true);
      }
    }
  }
  await page.setViewportSize({ width: 206, height: 458 });

  const profileHref = await tabs.last().getAttribute("href");
  expect(profileHref).toBe("/player/profile");
  await tabs.last().focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/player\/profile/);
});
