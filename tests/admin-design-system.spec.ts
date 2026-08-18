import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  focusDialogInitial,
  isDialogDismissKey,
  restoreDialogFocus,
  runDialogActionOnce,
  trapDialogTab,
} from "../src/components/ui/modal";
import { getDataColumnKind } from "../src/components/ui/table";

const REPO_ROOT = path.resolve(__dirname, "..");

function source(relativePath: string) {
  return readFileSync(path.join(REPO_ROOT, relativePath), "utf8");
}

async function openCssFixture(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/login", { waitUntil: "domcontentloaded" });
}

test("TC-ADM-DESIGN-01-A: 1440px admin shellはsidebarと560pxを超えるmainを持つ", async ({ page }) => {
  const frameSource = source("src/components/app-frame.tsx");
  const adminFrameSource = source("src/app/(admin)/admin-frame.tsx");

  expect(frameSource).toContain('variant?: "default" | "admin-console"');
  expect(frameSource).toContain('data-app-variant="admin-console"');
  expect(frameSource).toContain("data-admin-sidebar");
  expect(frameSource).toContain("data-admin-main");
  expect(adminFrameSource).toContain('variant="admin-console"');

  await openCssFixture(page, 1440);
  await page.evaluate(() => {
    document.body.innerHTML = `
      <div data-app-variant="admin-console" class="admin-console-frame">
        <aside data-admin-sidebar class="admin-console-sidebar">navigation</aside>
        <header class="admin-console-header">utility</header>
        <main data-admin-main class="admin-console-main">
          <div class="admin-console-main-inner"><div style="height:40px">content</div></div>
        </main>
        <nav data-admin-bottom-nav class="admin-console-bottom-nav">mobile navigation</nav>
      </div>
    `;
  });

  const layout = await page.evaluate(() => {
    const sidebar = document.querySelector<HTMLElement>("[data-admin-sidebar]")!;
    const main = document.querySelector<HTMLElement>("[data-admin-main]")!;
    const inner = document.querySelector<HTMLElement>(".admin-console-main-inner")!;
    return {
      sidebarDisplay: getComputedStyle(sidebar).display,
      sidebarWidth: sidebar.getBoundingClientRect().width,
      mainWidth: main.getBoundingClientRect().width,
      innerWidth: inner.getBoundingClientRect().width,
      bodyOverflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });

  expect(layout.sidebarDisplay).not.toBe("none");
  expect(layout.sidebarWidth).toBeGreaterThanOrEqual(220);
  expect(layout.sidebarWidth).toBeLessThanOrEqual(240);
  expect(layout.mainWidth).toBeGreaterThan(560);
  expect(layout.innerWidth).toBeGreaterThan(560);
  expect(layout.innerWidth).toBeLessThanOrEqual(1440);
  expect(layout.bodyOverflow).toBeLessThanOrEqual(1);
});

for (const width of [375, 412]) {
  test(`TC-ADM-DESIGN-01-B: ${width}pxではsidebarを隠してsafe-area bottom navを維持する`, async ({ page }) => {
    await openCssFixture(page, width);
    await page.evaluate(() => {
      document.body.innerHTML = `
        <div data-app-variant="admin-console" class="admin-console-frame">
          <aside data-admin-sidebar class="admin-console-sidebar">navigation</aside>
          <header class="admin-console-header"><button type="button">utility</button></header>
          <main data-admin-main class="admin-console-main"><div class="admin-console-main-inner">content</div></main>
          <nav data-admin-bottom-nav class="admin-console-bottom-nav">
            <div class="admin-console-bottom-nav-grid">
              <a class="admin-console-bottom-nav-link" href="/admin/dashboard">ダッシュボード</a>
              <a class="admin-console-bottom-nav-link" href="/admin/point-approvals">ポイント</a>
            </div>
          </nav>
        </div>
      `;
    });

    const layout = await page.evaluate(() => {
      const sidebar = document.querySelector<HTMLElement>("[data-admin-sidebar]")!;
      const bottomNav = document.querySelector<HTMLElement>("[data-admin-bottom-nav]")!;
      const targets = Array.from(document.querySelectorAll<HTMLElement>("button, a"));
      return {
        sidebarDisplay: getComputedStyle(sidebar).display,
        bottomDisplay: getComputedStyle(bottomNav).display,
        bottomPadding: getComputedStyle(bottomNav).paddingBottom,
        targetHeights: targets.map((target) => target.getBoundingClientRect().height),
        bodyOverflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });

    expect(layout.sidebarDisplay).toBe("none");
    expect(layout.bottomDisplay).not.toBe("none");
    expect(layout.bottomPadding).toBeTruthy();
    expect(layout.targetHeights.every((height) => height >= 44)).toBe(true);
    expect(layout.bodyOverflow).toBeLessThanOrEqual(1);
  });
}

test("TC-ADM-DESIGN-01-C: default/player/shop AppFrameはadmin専用分岐を受けない", () => {
  const frameSource = source("src/components/app-frame.tsx");
  const playerSource = source("src/app/(player)/player-frame.tsx");
  const shopSource = source("src/app/(shop)/shop-frame.tsx");

  expect(frameSource).toContain('if (variant === "admin-console")');
  expect(frameSource).toContain('max-w-[560px]');
  expect(frameSource).toContain('href="/design-selector"');
  expect(playerSource).not.toContain("admin-console");
  expect(shopSource).not.toContain("admin-console");
});

test("TC-ADM-DESIGN-01-D: admin navigationは全group・current・focus契約を持つ", () => {
  const frameSource = source("src/components/app-frame.tsx");
  const adminFrameSource = source("src/app/(admin)/admin-frame.tsx");
  const css = source("src/app/globals.css");

  for (const group of ["Dashboard", "Approvals", "Operations", "Master", "Content"]) {
    expect(adminFrameSource).toContain(`label: "${group}"`);
  }
  for (const destination of [
    "/admin/active-sessions",
    "/admin/promo-applications",
    "/admin/session-corrections",
    "/admin/point-purchases",
    "/admin/movements",
    "/admin/players",
    "/admin/rooms",
    "/admin/tables",
    "/admin/shop-staffs",
    "/admin/admins",
    "/admin/exchange-rates",
    "/admin/store-products",
    "/admin/content",
  ]) {
    expect(adminFrameSource).toContain(`href: "${destination}"`);
  }
  expect(frameSource).toContain('aria-current={active ? "page" : undefined}');
  expect(css).toMatch(/\[data-app-variant="admin-console"\][\s\S]*:focus-visible/);
  expect(css).toMatch(/\.admin-console-nav-link[\s\S]*min-height:\s*44px/);
});

test("TC-ADM-DESIGN-01-D: skip linkはEnterでadmin navigationを飛ばす", async ({ page }) => {
  const frameSource = source("src/components/app-frame.tsx");
  expect(frameSource).toContain('href="#admin-main"');
  expect(frameSource).toContain('id="admin-main"');
  expect(frameSource).toContain("tabIndex={-1}");

  await openCssFixture(page, 1440);
  await page.evaluate(() => {
    document.body.innerHTML = `
      <div data-app-variant="admin-console" class="admin-console-frame">
        <a href="#admin-main" class="admin-console-skip-link">メインコンテンツへ移動</a>
        <aside class="admin-console-sidebar"><a href="/admin/dashboard">管理者メニュー</a></aside>
        <header class="admin-console-header">utility</header>
        <main id="admin-main" class="admin-console-main" tabindex="-1">main content</main>
        <nav class="admin-console-bottom-nav"></nav>
      </div>
    `;
  });

  await page.keyboard.press("Tab");
  const skipLink = page.getByRole("link", { name: "メインコンテンツへ移動" });
  await expect(skipLink).toBeFocused();
  await expect(skipLink).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.locator("#admin-main")).toBeFocused();
});

test("TC-ADM-DESIGN-02-A/B: admin tokens・component variants・semantic mappingがcentralizedされる", () => {
  const theme = source("src/lib/theme.ts");
  const card = source("src/components/ui/card.tsx");
  const page = source("src/components/ui/page.tsx");
  const statusTag = source("src/components/ui/status-tag.tsx");
  const statusPill = source("src/components/ui/status-pill.tsx");
  const alert = source("src/components/ui/alert.tsx");
  const toaster = source("src/components/ui/toaster.tsx");
  const css = source("src/app/globals.css");
  const adminCss = css.slice(css.indexOf("/* Admin console design system */"));

  expect(theme).toContain("ADMIN_THEME");
  expect(theme).toContain('canvas: "#0B0E11"');
  expect(theme).toContain('raised: "#111418"');
  expect(theme).toContain('inset: "#1A1D24"');
  expect(theme).toContain("SEMANTIC_TONE_STYLES");
  expect(card).toContain('"panel" | "metric" | "form"');
  expect(page).toContain("breadcrumb?: React.ReactNode");
  expect(page).toContain('data-ui="page-header"');
  for (const component of [statusTag, statusPill, alert, toaster]) {
    expect(component).toContain("SEMANTIC_TONE_STYLES");
  }
  expect(adminCss).not.toMatch(/(?:linear|radial)-gradient|backdrop-filter|filter:\s*blur|glow/i);
});

test("TC-ADM-DESIGN-02-C: modal focus helpersはinitial/trap/Shift+Tab/Escape/restoreを実行する", async ({ page }) => {
  await openCssFixture(page, 800);
  const helperSources = {
    focus: focusDialogInitial.toString(),
    trap: trapDialogTab.toString(),
    dismiss: isDialogDismissKey.toString(),
    restore: restoreDialogFocus.toString(),
    once: runDialogActionOnce.toString(),
  };

  await page.evaluate((helpers) => {
    const focus = (0, eval)(`(${helpers.focus})`) as typeof focusDialogInitial;
    const trap = (0, eval)(`(${helpers.trap})`) as typeof trapDialogTab;
    const dismiss = (0, eval)(`(${helpers.dismiss})`) as typeof isDialogDismissKey;
    const restore = (0, eval)(`(${helpers.restore})`) as typeof restoreDialogFocus;
    const once = (0, eval)(`(${helpers.once})`) as typeof runDialogActionOnce;
    document.body.innerHTML = `
      <button id="trigger" type="button">開く</button>
      <div id="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" tabindex="-1">
        <h2 id="dialog-title">確認</h2>
        <button id="first" type="button">閉じる</button>
        <input id="middle" />
        <button id="last" type="button">実行</button>
      </div>
    `;
    const trigger = document.querySelector<HTMLElement>("#trigger")!;
    const dialog = document.querySelector<HTMLElement>("#dialog")!;
    trigger.focus();
    focus(dialog);
    dialog.addEventListener("keydown", (event) => {
      trap(dialog, event);
      if (dismiss(event.key, dialog.dataset.closeAllowed !== "false")) {
        dialog.dataset.escapeHandled = "true";
      }
    });
    const actionLock = { current: false };
    (window as Window & { actionCount?: number }).actionCount = 0;
    document.querySelector<HTMLElement>("#last")!.addEventListener("click", () => {
      once(actionLock, dialog.dataset.processing === "true", () => {
        const fixtureWindow = window as Window & { actionCount?: number };
        fixtureWindow.actionCount = (fixtureWindow.actionCount ?? 0) + 1;
      });
    });
    (window as Window & { restoreFixture?: () => void }).restoreFixture = () => restore(trigger);
  }, helperSources);

  await expect(page.locator("#first")).toBeFocused();
  await page.locator("#last").focus();
  await page.keyboard.press("Tab");
  await expect(page.locator("#first")).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(page.locator("#last")).toBeFocused();

  await page.locator("#dialog").evaluate((dialog) => { dialog.dataset.closeAllowed = "false"; });
  await page.keyboard.press("Escape");
  await expect(page.locator("#dialog")).not.toHaveAttribute("data-escape-handled", "true");
  await page.locator("#dialog").evaluate((dialog) => { dialog.dataset.closeAllowed = "true"; });
  await page.keyboard.press("Escape");
  await expect(page.locator("#dialog")).toHaveAttribute("data-escape-handled", "true");

  await page.locator("#last").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  await page.locator("#last").dblclick();
  expect(await page.evaluate(() => (window as Window & { actionCount?: number }).actionCount)).toBe(1);

  const blockedLock = { current: false };
  let blockedCount = 0;
  expect(runDialogActionOnce(blockedLock, true, () => { blockedCount += 1; })).toBe(false);
  expect(blockedCount).toBe(0);
  await page.evaluate(() => (window as Window & { restoreFixture?: () => void }).restoreFixture?.());
  await expect(page.locator("#trigger")).toBeFocused();

  const modalSource = source("src/components/ui/modal.tsx");
  expect(modalSource).toContain('role="dialog"');
  expect(modalSource).toContain('aria-labelledby={titleId}');
  expect(modalSource).toContain('type="button"');
  expect(modalSource).toContain("closeDisabled = false");
  expect(modalSource).toContain('aria-busy={closeDisabled ? "true" : undefined}');
  expect(modalSource).toContain("disabled={closeDisabled || confirmLocked}");
  expect(modalSource).toContain("isTopDialog(dialog)");
  expect(modalSource).toContain("previousDialog.inert = true");
});

test("TC-ADM-DESIGN-02-D: reduced motionではadmin animation/transitionを停止する", () => {
  const css = source("src/app/globals.css");
  expect(css).toMatch(
    /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*\[data-app-variant="admin-console"\][\s\S]*animation:\s*none\s*!important[\s\S]*transition:\s*none\s*!important/,
  );
});

async function mountPointApprovalTable(page: Page, width: number) {
  await openCssFixture(page, width);
  const amountKind = getDataColumnKind("付与pt");
  const actionKind = getDataColumnKind("操作");
  await page.evaluate(({ amount, action }) => {
    document.body.innerHTML = `
      <div data-app-variant="admin-console" class="admin-console-frame">
        <aside class="admin-console-sidebar"></aside>
        <header class="admin-console-header"></header>
        <main class="admin-console-main">
          <div class="admin-console-main-inner">
            <div class="data-table-shell">
              <table class="data-table-responsive data-table-sticky-actions">
                <thead><tr>
                  <th data-column-kind="datetime">日時</th>
                  <th data-column-kind="identity">プレイヤー</th>
                  <th data-column-kind="wide">店舗</th>
                  <th data-column-kind="status">種別</th>
                  <th id="amount-header" data-column-kind="${amount}">付与pt</th>
                  <th data-column-kind="status">ステータス</th>
                  <th id="action-header" data-column-kind="${action}">操作</th>
                </tr></thead>
                <tbody><tr>
                  <td data-label="日時" data-column-kind="datetime"><div class="data-table-cell-content">2026/08/18 17:45</div></td>
                  <td data-label="プレイヤー" data-column-kind="identity"><div class="data-table-cell-content">テストユーザー</div></td>
                  <td data-label="店舗" data-column-kind="wide"><div class="data-table-cell-content">QA店舗</div></td>
                  <td data-label="種別" data-column-kind="status"><div class="data-table-cell-content">稼働付与</div></td>
                  <td id="amount-cell" data-label="付与pt" data-column-kind="${amount}"><div class="data-table-cell-content">+1,234,567 pt</div></td>
                  <td data-label="ステータス" data-column-kind="status"><div class="data-table-cell-content">承認待ち</div></td>
                  <td id="action-cell" data-label="操作" data-column-kind="${action}"><div class="data-table-cell-content"><button type="button">承認</button></div></td>
                </tr></tbody>
              </table>
            </div>
          </div>
        </main>
        <nav class="admin-console-bottom-nav"></nav>
      </div>
    `;
  }, { amount: amountKind, action: actionKind });
}

test("TC-ADM-UI-01-A + ADM-POINT-04: 1440pxで付与ptとsticky actionがcomputed contractを満たす", async ({ page }) => {
  expect(getDataColumnKind("付与pt")).toBe("amount");
  expect(getDataColumnKind("操作")).toBe("action");
  await mountPointApprovalTable(page, 1440);

  const computed = await page.evaluate(() => {
    const amount = document.querySelector<HTMLElement>("#amount-header")!;
    const action = document.querySelector<HTMLElement>("#action-header")!;
    const actionStyle = getComputedStyle(action);
    const amountStyle = getComputedStyle(amount);
    return {
      amountWhiteSpace: amountStyle.whiteSpace,
      amountMinWidth: Number.parseFloat(amountStyle.minWidth),
      amountWidth: amount.getBoundingClientRect().width,
      amountAlign: amountStyle.textAlign,
      actionPosition: actionStyle.position,
      actionRight: actionStyle.right,
      actionBackground: actionStyle.backgroundColor,
      actionZIndex: Number.parseInt(actionStyle.zIndex, 10),
      bodyOverflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });

  expect(computed.amountWhiteSpace).toBe("nowrap");
  expect(computed.amountMinWidth).toBeGreaterThanOrEqual(96);
  expect(computed.amountWidth).toBeGreaterThanOrEqual(96);
  expect(computed.amountAlign).toBe("right");
  expect(computed.actionPosition).toBe("sticky");
  expect(computed.actionRight).toBe("0px");
  expect(computed.actionBackground).not.toBe("rgba(0, 0, 0, 0)");
  expect(computed.actionZIndex).toBeGreaterThan(0);
  expect(computed.bodyOverflow).toBeLessThanOrEqual(1);
});

for (const width of [375, 412, 1100]) {
  test(`TC-ADM-UI-01-B/C: ${width}pxではactionがstaticで付与ptがlabel付きcardになる`, async ({ page }) => {
    await mountPointApprovalTable(page, width);
    const computed = await page.evaluate(() => {
      const action = document.querySelector<HTMLElement>("#action-cell")!;
      const amount = document.querySelector<HTMLElement>("#amount-cell")!;
      const amountContent = amount.querySelector<HTMLElement>(".data-table-cell-content")!;
      return {
        actionPosition: getComputedStyle(action).position,
        actionAlign: getComputedStyle(action).textAlign,
        amountDisplay: getComputedStyle(amount).display,
        amountLabel: getComputedStyle(amount, "::before").content,
        amountWhiteSpace: getComputedStyle(amountContent).whiteSpace,
        amountOverflow: amountContent.scrollWidth - amountContent.clientWidth,
        bodyOverflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });

    expect(computed.actionPosition).toBe("static");
    expect(computed.actionAlign).toBe("left");
    expect(computed.amountDisplay).toBe("grid");
    expect(computed.amountLabel).toContain("付与pt");
    expect(computed.amountWhiteSpace).toBe("nowrap");
    expect(computed.amountOverflow).toBeLessThanOrEqual(2);
    expect(computed.bodyOverflow).toBeLessThanOrEqual(1);
  });
}

test("TC-ADM-DASH-04: opt-in wide tableはlocal scroll・accessible region・mobile resetを持つ", () => {
  const table = source("src/components/ui/table.tsx");
  const css = source("src/app/globals.css");

  expect(table).toContain("wideScrollable?: boolean");
  expect(table).toContain("scrollLabel?: string");
  expect(table).toContain("tabIndex={wideScrollable ? 0 : undefined}");
  expect(table).toContain('role={wideScrollable ? "region" : undefined}');
  expect(table).toContain("aria-label={wideScrollable ? scrollLabel : undefined}");
  expect(table).toContain('role="status"');
  expect(table).toContain('aria-live="polite"');
  expect(table).toContain('scope = "col"');
  expect(css).toMatch(/\.data-table-shell--wide\s*\{[\s\S]*overflow-x:\s*auto\s*!important/);
  expect(css).toMatch(/@container data-table \(max-width:\s*1100px\)[\s\S]*\.data-table-responsive--wide[\s\S]*min-width:\s*0/);
});
