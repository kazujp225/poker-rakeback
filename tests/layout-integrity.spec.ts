import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { E2E_IDS, e2eEmail, loginAsQaUser, queryE2eDatabase } from "./e2e-helpers";
import { E2E_BASE_URL } from "../scripts/e2e-test-environment";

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
  await page.goto(new URL(landingPath, E2E_BASE_URL).href, {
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

      // 値(td)は1行で揃える。見出し(th)は翻訳後に日本語の倍近く長くなり、
      // nowrap のままだと隣の列に重なるため折り返しを許す。
      shell.querySelectorAll<HTMLElement>('td[data-column-kind="datetime"], td[data-column-kind="status"], td[data-column-kind="action"]').forEach((cell) => {
        if (!visible(cell)) return;
        const content = cell.querySelector<HTMLElement>(".data-table-cell-content");
        if (content && visible(content) && getComputedStyle(content).whiteSpace !== "nowrap") {
          issues.push(`nowrap missing: '${content.textContent?.trim().slice(0, 40)}'`);
        }
      });

      // 見出しの折り返しは単語区切りまで。1文字ずつ縦積み(「lineup」→ l/i/n/e/u/p)は不可。
      shell.querySelectorAll<HTMLElement>("thead th").forEach((header) => {
        // 狭幅のカード表示では thead ごと1pxに潰して視覚的に隠している(th自体は伸びる)
        const head = header.closest("thead");
        if (head && head.getBoundingClientRect().height < 8) return;
        if (!visible(header)) return;
        const text = header.textContent?.trim() ?? "";
        if (!text) return;
        const range = document.createRange();
        range.selectNodeContents(header);
        const lines = range.getClientRects().length;
        const words = text.split(/\s+/).filter(Boolean).length;
        if (lines > Math.max(words, 2)) {
          issues.push(`header broken mid-word: '${text.slice(0, 40)}' (${lines} lines)`);
        }
      });

      // ステータスバッジは翻訳後に列幅を超えるため折り返しを許す
      // (nowrap のままだと隣の列に重なる)。はみ出しは下の判定で検出する。
      // 操作列のボタンも同様。
      // セルからのはみ出しは下の cell overlap/overflow 判定で検出する。
      shell.querySelectorAll<HTMLElement>("button").forEach((element) => {
        if (!visible(element) || element.closest('[data-column-kind="action"]')) return;
        if (getComputedStyle(element).whiteSpace !== "nowrap") {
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

      await page.goto(`${E2E_BASE_URL}/admin/content`, { waitUntil: "domcontentloaded" });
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


const SHOP_CONTAINER_ROUTES = [
  "/shop/dashboard",
  "/shop/sessions",
  "/shop/point-approvals",
  "/shop/checkout",
  "/shop/more",
  "/shop/players",
  "/shop/promo-approvals",
  "/shop/billing",
  "/shop/products",
  "/shop/tables",
];

/** モックseedの店舗アカウントには稼働・ポイントのデータが無いため、データが要るテストはQA seedを使う。 */
async function loginShopQa(page: Page) {
  await loginAsQaUser(page, e2eEmail(E2E_IDS.shopStaff[0]));
  await page.waitForURL("**/shop/dashboard");
}

async function loginPlayerQa(page: Page) {
  await loginAsQaUser(page, e2eEmail(E2E_IDS.player[0]));
  await page.waitForURL("**/player/home", { timeout: 90_000 });
}

// journey-c が共有 seed を承認しても、測定対象の pending 行は各テストで用意する。
const pointLayoutTest = test.extend<{ pendingPointId: string }>({
  pendingPointId: async ({}, use) => {
    const id = `qa-layout-point-${randomUUID()}`;
    const note = `QA layout fixture ${id}`;
    let created = false;
    try {
      const rows = await queryE2eDatabase<{ id: string }>(
        `INSERT INTO point_ledger_entries
          (id, "playerId", "entryType", "pointsDelta", "balanceAfter", status,
           "relatedSessionId", "sourceRoomId", "effectiveAt", "updatedAt",
           "createdByActorType", "createdByActorId", note)
         SELECT $1, fixture_session."playerId", 'grant', 600, 0, 'pending',
                fixture_session.id, fixture_session."roomId", NOW(), NOW(), 'admin', $2, $3
           FROM sessions AS fixture_session
           JOIN shop_staffs AS staff ON staff."roomId" = fixture_session."roomId"
          WHERE fixture_session.id = $4 AND staff.id = $5
         RETURNING id`,
        [id, E2E_IDS.admin[0], note, E2E_IDS.session[0], E2E_IDS.shopStaff[0]],
      );
      created = rows.length === 1;
      expect(rows, "レイアウト測定用の自店舗 pending fixture を作成できる").toEqual([{ id }]);
      await use(id);
    } finally {
      if (created) {
        // 台帳の DELETE 禁止を維持し、自分の未承認行だけを後続の店舗一覧から除外する。
        const cleaned = await queryE2eDatabase<{ id: string }>(
          `UPDATE point_ledger_entries
              SET status = 'rejected', "relatedSessionId" = NULL, "sourceRoomId" = NULL,
                  "updatedAt" = NOW(), note = note || ' [layout fixture cleaned]'
            WHERE id = $1 AND status = 'pending' AND note = $2
            RETURNING id`,
          [id, note],
        );
        expect(cleaned, "測定専用 pending fixture のみを片付ける").toEqual([{ id }]);
      }
    }
  },
});

/** ヘッダー右の言語ボタン（表示コードが JA/EN/简/繁/KO のもの）。 */
function languageButton(page: Page) {
  return page.locator('button[aria-haspopup="menu"]:visible').filter({
    has: page.locator("[data-no-translate]").filter({ hasText: /^(JA|EN|简|繁|KO)$/ }),
  }).first();
}

async function switchLocale(page: Page, locale: string) {
  await languageButton(page).click();
  await page.getByRole("menu").locator(`[data-locale="${locale}"]`).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
}

test("shop の全ページでコンテンツコンテナの左端が揃う", async ({ page }) => {
  test.setTimeout(8 * 60_000);
  // dev サーバーは初回アクセスのルートをその場でコンパイルするので既定の30秒では足りない。
  page.setDefaultNavigationTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 950 });
  await login(page, ROLE_FIXTURES.shop);

  const lefts: { route: string; left: number }[] = [];
  for (const route of SHOP_CONTAINER_ROUTES) {
    await page.goto(route, { waitUntil: "domcontentloaded" });
    const container = page.locator("main .ui-page-container").first();
    await expect(container).toBeVisible();
    const box = await container.boundingBox();
    lefts.push({ route, left: Math.round(box!.x) });
    if (route === "/shop/billing" || route === "/shop/more") {
      await page.screenshot({ path: test.info().outputPath(`after-A${route.replace(/\//g, "_")}-1440.png`) });
    }
  }

  const unique = [...new Set(lefts.map((entry) => entry.left))];
  expect(
    unique,
    `ページごとに左端がずれている:\n${lefts.map((e) => `${e.route}: ${e.left}`).join("\n")}`,
  ).toHaveLength(1);
  // 1440px では 1200px 中央寄せ = 左端 120px。全幅（0px）に戻っていないことも確かめる。
  expect(unique[0]).toBeGreaterThan(80);
});

test("英語のボトムタブ5個が同じ高さで1行に揃う", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await login(page, ROLE_FIXTURES.shop);
  await switchLocale(page, "en");

  const tabs = page.locator("[data-app-bottom-bar] nav a");
  await expect(tabs).toHaveCount(5);
  const heights = await tabs.evaluateAll((nodes) =>
    nodes.map((node) => Math.round(node.getBoundingClientRect().height)),
  );
  expect([...new Set(heights)], `タブ高さが不揃い: ${heights.join(", ")}`).toHaveLength(1);

  // 上段の英字キッカーが復活していないこと（= ラベルが1行）。
  const labelLines = await tabs.evaluateAll((nodes) =>
    nodes.map((node) => [...node.querySelectorAll("span")].filter((span) => span.textContent?.trim()).length),
  );
  expect(labelLines.every((count) => count === 1), `キッカーが復活している: ${labelLines.join(", ")}`).toBe(true);
  await page.locator("[data-app-bottom-bar]").screenshot({ path: test.info().outputPath("after-B-bottom-nav-en.png") });

  await switchLocale(page, "ja");
});

pointLayoutTest("英語でもポイント承認の操作ボタンが折り返さない", async ({ page, pendingPointId }) => {
  await page.setViewportSize({ width: 1440, height: 950 });
  await loginShopQa(page);
  await page.goto("/shop/point-approvals", { waitUntil: "domcontentloaded" });
  await switchLocale(page, "en");

  const pendingRow = page.getByRole("row").filter({
    has: page.getByRole("checkbox", { name: new RegExp(pendingPointId) }),
  });
  const actionCell = pendingRow.locator('td[data-column-kind="action"]');
  await expect(actionCell).toBeVisible();
  const tops = await actionCell.locator("button").evaluateAll((nodes) =>
    nodes.map((node) => Math.round(node.getBoundingClientRect().top)),
  );
  expect(tops.length).toBeGreaterThan(1);
  expect([...new Set(tops)], `操作ボタンが別の行に折り返している: ${tops.join(", ")}`).toHaveLength(1);

  // ステータスバッジの背景が文字幅を大きく超えて伸びていないこと。
  const badgeOverhang = await pendingRow.locator(".ui-status-tag").evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const text = range.getBoundingClientRect();
    return Math.round(node.getBoundingClientRect().width - text.width);
  });
  expect(badgeOverhang, "バッジ背景が文字より広く伸びている").toBeLessThan(32);
  await page.screenshot({ path: test.info().outputPath("after-C-point-approvals-en-1440.png"), fullPage: true });

  await switchLocale(page, "ja");
});

test("存在しないルームIDでも読み込み中のまま固まらない", async ({ page }) => {
  // 1回目の描画には dev サーバーのルート初回コンパイルが乗るため、既定の90秒では足りない。
  test.setTimeout(4 * 60_000);
  await page.setViewportSize({ width: 412, height: 915 });
  await loginPlayerQa(page);
  await page.goto("/player/rooms/does-not-exist", { waitUntil: "domcontentloaded" });
  // 1回目は dev サーバーのルート初回コンパイルを含むので待つ。2回目で5秒以内を確かめる。
  await expect(page.getByText("ページが見つかりません")).toBeVisible({ timeout: 150_000 });
  await page.reload({ waitUntil: "domcontentloaded" });
  // 修正前は何秒待っても「読み込み中...」のままだった。dev サーバーの Server Action 往復は
  // 実測で数秒かかるため、本番想定の5秒ではなく余裕を持った上限で「必ず決着する」ことを見る。
  await expect(page.getByText("ページが見つかりません")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("読み込み中...")).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("after-K-rooms-not-found.png") });
});

test("英語のプレイヤー画面で説明文とルーム名が切れない", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 950 });
  await login(page, ROLE_FIXTURES.player);
  await switchLocale(page, "en");

  await page.goto("/player/profile", { waitUntil: "domcontentloaded" });
  const help = page.locator('a[href="/player/profile/change-password"] p').last();
  await expect(help).toBeVisible();
  const clipped = await help.evaluate((node) => node.scrollWidth > node.clientWidth + 2);
  expect(clipped, "パスワード変更の説明文が1行クランプされている").toBe(false);
  await page.screenshot({ path: test.info().outputPath("after-D-player-profile-en.png"), fullPage: true });

  await page.goto("/player/home", { waitUntil: "domcontentloaded" });
  // フレームのスピナーが消えるまで待たないと真っ白なスクリーンショットになる。
  await expect(page.getByRole("heading").first()).toBeVisible({ timeout: 60_000 });
  // 募集カードは overflow-hidden なので、行が増えるとカード下端で文字が素のまま切れる。
  const overflowingCards = await page.locator('a[href^="/promotions/"]').evaluateAll((links) =>
    links.filter((link) => {
      const box = link.getBoundingClientRect();
      if (box.height === 0) return false;
      return [...link.querySelectorAll("p, h4")].some(
        (line) => line.getBoundingClientRect().bottom > box.bottom + 1,
      );
    }).length,
  );
  expect(overflowingCards, "募集カードの文字がカード下端で切れている").toBe(0);
  await page.screenshot({ path: test.info().outputPath("after-E-player-home-en.png"), fullPage: true });

  await switchLocale(page, "ja");
});

test("表示件数ページャで「次へ」が単独行に取り残されない", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await loginShopQa(page);
  await page.goto("/shop/sessions", { waitUntil: "domcontentloaded" });
  await switchLocale(page, "en");

  const prev = page.getByRole("button", { name: /前へ|Previous/ }).first();
  const next = page.getByRole("button", { name: /次へ|Next/ }).first();
  await expect(next).toBeVisible();
  const [prevBox, nextBox] = await Promise.all([prev.boundingBox(), next.boundingBox()]);
  expect(Math.abs(prevBox!.y - nextBox!.y), "前へ/次へ が別の行に分かれている").toBeLessThan(4);
  await page.screenshot({ path: test.info().outputPath("after-O-pager-en-412.png"), fullPage: true });

  await switchLocale(page, "ja");
});

pointLayoutTest("モバイルのタップ領域: ポイント承認のチェックボックスと稼働履歴の詳細", async ({ page, pendingPointId }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await loginShopQa(page);

  await page.goto("/shop/point-approvals", { waitUntil: "domcontentloaded" });
  const pendingRow = page.getByRole("row").filter({
    has: page.getByRole("checkbox", { name: new RegExp(pendingPointId) }),
  });
  const checkboxHit = pendingRow.locator('label:has(input[type="checkbox"])');
  await expect(checkboxHit).toBeVisible();
  const checkboxBox = await checkboxHit.boundingBox();
  expect(Math.min(checkboxBox!.width, checkboxBox!.height)).toBeGreaterThanOrEqual(24);
  await page.screenshot({ path: test.info().outputPath("after-M-point-approvals-412.png"), fullPage: true });

  await page.goto("/shop/sessions", { waitUntil: "domcontentloaded" });
  const detail = page.locator('a[href^="/shop/sessions/"]').first();
  await expect(detail).toBeVisible();
  const detailBox = await detail.boundingBox();
  expect(detailBox!.height).toBeGreaterThanOrEqual(24);
  await page.screenshot({ path: test.info().outputPath("after-N-sessions-412.png"), fullPage: true });
});

test("320x568 で言語メニューと配色メニューの全項目が画面内に収まる", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  // ハイドレーション前のクリックは無反応なので、開くまで押し直す。
  const hamburger = page.getByRole("button", { name: "メニュー" });
  await expect.poll(async () => {
    if ((await hamburger.getAttribute("aria-expanded")) !== "true") {
      await hamburger.click({ timeout: 5_000 }).catch(() => {});
    }
    return hamburger.getAttribute("aria-expanded");
  }).toBe("true");

  for (const opener of [
    { button: languageButton(page), item: "[data-locale]" },
    { button: page.locator('button[aria-label="配色を選択"]:visible').first(), item: "[data-theme-mode]" },
  ]) {
    await opener.button.click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    const outside = await menu.locator(opener.item).evaluateAll((nodes) =>
      nodes
        .map((node) => node.getBoundingClientRect())
        .filter((rect) => rect.top < 0 || rect.bottom > window.innerHeight)
        .map((rect) => `${Math.round(rect.top)}-${Math.round(rect.bottom)}`),
    );
    expect(outside, `画面外の項目: ${outside.join(", ")}`).toEqual([]);
    // 最後の項目が実際にクリックできる（他要素に覆われていない）こと。
    // 実際に選ぶと言語/配色が変わって次のループの目印が変わるため trial クリックで判定する。
    await page.screenshot({ path: test.info().outputPath(`after-menu-320x568-${opener.item.replace(/\W/g, "")}.png`) });
    await menu.locator(opener.item).last().click({ trial: true });
    await page.keyboard.press("Escape");
    await opener.button.click();
    await expect(menu).toHaveCount(0);
  }
});
