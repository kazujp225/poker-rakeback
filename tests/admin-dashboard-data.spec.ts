import { expect, test } from "@playwright/test";

import {
  approveAndRefreshDashboard,
  dashboardApiErrorStatus,
  fetchDashboardPlayers,
  loadDashboardData,
  summarizePendingPromotions,
  type DashboardLoaders,
  type DashboardSourceValues,
} from "../src/lib/admin/dashboard-data";

type TestPlayer = { id: string };
type TestPromo = {
  id: string;
  playerId: string;
  adminStatus: "pending" | "approved" | "rejected";
};

type TestSources = DashboardSourceValues<{
  players: TestPlayer[];
  promos: { records: TestPromo[]; promotions: Array<{ id: string }> };
  points: Array<{ id: string }>;
  purchases: Array<{ id: string }>;
  sessions: Array<{ id: string }>;
  "session-corrections": Array<{ id: string }>;
}>;

const INITIAL_VALUES: TestSources = {
  players: [{ id: "player-old" }],
  promos: { records: [], promotions: [] },
  points: [],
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
    points: async () => [],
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
        points: async () => [{ id: "point-fresh" }],
      }),
      INITIAL_VALUES,
    );

    expect(state.status).toBe("partial");
    expect(state.errors).toEqual(["players"]);
    expect(state.values.players).toEqual([{ id: "player-old" }]);
    expect(state.values.points).toEqual([{ id: "point-fresh" }]);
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
          makeLoaders({ points: async () => [...points] }),
          INITIAL_VALUES,
        ),
    );

    expect(approvalCount).toBe(1);
    expect(outcome.approved).toBe(true);
    expect(outcome.refresh?.values.points).toEqual([{ id: "point-2" }]);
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
});
