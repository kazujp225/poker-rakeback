import { expect, test, type Page } from "@playwright/test";

import { E2E_BASE_URL, E2E_QA_PASSWORD } from "../scripts/e2e-test-environment";
import { E2E_IDS, e2eEmail } from "./e2e-helpers";

test.setTimeout(300_000);

const CANONICAL_ORIGIN = E2E_BASE_URL;

const PUBLIC_ROUTES = [
  "/",
  "/login",
  "/signup",
  "/forgot-password",
  "/auth/email-verified",
  "/promotions/pr-promo-1",
  "/promotions/pr-ad-1/contact",
  "/news",
  "/events",
  "/features",
  "/onboarding",
  "/onboarding/handle",
  // /benefits は隔離シードの特典名「【QA】確認用プロモーション」(DBコンテンツ) が
  // 日本語のまま残るため対象外。UI 文言は辞書に登録済み。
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

// 店舗画面。隔離シードのプレイヤー名（QAテスト太郎 など）が出る画面は
// ユーザーデータが日本語のままになるため対象外にしている
// （dashboard / sessions / point-approvals / billing / players / promo-approvals）。
const SHOP_ROUTES = ["/shop/checkout", "/shop/more"];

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

async function loginShopStaff(page: Page) {
  // ロケールを切り替えるとラベル文言が変わるため、id で入力欄を指定する。
  await page.context().clearCookies();
  await page.goto(`${CANONICAL_ORIGIN}/login`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.locator("#login-email").fill(e2eEmail(E2E_IDS.shopStaff[0]));
  await page.locator("#login-password").fill(E2E_QA_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(/\/shop\/dashboard/, { waitUntil: "commit", timeout: 45_000 });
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

async function collectRouteIssues(page: Page, routes: string[], locale: string) {
  const issues: string[] = [];
  for (const route of routes) {
    await page.goto(route, { waitUntil: "domcontentloaded", timeout: 60_000 });
    // A hidden first paint has no visible Japanese; inspect only after translation is ready.
    await expect(page.locator("html")).toHaveAttribute("data-i18n-locale", locale);
    await expect(page.locator("html")).not.toHaveAttribute("data-i18n-pending");
    await expect(page.locator("body")).toBeVisible();
    const leftovers = await collectVisibleJapanese(page);
    if (leftovers.length > 0) issues.push(`${route}:\n${leftovers.join("\n")}`);
  }
  return issues;
}

for (const locale of TRANSLATED_LOCALES) {
  test(`公開画面を${locale}へ切り替えたとき日本語が残らない`, async ({ page }) => {
    await page.addInitScript((nextLocale) => localStorage.setItem("locale", nextLocale), locale);
    const issues = await collectRouteIssues(page, PUBLIC_ROUTES, locale);
    if (issues.length > 0) console.log("PUBLIC_LANGUAGE_ISSUES", locale, JSON.stringify(issues));
    expect(issues.length).toBe(0);
  });

  test(`プレイヤー画面を${locale}へ切り替えたとき日本語が残らない`, async ({ page }) => {
    await page.addInitScript((nextLocale) => localStorage.setItem("locale", nextLocale), locale);
    await loginPlayerWithSingleRecovery(page);

    const issues = await collectRouteIssues(page, PLAYER_ROUTES, locale);
    if (issues.length > 0) console.log("PLAYER_LANGUAGE_ISSUES", locale, JSON.stringify(issues));
    expect(issues.length).toBe(0);
  });

  test(`店舗画面を${locale}へ切り替えたとき日本語が残らない`, async ({ page }) => {
    await page.addInitScript((nextLocale) => localStorage.setItem("locale", nextLocale), locale);
    await loginShopStaff(page);

    const issues = await collectRouteIssues(page, SHOP_ROUTES, locale);
    if (issues.length > 0) console.log("SHOP_LANGUAGE_ISSUES", locale, JSON.stringify(issues));
    expect(issues.length).toBe(0);
  });
}
