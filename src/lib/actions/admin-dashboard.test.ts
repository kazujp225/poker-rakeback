import { beforeEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  getAdminPointEntries: vi.fn(),
  getAdminPointSummary: vi.fn(),
  getAdminSessionBuyins: vi.fn(),
  getAdminTodayPurchases: vi.fn(),
  getAdminActiveSessions: vi.fn(),
  getPendingSessionCorrectionRequests: vi.fn(),
}));

vi.mock("@/lib/auth/require-role", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("@/lib/actions/points", () => ({
  getAdminPointEntries: mocks.getAdminPointEntries,
  getAdminPointSummary: mocks.getAdminPointSummary,
}));
vi.mock("@/lib/actions/point-payments", () => ({
  getAdminTodayPurchases: mocks.getAdminTodayPurchases,
}));
vi.mock("@/lib/actions/sessions", () => ({
  getAdminSessionBuyins: mocks.getAdminSessionBuyins,
  getAdminActiveSessions: mocks.getAdminActiveSessions,
  getPendingSessionCorrectionRequests: mocks.getPendingSessionCorrectionRequests,
}));

import { getAdminDashboardBundle } from "./admin-dashboard";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireAdmin.mockResolvedValue({ role: "admin" });
  mocks.getAdminPointEntries.mockResolvedValue({ items: [{ id: "grant-1" }] });
  mocks.getAdminPointSummary.mockResolvedValue({ pendingCount: 70, todayPendingPoints: 500 });
  mocks.getAdminSessionBuyins.mockResolvedValue([]);
  mocks.getAdminTodayPurchases.mockResolvedValue([]);
  mocks.getAdminActiveSessions.mockResolvedValue([]);
  mocks.getPendingSessionCorrectionRequests.mockResolvedValue([]);
});

test("承認待ちバイインだけを一覧と全件集計へ加え、0ptや設定未確定の申請も残す", async () => {
  const pending = [
    { id: "pending-1", status: "pending", points: 400 },
    { id: "pending-zero", status: "pending", points: 0 },
    { id: "pending-unconfigured", status: "pending", points: null },
  ];
  mocks.getAdminSessionBuyins.mockResolvedValue([
    ...pending,
    { id: "approved", status: "approved", points: 400 },
    { id: "rejected", status: "rejected", points: 0 },
  ]);

  const bundle = await getAdminDashboardBundle();

  expect(mocks.getAdminSessionBuyins).toHaveBeenCalledWith({ pendingOnly: true });

  expect(bundle.points).toEqual({
    ok: true,
    value: {
      entries: [{ id: "grant-1" }],
      buyins: pending,
      summary: { pendingCount: 73, todayPendingPoints: 500 },
    },
  });
});

test("バイインがない場合は既存の件数と一覧を維持する", async () => {
  const bundle = await getAdminDashboardBundle();
  expect(bundle.points).toEqual({
    ok: true,
    value: {
      entries: [{ id: "grant-1" }],
      buyins: [],
      summary: { pendingCount: 70, todayPendingPoints: 500 },
    },
  });
});

test("バイインの取得失敗を0件として扱わず、ポイントソースの取得失敗を返す", async () => {
  const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.getAdminSessionBuyins.mockRejectedValue(new Error("unavailable"));
  try {
    const bundle = await getAdminDashboardBundle();
    expect(bundle.points).toEqual({ ok: false });
    expect(bundle.sessions).toEqual({ ok: true, value: [] });
  } finally {
    errorLog.mockRestore();
  }
});

test("管理者認証に失敗した場合は申請を取得しない", async () => {
  mocks.requireAdmin.mockRejectedValue(new Error("forbidden"));
  await expect(getAdminDashboardBundle()).rejects.toThrow("forbidden");
  expect(mocks.getAdminSessionBuyins).not.toHaveBeenCalled();
  expect(mocks.getAdminPointEntries).not.toHaveBeenCalled();
});
