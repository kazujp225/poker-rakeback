import { expect, test, type Page } from "@playwright/test";

test.setTimeout(180_000);

const PUBLIC_ROUTES = [
  "/",
  "/login",
  "/signup",
  "/forgot-password",
  "/auth/email-verified",
  "/promotions/pr-promo-1",
  "/promotions/pr-ad-1/contact",
];

const PLAYER_ROUTES = [
  "/player/home",
  "/player/availability",
  "/player/session",
  "/player/session/start",
  "/player/session/active",
  "/player/points",
  "/player/pay",
  "/player/profile",
  "/player/profile/registration",
];

const TRANSLATED_LOCALES = ["en", "zh", "hk", "ko"] as const;

async function collectVisibleJapanese(page: Page) {
  let leftovers: string[] = [];
  for (let attempt = 0; attempt < 16; attempt += 1) {
    await page.waitForTimeout(250);
    leftovers = await page.locator("body").evaluate((body) => {
      const values = new Set<string>();
      const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
      let current = walker.nextNode();
      while (current) {
        const parent = current.parentElement;
        const text = current.textContent?.replace(/\s+/g, " ").trim() ?? "";
        if (
          parent &&
          text &&
          /[ぁ-んァ-ヶ]/.test(text) &&
          !parent.closest("script, style, pre, code, [data-no-translate]") &&
          parent.getClientRects().length > 0 &&
          getComputedStyle(parent).visibility !== "hidden"
        ) {
          values.add(text);
        }
        current = walker.nextNode();
      }
      return [...values].sort();
    });
    if (leftovers.length === 0) return leftovers;
  }
  return leftovers;
}

async function collectRouteIssues(page: Page, routes: string[]) {
  const issues: string[] = [];
  for (const route of routes) {
    await page.goto(route, { waitUntil: "domcontentloaded", timeout: 60_000 });
    const leftovers = await collectVisibleJapanese(page);
    if (leftovers.length > 0) issues.push(`${route}:\n${leftovers.join("\n")}`);
  }
  return issues;
}

for (const locale of TRANSLATED_LOCALES) {
  test(`公開画面を${locale}へ切り替えたとき日本語が残らない`, async ({ page }) => {
    await page.addInitScript((nextLocale) => localStorage.setItem("locale", nextLocale), locale);
    const issues = await collectRouteIssues(page, PUBLIC_ROUTES);
    if (issues.length > 0) console.log("PUBLIC_LANGUAGE_ISSUES", locale, JSON.stringify(issues));
    expect(issues.length).toBe(0);
  });

  test(`プレイヤー画面を${locale}へ切り替えたとき日本語が残らない`, async ({ page }) => {
    await page.addInitScript((nextLocale) => localStorage.setItem("locale", nextLocale), locale);
    await page.goto("/login", { waitUntil: "domcontentloaded" });
    await page.locator("#login-email").fill("hanako@example.com");
    await page.locator("#login-password").fill("password123");
    await page.locator('form button[type="submit"]').click();
    await page.waitForURL(/\/player\/home/, { waitUntil: "commit", timeout: 30_000 });

    const issues = await collectRouteIssues(page, PLAYER_ROUTES);
    if (issues.length > 0) console.log("PLAYER_LANGUAGE_ISSUES", locale, JSON.stringify(issues));
    expect(issues.length).toBe(0);
  });
}
