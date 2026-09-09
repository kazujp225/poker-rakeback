import { expect, test, type Page } from "@playwright/test";

type RoleFixture = {
  email: string;
  landing: RegExp;
  routes: string[];
};

const ROLE_FIXTURES: Record<string, RoleFixture> = {
  admin: {
    email: "admin@example.com",
    landing: /\/admin\/dashboard/,
    routes: [
      "/admin/dashboard",
      "/admin/promo-applications",
      "/admin/point-approvals",
      "/admin/content",
      "/admin/players",
      "/admin/players/p-taro",
      "/admin/promotions",
      "/admin/campaigns",
      "/admin/session-corrections",
      "/admin/rooms",
      "/admin/tables",
      "/admin/shop-staffs",
      "/admin/admins",
      "/admin/movements",
      "/admin/point-purchases",
      "/admin/exchange-rates",
      "/admin/store-products",
    ],
  },
  shop: {
    email: "staff@metrocard.ph",
    landing: /\/shop\/dashboard/,
    routes: [
      "/shop/dashboard",
      "/shop/promo-approvals",
      "/shop/point-approvals",
      "/shop/players",
      "/shop/sessions",
      "/shop/tables",
      "/shop/billing",
      "/shop/products",
      "/shop/checkout",
      "/shop/more",
    ],
  },
  player: {
    email: "taro@example.com",
    landing: /\/player\/home/,
    routes: [
      "/player/home",
      "/player/points",
      "/player/profile",
      "/player/availability",
      "/player/session",
      "/player/session/start",
      "/player/pay",
      "/player/exchange",
      "/player/tickets",
    ],
  },
};

async function login(page: Page, fixture: RoleFixture) {
  const sessionReady = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/auth/session" &&
      response.status() === 200,
    { timeout: 60_000 },
  );
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await sessionReady;
  await page.locator('input[type="email"]').fill(fixture.email);
  await page.locator('input[type="password"]').fill("password123");
  await Promise.all([
    page.waitForURL(fixture.landing, {
      waitUntil: "commit",
      timeout: 45_000,
    }),
    page.getByRole("button", { name: /^ログイン$/ }).click(),
  ]);
  const landingPath = new URL(page.url()).pathname;
  await page.goto(new URL(landingPath, "http://127.0.0.1:3000").href, {
    waitUntil: "domcontentloaded",
  });
}

async function collectLayoutIssues(page: Page, route?: string) {
  if (route) {
    await page.goto(route, { waitUntil: "domcontentloaded" });
    await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
    await page.locator("body").waitFor({ state: "visible" });
  }

  return page.evaluate(() => {
    const issues: string[] = [];
    const visible = (element: Element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
    };

    if (document.documentElement.scrollWidth > window.innerWidth + 2) {
      issues.push(`page overflow: ${document.documentElement.scrollWidth}px > ${window.innerWidth}px`);
    }

    const appMain = document.querySelector<HTMLElement>("main");
    const bottomNav = document.querySelector<HTMLElement>("body nav");
    if (
      appMain &&
      bottomNav &&
      visible(appMain) &&
      visible(bottomNav) &&
      getComputedStyle(bottomNav).position === "fixed"
    ) {
      const contentCandidates = Array.from(appMain.querySelectorAll<HTMLElement>("*")).filter((element) => {
        const position = getComputedStyle(element).position;
        const hasOwnText = Array.from(element.childNodes).some(
          (node) => node.nodeType === Node.TEXT_NODE && Boolean(node.textContent?.trim()),
        );
        const isReplacedContent = element.matches(
          "img, svg, canvas, video, iframe, input, select, textarea",
        );
        return (
          visible(element) &&
          position !== "fixed" &&
          position !== "sticky" &&
          (hasOwnText || isReplacedContent)
        );
      });
      const lastContent = contentCandidates.reduce<HTMLElement | null>((last, element) => {
        if (!last) return element;
        const lastBottom = last.getBoundingClientRect().bottom + window.scrollY;
        const elementBottom = element.getBoundingClientRect().bottom + window.scrollY;
        return elementBottom > lastBottom ? element : last;
      }, null);

      if (lastContent) {
        window.scrollTo(0, document.documentElement.scrollHeight);
        const contentRect = lastContent.getBoundingClientRect();
        const navRect = bottomNav.getBoundingClientRect();
        if (contentRect.bottom > navRect.top + 1) {
          issues.push(`bottom navigation overlaps visible content by ${Math.round(contentRect.bottom - navRect.top)}px`);
        }
      }
    }

    document.querySelectorAll<HTMLElement>(".data-table-shell").forEach((shell, tableIndex) => {
      const overflowX = getComputedStyle(shell).overflowX;
      if (overflowX !== "hidden" && overflowX !== "clip") {
        issues.push(`table ${tableIndex + 1}: horizontal scrolling is ${overflowX}`);
      }
      if (shell.scrollWidth > shell.clientWidth + 2) {
        issues.push(`table ${tableIndex + 1}: content overflows ${shell.scrollWidth - shell.clientWidth}px`);
      }

      shell.querySelectorAll<HTMLElement>('[data-column-kind="datetime"], [data-column-kind="status"], [data-column-kind="action"]').forEach((cell) => {
        if (!visible(cell)) return;
        const content = cell.matches("td")
          ? cell.querySelector<HTMLElement>(".data-table-cell-content")
          : cell;
        if (content && visible(content) && getComputedStyle(content).whiteSpace !== "nowrap") {
          issues.push(`nowrap missing: '${content.textContent?.trim().slice(0, 40)}'`);
        }
      });

      shell.querySelectorAll<HTMLElement>(".ui-status-tag, button").forEach((element) => {
        if (visible(element) && getComputedStyle(element).whiteSpace !== "nowrap") {
          issues.push(`nowrap missing: '${element.textContent?.trim().slice(0, 40)}'`);
        }
      });

      shell.querySelectorAll<HTMLElement>("td .ui-status-tag, td button, td a").forEach((element) => {
        if (!visible(element)) return;
        const cell = element.closest("td");
        if (!cell) return;
        const elementRect = element.getBoundingClientRect();
        const cellRect = cell.getBoundingClientRect();
        if (elementRect.left < cellRect.left - 1 || elementRect.right > cellRect.right + 1) {
          issues.push(`cell overlap/overflow: '${element.textContent?.trim().slice(0, 40)}'`);
        }
      });
    });

    document.querySelectorAll<HTMLElement>('button:not([data-allow-wrap="true"]), [role="button"]:not([data-allow-wrap="true"])').forEach((button) => {
      if (!visible(button)) return;
      if (getComputedStyle(button).whiteSpace !== "nowrap") {
        issues.push(`button wraps: '${button.textContent?.trim().slice(0, 40)}'`);
      }
      const hasDirectLabel = Array.from(button.childNodes).some(
        (node) => node.nodeType === Node.TEXT_NODE && Boolean(node.textContent?.trim()),
      );
      if (hasDirectLabel && button.scrollWidth > button.clientWidth + 2) {
        issues.push(`button text overflows: '${button.textContent?.trim().slice(0, 40)}'`);
      }
    });

    return [...new Set(issues)];
  });
}

for (const [role, fixture] of Object.entries(ROLE_FIXTURES)) {
  test(`${role} の全主要画面で改行・重なり・横はみ出しが発生しない`, async ({ page }) => {
    test.setTimeout(8 * 60_000);
    await page.setViewportSize({ width: 412, height: 915 });
    await login(page, fixture);

    for (const route of fixture.routes) {
      const issues = await collectLayoutIssues(page, route);
      expect(issues, `${route} のレイアウト問題:\n${issues.join("\n")}`).toEqual([]);
    }

    if (role === "admin") {
      await page.goto("/admin/dashboard", { waitUntil: "domcontentloaded" });
      for (const dialogCase of [
        { button: /プロモ 承認待ち/, dialog: "プロモ承認待ち一覧" },
        { button: /ポイント承認待ち/, dialog: "ポイント承認待ち一覧" },
      ]) {
        await page.getByRole("button", { name: dialogCase.button }).click();
        const dialog = page.getByRole("dialog", { name: dialogCase.dialog });
        await expect(dialog).toBeVisible();
        const issues = await collectLayoutIssues(page);
        expect(issues, `${dialogCase.dialog} のレイアウト問題:\n${issues.join("\n")}`).toEqual([]);
        await dialog.getByRole("button", { name: "閉じる" }).last().click();
      }

      const promotionSummaryCard = page.locator('[data-testid="promotion-summary-card"]').first();
      await expect(promotionSummaryCard).toBeVisible({ timeout: 30_000 });
      await promotionSummaryCard.locator('[data-testid="promotion-metric-all"]').click();
      const participantDialog = page.getByRole("dialog", { name: /参加者一覧$/ });
      await expect(participantDialog).toBeVisible();
      await expect(participantDialog.getByRole("button", { name: /^全申込 \d+$/ })).toBeVisible();
      await expect(participantDialog.getByRole("button", { name: /^現在利用中 \d+$/ })).toBeVisible();
      const participantIssues = await collectLayoutIssues(page);
      expect(
        participantIssues,
        `プロモ参加者一覧のレイアウト問題:\n${participantIssues.join("\n")}`,
      ).toEqual([]);
      await participantDialog.getByRole("button", { name: "閉じる" }).last().click();

      await promotionSummaryCard.locator('[data-testid="promotion-metric-current"]').click();
      const currentParticipantDialog = page.getByRole("dialog", { name: /参加者一覧$/ });
      const currentFilter = currentParticipantDialog.getByRole("button", { name: /^現在利用中 \d+$/ });
      const allFilter = currentParticipantDialog.getByRole("button", { name: /^全申込 \d+$/ });
      await expect(currentFilter).toBeVisible();
      await expect(currentFilter).toBeEnabled();
      await expect(currentFilter).toHaveAccessibleName(/^現在利用中 \d+$/);
      await expect(currentFilter).toHaveClass(/bg-\[color:var\(--accent\)\]/);
      await expect(allFilter).toHaveClass(/bg-yellow-500\/10/);
      await currentParticipantDialog.getByRole("button", { name: "閉じる" }).last().click();

      for (const legacyPath of ["/admin/room-point-settings"]) {
        const response = await page.request.get(legacyPath, { maxRedirects: 0 });
        expect(response.status()).toBe(302);
        const location = response.headers().location;
        expect(location).toBeDefined();
        expect(new URL(location!).pathname).toBe("/admin/content");
      }

      await page.goto("http://127.0.0.1:3000/admin/content", { waitUntil: "domcontentloaded" });
      await page.getByRole("button", { name: "+ 新規作成" }).click();
      const contentDialog = page.getByRole("dialog", { name: "コンテンツを新規作成" });
      await expect(contentDialog).toBeVisible();
      const contentDialogIssues = await collectLayoutIssues(page);
      expect(
        contentDialogIssues,
        `コンテンツ新規作成のレイアウト問題:\n${contentDialogIssues.join("\n")}`,
      ).toEqual([]);
      await contentDialog.getByRole("button", { name: "キャンセル" }).click();
    }

    if (role === "shop") {
      await page.goto("/shop/billing", { waitUntil: "domcontentloaded" });
      await page.getByRole("button", { name: "カスタム", exact: true }).click();
      const rangeText = page.getByText(/^集計範囲:/);
      await expect(rangeText).toBeVisible();
      await expect(rangeText).not.toContainText("1970/01/01");
      await expect(rangeText).not.toContainText("NaN");
      const issues = await collectLayoutIssues(page);
      expect(issues, `支払金額（カスタム期間）のレイアウト問題:\n${issues.join("\n")}`).toEqual([]);
    }

    await page.setViewportSize({ width: 1440, height: 1000 });
    const desktopIssues = await collectLayoutIssues(page, fixture.routes[0]);
    expect(desktopIssues, `${fixture.routes[0]} (PC) のレイアウト問題:\n${desktopIssues.join("\n")}`).toEqual([]);
  });
}
