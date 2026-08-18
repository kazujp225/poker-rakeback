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
      "/admin/campaigns",
      "/admin/promotions",
      "/admin/session-corrections",
      "/admin/rooms",
      "/admin/tables",
      "/admin/shop-staffs",
      "/admin/admins",
      "/admin/movements",
      "/admin/point-purchases",
      "/admin/room-point-settings",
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
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.locator('input[type="email"]').fill(fixture.email);
  await page.locator('input[type="password"]').fill("password123");
  await page.getByRole("button", { name: /^ログイン$/ }).click();
  await page.waitForURL(fixture.landing, {
    waitUntil: "commit",
    timeout: 45_000,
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
    if (appMain && bottomNav && visible(appMain) && visible(bottomNav)) {
      const mainRect = appMain.getBoundingClientRect();
      const navRect = bottomNav.getBoundingClientRect();
      if (mainRect.bottom > navRect.top + 1) {
        issues.push(`bottom navigation overlaps content by ${Math.round(mainRect.bottom - navRect.top)}px`);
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
      await expect(currentParticipantDialog.getByRole("button", { name: /^現在利用中 \d+$/ })).toHaveAttribute(
        "class",
        /bg-\[#E8192C\]/,
      );
      await currentParticipantDialog.getByRole("button", { name: "閉じる" }).last().click();

      await page.goto("/admin/campaigns", { waitUntil: "domcontentloaded" });
      await page.getByRole("button", { name: /ルール追加/ }).click();
      const ruleDialog = page.getByRole("dialog", { name: "ポイントルールを追加" });
      const targetRateGroup = ruleDialog.getByRole("group", { name: "対象レート（任意）" });
      await expect(targetRateGroup).toBeVisible();
      const targetRateCheckboxes = targetRateGroup.locator('input[type="checkbox"]');
      expect(await targetRateCheckboxes.count()).toBeGreaterThan(2);
      await targetRateCheckboxes.nth(1).check();
      await targetRateCheckboxes.nth(2).check();
      await expect(targetRateCheckboxes.nth(1)).toBeChecked();
      await expect(targetRateCheckboxes.nth(2)).toBeChecked();
      await expect(targetRateCheckboxes.first()).not.toBeChecked();
      await expect(ruleDialog.locator('input[placeholder*="2/5"]')).toHaveCount(0);
      await ruleDialog.getByRole("button", { name: "キャンセル" }).click();

      const emptyCampaign = page.locator('button[data-allow-wrap="true"]', { hasText: "テストキャンペーン" }).first();
      await expect(emptyCampaign).toBeVisible();
      await emptyCampaign.click();
      const emptyRuleText = page.getByText("ルールがありません", { exact: true });
      await emptyRuleText.scrollIntoViewIfNeeded();
      await expect(emptyRuleText).toBeVisible();
      const [emptyTextBox, navBox] = await Promise.all([
        emptyRuleText.boundingBox(),
        page.locator("body nav").boundingBox(),
      ]);
      expect(emptyTextBox).not.toBeNull();
      expect(navBox).not.toBeNull();
      expect(emptyTextBox!.y + emptyTextBox!.height).toBeLessThanOrEqual(navBox!.y + 1);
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
