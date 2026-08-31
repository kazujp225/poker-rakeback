import { expect, test, type Page } from "@playwright/test";

test.setTimeout(300_000);

const CANONICAL_ORIGIN = "http://127.0.0.1:3000";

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

async function isRootReady(page: Page) {
  try {
    const response = await page.request.get(`${CANONICAL_ORIGIN}/`, {
      maxRedirects: 0,
      timeout: 10_000,
    });
    return response.ok();
  } catch {
    return false;
  }
}

async function loginPlayerWithSingleRecovery(page: Page) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await page.goto(`${CANONICAL_ORIGIN}/login`, {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      });
      if (new URL(page.url()).pathname === "/player/home") return;

      await page.locator("#login-email").fill("hanako@example.com");
      await page.locator("#login-password").fill("password123");
      await page.locator('form button[type="submit"]').click();
      await page.waitForURL(/\/player\/home/, { waitUntil: "commit", timeout: 45_000 });
      return;
    } catch (error) {
      if (attempt === 1) throw error;

      const [bodyText, loginFormVisible, rootReady] = await Promise.all([
        page.locator("body").innerText({ timeout: 5_000 }).catch(() => ""),
        page.locator("#login-email").isVisible().catch(() => false),
        isRootReady(page),
      ]);
      const isBlank = page.url() === "about:blank" || bodyText.trim().length === 0;
      if (!isBlank && loginFormVisible && rootReady) throw error;

      await expect
        .poll(() => isRootReady(page), {
          message: "ログイン再送前にcanonical rootが復旧する",
          timeout: 45_000,
        })
        .toBe(true);
    }
  }
}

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
    await loginPlayerWithSingleRecovery(page);

    const issues = await collectRouteIssues(page, PLAYER_ROUTES);
    if (issues.length > 0) console.log("PLAYER_LANGUAGE_ISSUES", locale, JSON.stringify(issues));
    expect(issues.length).toBe(0);
  });
}
