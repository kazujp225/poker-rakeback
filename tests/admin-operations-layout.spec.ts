import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import {
  createConfirmActionController,
  isDialogDismissKey,
} from "../src/components/ui/modal";

const REPO_ROOT = path.resolve(process.cwd());
const DASHBOARD_PATH = "src/app/(admin)/admin/dashboard/page.tsx";
const POINT_PATH = "src/app/(admin)/admin/point-approvals/page.tsx";
const PROMO_PATH = "src/app/(admin)/admin/promo-applications/page.tsx";
const CORRECTIONS_PATH = "src/app/(admin)/admin/session-corrections/page.tsx";

function sourceText(relativePath: string) {
  return readFileSync(path.join(REPO_ROOT, relativePath), "utf8");
}

function parseSource(relativePath: string) {
  return ts.createSourceFile(
    relativePath,
    sourceText(relativePath),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
}

function descendants<T extends ts.Node>(
  root: ts.Node,
  predicate: (node: ts.Node) => node is T,
): T[] {
  const matches: T[] = [];
  const visit = (node: ts.Node) => {
    if (predicate(node)) matches.push(node);
    ts.forEachChild(node, visit);
  };
  visit(root);
  return matches;
}

function jsxAttribute(
  node: ts.JsxOpeningLikeElement,
  name: string,
): ts.JsxAttribute | undefined {
  return node.attributes.properties.find(
    (property): property is ts.JsxAttribute =>
      ts.isJsxAttribute(property) && property.name.getText() === name,
  );
}

function jsxElementsWithAttribute(
  relativePath: string,
  name: string,
  value: string,
) {
  const source = parseSource(relativePath);
  return descendants(
    source,
    (node): node is ts.JsxElement => ts.isJsxElement(node),
  ).filter((node) => {
    const attribute = jsxAttribute(node.openingElement, name);
    return attribute?.initializer?.getText(source) === `"${value}"`;
  });
}

function namedFunctionText(relativePath: string, name: string) {
  const source = parseSource(relativePath);
  const functionNode = descendants(source, ts.isFunctionDeclaration).find(
    (node) => node.name?.text === name,
  );
  if (!functionNode) throw new Error(`${name} is missing from ${relativePath}`);
  return functionNode.getText(source);
}

test("TC-ADM-DESIGN-03-A: actionable queue and live-today precede secondary summaries", () => {
  const dashboard = sourceText(DASHBOARD_PATH);
  const actionableIndex = dashboard.indexOf('data-dashboard-region="actionable-queue"');
  const liveIndex = dashboard.indexOf('data-dashboard-region="live-today"');
  const secondaryIndex = dashboard.indexOf('data-dashboard-region="secondary-summaries"');
  const primaryMetrics = dashboard.match(/data-primary-metric="true"/g) ?? [];

  expect(actionableIndex).toBeGreaterThanOrEqual(0);
  expect(liveIndex).toBeGreaterThan(actionableIndex);
  expect(secondaryIndex).toBeGreaterThan(liveIndex);
  expect(primaryMetrics.length).toBeGreaterThanOrEqual(2);
  expect(primaryMetrics.length).toBeLessThanOrEqual(4);
});

for (const [label, relativePath] of [
  ["point approvals", POINT_PATH],
  ["promo approvals", PROMO_PATH],
  ["session corrections", CORRECTIONS_PATH],
] as const) {
  test(`TC-ADM-DESIGN-03-B: ${label} has one compact toolbar and a table-primary surface`, () => {
    const toolbars = jsxElementsWithAttribute(relativePath, "data-ui", "operations-toolbar");
    const tables = jsxElementsWithAttribute(relativePath, "data-ui", "operations-table");

    expect(toolbars).toHaveLength(1);
    expect(tables).toHaveLength(1);
    expect(toolbars[0].getText()).toContain("flex");
    expect(toolbars[0].getText()).toContain("flex-wrap");
    expect(toolbars[0].getText()).not.toMatch(/grid-cols-\d|grid-cols-\[/);
    expect(tables[0].getText()).toContain("<DataTable");
  });
}

test("TC-ADM-DESIGN-03-C: operations pages avoid nested cards and expose h2 sections after h1", () => {
  for (const relativePath of [DASHBOARD_PATH, POINT_PATH, PROMO_PATH, CORRECTIONS_PATH]) {
    const source = sourceText(relativePath);
    const pageHeaderIndex = source.indexOf("<PageHeader");
    const sectionHeaderIndex = source.indexOf("<SectionHeader");

    expect(source, relativePath).not.toMatch(/<Card\b/);
    expect(pageHeaderIndex, relativePath).toBeGreaterThanOrEqual(0);
    expect(sectionHeaderIndex, relativePath).toBeGreaterThan(pageHeaderIndex);
  }
});

test("TC-ADM-DESIGN-03-D: status/action labels are explicit and small copy uses AA console tokens", () => {
  for (const relativePath of [DASHBOARD_PATH, POINT_PATH, PROMO_PATH, CORRECTIONS_PATH]) {
    const source = sourceText(relativePath);
    expect(source, relativePath).not.toContain("text-[#6B7280]");
    expect(source, relativePath).not.toContain("text-[#4B5563]");
    expect(source, relativePath).not.toContain("text-[#F87171]");
    expect(source, relativePath).toContain("var(--admin-text-muted)");
  }

  const approvalSources = [sourceText(POINT_PATH), sourceText(PROMO_PATH)].join("\n");
  for (const label of ["承認待ち", "承認済", "却下", "承認"]) {
    expect(approvalSources).toContain(label);
  }
});

test("TC-ADM-DASH-04-A: dense point detail headers retain one-line semantic sizing", () => {
  const dashboard = sourceText(DASHBOARD_PATH);
  const table = sourceText("src/components/ui/table.tsx");
  const styles = sourceText("src/app/globals.css");

  for (const label of ["付与予定", "現在残高", "プロモ参加期限", "作成日時", "反映予定", "操作"]) {
    expect(dashboard).toContain(`<TH${label === "付与予定" || label === "現在残高" || label === "操作" ? ' className="text-right"' : ""}>${label}</TH>`);
  }
  expect(table).toContain('"text-left px-3 h-11 font-bold text-[#E5E7EB] whitespace-nowrap');
  expect(styles).toContain("word-break: keep-all");
  expect(styles).toContain('[data-column-kind="datetime"]');
  expect(styles).toContain('[data-column-kind="amount"]');
});

test("TC-ADM-DASH-04-B: wide modal overflow remains local to the table wrapper", () => {
  const dashboard = sourceText(DASHBOARD_PATH);
  const table = sourceText("src/components/ui/table.tsx");
  const modal = sourceText("src/components/ui/modal.tsx");

  expect(dashboard).toContain("wideScrollable={showPromotionDetails}");
  expect(dashboard).toContain('"point-detail-table--promotion"');
  expect(table).toContain('wideScrollable && "data-table-shell--wide"');
  expect(table).toContain('role={wideScrollable ? "region" : undefined}');
  expect(modal).toContain("overflow-x-hidden overflow-y-auto");
});

test("TC-ADM-DASH-04-C: 375/412 mode uses labeled responsive cards", () => {
  const table = sourceText("src/components/ui/table.tsx");
  const styles = sourceText("src/app/globals.css");

  expect(table).toContain('"data-label": headerLabels[index] ?? ""');
  expect(styles).toContain(".data-table-responsive tbody tr");
  expect(styles).toContain(".data-table-responsive tbody td::before");
  expect(styles).toContain("content: attr(data-label)");
  expect(styles).toContain(".data-table-responsive--wide");
});

test("approval Modal call-sites lock every dismissal path and point rejection releases in finally", async () => {
  const dashboard = sourceText(DASHBOARD_PATH);
  const point = sourceText(POINT_PATH);
  const promo = sourceText(PROMO_PATH);
  const corrections = sourceText(CORRECTIONS_PATH);
  const modal = sourceText("src/components/ui/modal.tsx");
  const pointReject = namedFunctionText(POINT_PATH, "handleRejectSubmit");
  const promoReject = namedFunctionText(PROMO_PATH, "submitReject");

  expect(dashboard).toContain("closeDisabled={isApproving}");
  expect(point).toContain("closeDisabled={isPending}");
  expect(pointReject).toContain("if (isPending) return");
  expect(pointReject).toContain("finally");
  expect(pointReject).toContain("setIsPending(false)");
  expect(promo).toContain("closeDisabled={isRejectPending}");
  expect(promoReject).toContain("if (isRejectPending) return");
  expect(promoReject).toContain("finally");
  expect(promoReject).toContain("setIsRejectPending(false)");
  expect(corrections.match(/closeDisabled=\{isPending\}/g) ?? []).toHaveLength(2);

  expect(modal).toContain('aria-busy={closeDisabled ? "true" : undefined}');
  expect(modal).toContain("event.target === event.currentTarget && !closeDisabled");
  expect(modal).toContain("disabled={closeDisabled}");
  expect(isDialogDismissKey("Escape", false)).toBe(false);
  expect(isDialogDismissKey("Escape", true)).toBe(true);

  const controller = createConfirmActionController(() => undefined);
  await expect(controller.run(false, async () => {
    throw new Error("request failed");
  })).rejects.toThrow("request failed");
  expect(controller.isPending()).toBe(false);
  await expect(controller.run(false, () => undefined)).resolves.toBe(true);
});

test("regression contracts keep settled dashboard loads, authoritative refresh, paging/polling, and promo single-flight", () => {
  const dashboard = sourceText(DASHBOARD_PATH);
  const point = sourceText(POINT_PATH);
  const promo = sourceText(PROMO_PATH);

  expect(dashboard).toContain("DASHBOARD_SOURCE_KEYS");
  expect(dashboard).toContain("loadDashboardData");
  expect(dashboard).toContain("approveAndRefreshDashboard");
  expect(dashboard).toContain("getAdminPointSummary");
  expect(point).toContain("createAdminPointPollingController");
  expect(point).toContain("getAdminPointEntries({ filter, page, pageSize })");
  expect(point.match(/refreshAfterMutation\(\)/g) ?? []).toHaveLength(3);
  expect(promo).toContain("createPromoApprovalSingleFlight");
  expect(promo).toContain("approvalController.isInFlight(row.id)");
});
