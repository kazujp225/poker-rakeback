import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

import {
  DASHBOARD_SOURCE_KEYS,
  approveAndRefreshDashboard,
  createDashboardLoaderController,
  dashboardApiErrorStatus,
  fetchDashboardPlayers,
  loadDashboardData,
  summarizePendingPromotions,
  type DashboardLoaders,
  type DashboardSourceValues,
} from "../src/lib/admin/dashboard-data";

const REPO_ROOT = path.resolve(process.cwd());

function parseSource(relativePath: string): ts.SourceFile {
  const absolutePath = path.join(REPO_ROOT, relativePath);
  return ts.createSourceFile(
    absolutePath,
    readFileSync(absolutePath, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    relativePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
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

function jsxTagName(node: ts.JsxOpeningLikeElement): string {
  return node.tagName.getText();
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

type TestPlayer = { id: string };
type TestPromo = {
  id: string;
  playerId: string;
  adminStatus: "pending" | "approved" | "rejected";
};
type TestPoint = { id: string };
type TestPointsSource = {
  entries: TestPoint[];
  summary: { pendingCount: number; todayPendingPoints: number };
};

type TestSources = DashboardSourceValues<{
  players: TestPlayer[];
  promos: { records: TestPromo[]; promotions: Array<{ id: string }> };
  points: TestPointsSource;
  purchases: Array<{ id: string }>;
  sessions: Array<{ id: string }>;
  "session-corrections": Array<{ id: string }>;
}>;

const INITIAL_VALUES: TestSources = {
  players: [{ id: "player-old" }],
  promos: { records: [], promotions: [] },
  points: { entries: [], summary: { pendingCount: 0, todayPendingPoints: 0 } },
  purchases: [],
  sessions: [],
  "session-corrections": [],
};

function makeLoaders(
  overrides: Partial<DashboardLoaders<TestSources>> = {},
): DashboardLoaders<TestSources> {
  return {
    players: async () => [{ id: "player-new" }],
    promos: async () => ({ records: [], promotions: [] }),
    points: async () => ({
      entries: [],
      summary: { pendingCount: 0, todayPendingPoints: 0 },
    }),
    purchases: async () => [],
    sessions: async () => [],
    "session-corrections": async () => [],
    ...overrides,
  };
}

test.describe("ADM-DASH-01 pending promotion summary", () => {
  test("TC-ADM-DASH-01-A: 2 players / 3 pending applications => 2人（3件）", () => {
    const summary = summarizePendingPromotions([
      { id: "application-1", playerId: "player-1", adminStatus: "pending" },
      { id: "application-2", playerId: "player-1", adminStatus: "pending" },
      { id: "application-3", playerId: "player-2", adminStatus: "pending" },
    ]);

    expect(summary.playerCount).toBe(2);
    expect(summary.applicationCount).toBe(3);
    expect(summary.label).toBe("2人（3件）");
    expect(summary.rows.map((row) => row.id)).toEqual([
      "application-1",
      "application-2",
      "application-3",
    ]);
  });

  test("TC-ADM-DASH-01-B: zero pending => 0人（0件）", () => {
    expect(summarizePendingPromotions([])).toEqual({
      rows: [],
      playerCount: 0,
      applicationCount: 0,
      label: "0人（0件）",
    });
  });

  test("TC-ADM-DASH-01-C: approved/rejected excluded", () => {
    const summary = summarizePendingPromotions([
      { id: "application-pending", playerId: "player-1", adminStatus: "pending" },
      { id: "application-approved", playerId: "player-2", adminStatus: "approved" },
      { id: "application-rejected", playerId: "player-3", adminStatus: "rejected" },
    ]);

    expect(summary.label).toBe("1人（1件）");
    expect(summary.rows.map((row) => row.id)).toEqual(["application-pending"]);
  });
});

test.describe("ADM-DASH-02 settled dashboard loading", () => {
  test("dashboard API errors preserve 401/403 AuthError status and map unexpected failures to 500", () => {
    expect(dashboardApiErrorStatus({ name: "AuthError", statusCode: 401 })).toBe(401);
    expect(dashboardApiErrorStatus({ name: "AuthError", statusCode: 403 })).toBe(403);
    expect(dashboardApiErrorStatus({ name: "AuthError", statusCode: 418 })).toBe(500);
    expect(dashboardApiErrorStatus(new Error("database details must not escape"))).toBe(500);
  });

  test("TC-ADM-DASH-02-A: players alone fails, other settled data remains available, players is an error", async () => {
    const state = await loadDashboardData(
      makeLoaders({
        players: async () => {
          throw new Error("players unavailable");
        },
        points: async () => ({
          entries: [{ id: "point-fresh" }],
          summary: { pendingCount: 201, todayPendingPoints: 402 },
        }),
      }),
      INITIAL_VALUES,
    );

    expect(state.status).toBe("partial");
    expect(state.errors).toEqual(["players"]);
    expect(state.values.players).toEqual([{ id: "player-old" }]);
    expect(state.values.points).toEqual({
      entries: [{ id: "point-fresh" }],
      summary: { pendingCount: 201, todayPendingPoints: 402 },
    });
  });

  test("TC-ADM-DASH-02-B: retry success clears error and supplies fresh value", async () => {
    const failed = await loadDashboardData(
      makeLoaders({
        players: async () => {
          throw new Error("players unavailable");
        },
      }),
      INITIAL_VALUES,
    );
    const retried = await loadDashboardData(
      makeLoaders({ players: async () => [{ id: "player-retried" }] }),
      failed.values,
    );

    expect(retried.status).toBe("success");
    expect(retried.errors).toEqual([]);
    expect(retried.values.players).toEqual([{ id: "player-retried" }]);
  });

  test("TC-ADM-DASH-02-C: 401/403/non-ok responses are failures, never empty success", async () => {
    for (const status of [401, 403, 500]) {
      const state = await loadDashboardData(
        makeLoaders({
          players: () =>
            fetchDashboardPlayers(async () =>
              new Response(JSON.stringify({ players: [] }), {
                status,
                headers: { "content-type": "application/json" },
              }),
            ),
        }),
        INITIAL_VALUES,
      );

      expect(state.errors, `HTTP ${status}`).toEqual(["players"]);
      expect(state.values.players, `HTTP ${status}`).toEqual([{ id: "player-old" }]);
    }
  });

  test("TC-ADM-DASH-02-D: invalid players response follows the failure path", async () => {
    const state = await loadDashboardData(
      makeLoaders({
        players: () =>
          fetchDashboardPlayers(async () =>
            new Response(JSON.stringify({ players: null }), {
              status: 200,
              headers: { "content-type": "application/json" },
            }),
          ),
      }),
      INITIAL_VALUES,
    );

    expect(state.errors).toEqual(["players"]);
    expect(state.values.players).toEqual([{ id: "player-old" }]);
  });

  test("a synchronously throwing loader is isolated as one rejected source", async () => {
    const state = await loadDashboardData(
      makeLoaders({
        players: () => {
          throw new Error("synchronous server action failure");
        },
        points: async () => ({
          entries: [{ id: "point-still-available" }],
          summary: { pendingCount: 1, todayPendingPoints: 10 },
        }),
      }),
      INITIAL_VALUES,
    );

    expect(state.status).toBe("partial");
    expect(state.errors).toEqual(["players"]);
    expect(state.values.players).toEqual([{ id: "player-old" }]);
    expect(state.values.points.entries).toEqual([{ id: "point-still-available" }]);
  });

  test("all six source failures produce total failure while retaining prior values", async () => {
    const reject = async () => {
      throw new Error("unavailable");
    };
    const state = await loadDashboardData(
      {
        players: reject,
        promos: reject,
        points: reject,
        purchases: reject,
        sessions: reject,
        "session-corrections": reject,
      },
      INITIAL_VALUES,
    );

    expect(state.status).toBe("failure");
    expect(state.errors).toEqual([...DASHBOARD_SOURCE_KEYS]);
    expect(state.values).toEqual(INITIAL_VALUES);
  });

  test("malformed JSON is a source failure and never empty success", async () => {
    const state = await loadDashboardData(
      makeLoaders({
        players: () =>
          fetchDashboardPlayers(async () =>
            new Response("{", {
              status: 200,
              headers: { "content-type": "application/json" },
            }),
          ),
      }),
      INITIAL_VALUES,
    );

    expect(state.errors).toEqual(["players"]);
    expect(state.values.players).toEqual([{ id: "player-old" }]);
  });
});

test.describe("ADM-DASH-03 approval refresh", () => {
  test("TC-ADM-DASH-03-A: promo approval executes once and refresh supplies reduced pending values", async () => {
    let approvalCount = 0;
    const events: string[] = [];
    const records: TestPromo[] = [
      { id: "application-1", playerId: "player-1", adminStatus: "pending" },
      { id: "application-2", playerId: "player-2", adminStatus: "pending" },
    ];

    const outcome = await approveAndRefreshDashboard(
      async () => {
        approvalCount += 1;
        events.push("approve");
        records[0] = { ...records[0], adminStatus: "approved" };
        return { success: true };
      },
      () => {
        events.push("refresh");
        return loadDashboardData(
          makeLoaders({ promos: async () => ({ records: [...records], promotions: [] }) }),
          INITIAL_VALUES,
        );
      },
      () => events.push("success-notice"),
    );

    expect(approvalCount).toBe(1);
    expect(events).toEqual(["approve", "success-notice", "refresh"]);
    expect(outcome.approved).toBe(true);
    expect(outcome.reloadFailed).toBe(false);
    if (!outcome.refresh) throw new Error("refresh result missing");
    expect(summarizePendingPromotions(outcome.refresh.values.promos.records).label).toBe(
      "1人（1件）",
    );
  });

  test("TC-ADM-DASH-03-B: point approval executes once and refresh supplies reduced pending values", async () => {
    let approvalCount = 0;
    const points = [{ id: "point-1" }, { id: "point-2" }];

    const outcome = await approveAndRefreshDashboard(
      async () => {
        approvalCount += 1;
        points.splice(0, 1);
        return { success: true };
      },
      () =>
        loadDashboardData(
          makeLoaders({
            points: async () => ({
              entries: [...points],
              summary: {
                pendingCount: points.length,
                todayPendingPoints: points.length * 10,
              },
            }),
          }),
          INITIAL_VALUES,
        ),
    );

    expect(approvalCount).toBe(1);
    expect(outcome.approved).toBe(true);
    expect(outcome.refresh?.values.points).toEqual({
      entries: [{ id: "point-2" }],
      summary: { pendingCount: 1, todayPendingPoints: 10 },
    });
  });

  test("TC-ADM-DASH-03-C: approval success remains success when refresh is partial and reload failure remains actionable", async () => {
    const partial = await approveAndRefreshDashboard(
      async () => ({ success: true }),
      () =>
        loadDashboardData(
          makeLoaders({
            players: async () => {
              throw new Error("players unavailable");
            },
          }),
          INITIAL_VALUES,
        ),
    );

    expect(partial.approved).toBe(true);
    expect(partial.reloadFailed).toBe(true);
    expect(partial.refresh?.errors).toEqual(["players"]);

    if (!partial.refresh) throw new Error("partial refresh result missing");
    const retried = await loadDashboardData(
      makeLoaders({ players: async () => [{ id: "player-after-retry" }] }),
      partial.refresh.values,
    );
    expect(retried.errors).toEqual([]);
    expect(retried.values.players).toEqual([{ id: "player-after-retry" }]);
  });

  test("approval remains successful when the refresh orchestration itself rejects", async () => {
    let approvals = 0;
    const outcome = await approveAndRefreshDashboard(
      async () => {
        approvals += 1;
        return { success: true };
      },
      async () => {
        throw new Error("unexpected refresh orchestration failure");
      },
    );

    expect(approvals).toBe(1);
    expect(outcome).toEqual({ approved: true, reloadFailed: true });
  });
});

test.describe("dashboard page controller", () => {
  test("retry uses one in-flight request and applies state only while mounted", async () => {
    let mounted = true;
    let attempts = 0;
    let applyCount = 0;
    let values = INITIAL_VALUES;
    const loadingChanges: boolean[] = [];
    let releaseFirst: ((state: Awaited<ReturnType<typeof loadDashboardData<TestSources>>>) => void) | undefined;
    const firstRequest = new Promise<Awaited<ReturnType<typeof loadDashboardData<TestSources>>>>(
      (resolve) => {
        releaseFirst = resolve;
      },
    );
    const freshValues: TestSources = {
      ...INITIAL_VALUES,
      players: [{ id: "player-fresh" }],
    };

    const controller = createDashboardLoaderController({
      isMounted: () => mounted,
      getValues: () => values,
      loadValues: async () => {
        attempts += 1;
        if (attempts === 1) return firstRequest;
        return { values: freshValues, errors: [], status: "success" as const };
      },
      applyState: (state) => {
        applyCount += 1;
        values = state.values;
      },
      setLoading: (loading) => loadingChanges.push(loading),
    });

    const first = controller.load();
    const overlappingRetry = controller.load();
    expect(overlappingRetry).toBe(first);
    await Promise.resolve();
    expect(attempts).toBe(1);

    mounted = false;
    releaseFirst?.({ values: freshValues, errors: [], status: "success" });
    await first;
    expect(applyCount).toBe(0);
    expect(loadingChanges).toEqual([true]);

    mounted = true;
    await controller.load();
    expect(attempts).toBe(2);
    expect(applyCount).toBe(1);
    expect(values.players).toEqual([{ id: "player-fresh" }]);
    expect(loadingChanges).toEqual([true, true, false]);
  });

  test("unexpected orchestration rejection becomes total failure and a later retry remains actionable", async () => {
    let attempts = 0;
    let values = INITIAL_VALUES;
    const applied: Array<{ status: string; errors: readonly string[] }> = [];
    const controller = createDashboardLoaderController({
      isMounted: () => true,
      getValues: () => values,
      loadValues: async () => {
        attempts += 1;
        if (attempts === 1) throw new Error("orchestration crashed");
        return {
          values: { ...values, players: [{ id: "player-after-retry" }] },
          errors: [],
          status: "success" as const,
        };
      },
      applyState: (state) => {
        values = state.values;
        applied.push({ status: state.status, errors: state.errors });
      },
      setLoading: () => undefined,
    });

    const failed = await controller.load();
    expect(failed.status).toBe("failure");
    expect(failed.errors).toEqual([...DASHBOARD_SOURCE_KEYS]);
    expect(failed.values).toEqual(INITIAL_VALUES);

    const retried = await controller.load();
    expect(retried.status).toBe("success");
    expect(retried.errors).toEqual([]);
    expect(retried.values.players).toEqual([{ id: "player-after-retry" }]);
    expect(applied).toEqual([
      { status: "failure", errors: [...DASHBOARD_SOURCE_KEYS] },
      { status: "success", errors: [] },
    ]);
  });
});

test.describe("dashboard production wiring", () => {
  test("point cards consume the aggregate while detail rows consume page entries", () => {
    const sourceText = readFileSync(
      path.join(REPO_ROOT, "src/app/(admin)/admin/dashboard/page.tsx"),
      "utf8",
    ) +
      readFileSync(
      path.join(REPO_ROOT, "src/lib/actions/admin-dashboard.ts"),
      "utf8",
    );

    expect(sourceText).toContain("getAdminPointSummary");
    expect(sourceText).toContain("entries: page.items");
    expect(sourceText).toContain("summary");
    expect(sourceText).toContain("pointSummary.todayPendingPoints");
    expect(sourceText).toContain("pointSummary.pendingCount");
    expect(sourceText).toContain("next.values.points.entries");
    expect(sourceText).toContain("next.values.points.summary");
  });

  test("page wires one pending summary to its card, detail heading, and detail rows", () => {
    const source = parseSource("src/app/(admin)/admin/dashboard/page.tsx");
    const openings = descendants(
      source,
      (node): node is ts.JsxOpeningLikeElement =>
        ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node),
    );
    const promoCard = openings.find(
      (node) =>
        jsxTagName(node) === "StatCard" &&
        jsxAttribute(node, "label")?.initializer?.getText(source) === '"プロモ 承認待ち"',
    );
    const dashboardDetail = openings.find((node) => jsxTagName(node) === "DashboardDetail");
    const modalTitles = openings
      .filter((node) => jsxTagName(node) === "Modal")
      .map((node) => jsxAttribute(node, "title")?.getText(source) ?? "");

    expect(jsxAttribute(promoCard!, "value")?.getText(source)).toContain(
      "pendingPromoSummary.label",
    );
    expect(modalTitles.some((title) => title.includes("pendingPromoSummary.label"))).toBe(true);
    expect(jsxAttribute(dashboardDetail!, "pendingPromos")?.getText(source)).toContain(
      "pendingPromos",
    );
  });

  test("page wires the tested controller, total-failure retry UI, and mounted approval guard", () => {
    const source = parseSource("src/app/(admin)/admin/dashboard/page.tsx");
    const calls = descendants(source, ts.isCallExpression);
    const functions = descendants(source, ts.isFunctionDeclaration);
    const confirmApproval = functions.find((node) => node.name?.text === "confirmApproval");
    const openings = descendants(
      source,
      (node): node is ts.JsxOpeningLikeElement =>
        ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node),
    );
    const stringLiterals = descendants(
      source,
      (node): node is ts.StringLiteral => ts.isStringLiteral(node),
    ).map((node) => node.text);
    const confirmText = confirmApproval?.getText(source) ?? "";
    const approvalAwaitIndex = confirmText.indexOf("await approveAndRefreshDashboard");
    const mountedGuardIndex = confirmText.indexOf("if (!mountedRef.current) return;", approvalAwaitIndex);
    const closeDialogIndex = confirmText.indexOf("setApprovalTarget(null)", mountedGuardIndex);

    expect(
      calls.filter((call) => call.expression.getText(source) === "createDashboardLoaderController"),
    ).toHaveLength(1);
    expect(
      calls.filter((call) => call.expression.getText(source) === "approveAndRefreshDashboard"),
    ).toHaveLength(1);
    expect(approvalAwaitIndex).toBeGreaterThanOrEqual(0);
    expect(mountedGuardIndex).toBeGreaterThan(approvalAwaitIndex);
    expect(closeDialogIndex).toBeGreaterThan(mountedGuardIndex);
    expect(confirmText).toContain("if (mountedRef.current) toast(successMessage");
    expect(confirmText).not.toContain("setPromos(");
    expect(confirmText).not.toContain("setPendingPoints(");
    expect(stringLiterals).toContain("ダッシュボードのデータを取得できませんでした");
    expect(stringLiterals).toContain("再試行");
    expect(
      openings.some(
        (node) =>
          jsxTagName(node) === "Button" &&
          jsxAttribute(node, "onClick")?.getText(source).includes("loadDashboard"),
      ),
    ).toBe(true);
  });

  for (const route of [
    {
      path: "src/app/api/players/list/route.ts",
      error: "プレイヤー一覧の取得に失敗しました",
    },
    {
      path: "src/app/api/promo/list/route.ts",
      error: "特典申込一覧の取得に失敗しました",
    },
  ]) {
    test(`${route.path} wires AuthError status mapping to a fixed JSON error`, () => {
      const source = parseSource(route.path);
      const catches = descendants(source, ts.isCatchClause);
      const catchText = catches.map((clause) => clause.getText(source)).join("\n");
      const calls = descendants(source, ts.isCallExpression);
      const imports = descendants(source, ts.isImportDeclaration)
        .map((declaration) => declaration.getText(source))
        .join("\n");

      expect(catches).toHaveLength(1);
      expect(imports).toContain('from "@/lib/admin/dashboard-data"');
      expect(imports).toContain("dashboardApiErrorStatus");
      expect(catchText).toContain(route.error);
      expect(catchText).toContain("dashboardApiErrorStatus(error)");
      expect(catchText).not.toContain("error.message");
      expect(
        calls.some(
          (call) =>
            call.expression.getText(source) === "NextResponse.json" &&
            catchText.includes(call.getText(source)),
        ),
      ).toBe(true);
    });
  }
});
