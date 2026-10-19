import { afterEach, beforeEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(), findRequest: vi.fn(), transaction: vi.fn(), lock: vi.fn(),
  updateRequest: vi.fn(), updateSession: vi.fn(), createLedger: vi.fn(),
}));
vi.mock("@/lib/auth/require-role", () => ({
  requireAdmin: mocks.requireAdmin, requireAuth: vi.fn(), requireRole: vi.fn(),
  requireShopContext: vi.fn(), requireShopStaff: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ db: {
  sessionEvent: { findFirst: mocks.findRequest },
  $transaction: mocks.transaction,
} }));
vi.mock("@/lib/points/balance", () => ({ lockPlayerBalance: mocks.lock, calculatePlayerBalance: vi.fn() }));

import { rejectSessionCorrectionRequest } from "./sessions";

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-19T08:00:00Z"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.requireAdmin.mockResolvedValue({ id: "admin-1", role: "admin" });
  mocks.findRequest.mockResolvedValue({ sessionId: "session-1", session: { playerId: "player-1" } });
  mocks.updateRequest.mockResolvedValue({ count: 1 });
  mocks.transaction.mockImplementation(async (run) => run({
    sessionEvent: { updateMany: mocks.updateRequest },
    session: { update: mocks.updateSession },
    pointLedgerEntry: { create: mocks.createLedger },
  }));
});

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

test("申請を却下済みに変更して管理者・日時を残し、稼働やポイントを更新しない", async () => {
  expect(await rejectSessionCorrectionRequest("request-1")).toEqual({ success: true, data: undefined });
  expect(mocks.findRequest).toHaveBeenCalledWith({
    where: { id: "request-1", eventType: "end_request" },
    select: { sessionId: true, session: { select: { playerId: true } } },
  });
  expect(mocks.updateRequest).toHaveBeenCalledWith({
    where: { id: "request-1", sessionId: "session-1", eventType: "end_request" },
    data: { eventType: "end_request_rejected", editedByActorType: "admin", editedByActorId: "admin-1", editedAt: new Date() },
  });
  expect(mocks.lock.mock.invocationCallOrder[0]).toBeLessThan(mocks.updateRequest.mock.invocationCallOrder[0]);
  expect(mocks.updateSession).not.toHaveBeenCalled();
  expect(mocks.createLedger).not.toHaveBeenCalled();
});

test.each(["", "   ", "x".repeat(192)])("不正な申請IDを受け付けない: %s", async (id) => {
  expect(await rejectSessionCorrectionRequest(id)).toEqual({ success: false, error: "申請を選択してください" });
  expect(mocks.transaction).not.toHaveBeenCalled();
  expect(mocks.findRequest).not.toHaveBeenCalled();
});

test("承認・却下済みの申請は更新しない", async () => {
  mocks.findRequest.mockResolvedValue(null);
  expect(await rejectSessionCorrectionRequest("request-1")).toEqual({ success: false, error: "申請はすでに処理済みか、見つかりません" });
  expect(mocks.transaction).not.toHaveBeenCalled();
});

test("取得後に承認済みになった申請を上書きしない", async () => {
  mocks.updateRequest.mockResolvedValue({ count: 0 });
  expect(await rejectSessionCorrectionRequest("request-1")).toEqual({ success: false, error: "申請はすでに処理済みです" });
  expect(mocks.updateSession).not.toHaveBeenCalled();
  expect(mocks.createLedger).not.toHaveBeenCalled();
});

test("管理者認証に失敗した場合は申請を読み書きしない", async () => {
  mocks.requireAdmin.mockRejectedValue(new Error("private authentication failure"));
  expect(await rejectSessionCorrectionRequest("request-1")).toEqual({ success: false, error: "稼働時間修正申請の却下に失敗しました" });
  expect(mocks.findRequest).not.toHaveBeenCalled();
  expect(mocks.transaction).not.toHaveBeenCalled();
});

test("DBエラー時は内部情報を画面へ返さない", async () => {
  mocks.transaction.mockRejectedValue(new Error("private database connection"));
  expect(await rejectSessionCorrectionRequest("request-1")).toEqual({ success: false, error: "稼働時間修正申請の却下に失敗しました" });
});
