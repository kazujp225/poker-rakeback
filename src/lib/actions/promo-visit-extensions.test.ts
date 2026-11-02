import { afterEach, beforeEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  player: vi.fn(), admin: vi.fn(), transaction: vi.fn(), lock: vi.fn(),
  findApplication: vi.fn(), findPending: vi.fn(), create: vi.fn(),
  findRequest: vi.fn(), updateApplication: vi.fn(), updateRequest: vi.fn(),
}));
vi.mock("@/lib/auth/require-role", () => ({ requirePlayer: mocks.player, requireAdmin: mocks.admin }));
vi.mock("@/lib/db", () => ({ db: { $transaction: mocks.transaction } }));
import { requestMyVisitExtension, reviewVisitExtension, reviewVisitExtensions } from "./promo-visit-extensions";

const application = { id: "app-1", playerId: "player-1", adminStatus: "approved", visitStartDate: "2026-10-01", visitEndDate: "2026-10-23", promotion: { status: "active" } };
const request = { id: "request-1", promoApplicationId: "app-1", originalEndDate: "2026-10-23", requestedEndDate: "2026-11-01", status: "pending", promoApplication: application };

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-19T08:00:00Z"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.player.mockResolvedValue({ id: "player-1", role: "player" });
  mocks.admin.mockResolvedValue({ id: "admin-1", role: "admin" });
  mocks.findApplication.mockResolvedValue(application);
  mocks.findPending.mockResolvedValue(null);
  mocks.findRequest.mockImplementation(async (args) => args.select ? { promoApplicationId: "app-1" } : request);
  mocks.updateApplication.mockResolvedValue({ count: 1 });
  mocks.updateRequest.mockResolvedValue({ count: 1 });
  mocks.transaction.mockImplementation(async (run) => run({
    $queryRaw: mocks.lock,
    promoApplication: { findFirst: mocks.findApplication, updateMany: mocks.updateApplication },
    promoVisitExtensionRequest: { findFirst: mocks.findPending, findUnique: mocks.findRequest, create: mocks.create, updateMany: mocks.updateRequest },
  }));
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

test("本人の承認済み申込に延長申請を作り、承認前の訪問期間は変更しない", async () => {
  expect(await requestMyVisitExtension({ applicationId: "app-1", requestedEndDate: "2026-11-01", reason: "滞在延長" })).toEqual({ success: true, data: undefined });
  expect(mocks.findApplication).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "app-1", playerId: "player-1", adminStatus: "approved" } }));
  expect(mocks.create).toHaveBeenCalledWith({ data: { promoApplicationId: "app-1", originalEndDate: "2026-10-23", requestedEndDate: "2026-11-01", reason: "滞在延長" } });
  expect(mocks.updateApplication).not.toHaveBeenCalled();
});

test("本人以外や承認前の申込は変更できない", async () => {
  mocks.findApplication.mockResolvedValue(null);
  expect((await requestMyVisitExtension({ applicationId: "other", requestedEndDate: "2026-11-01" })).success).toBe(false);
  expect(mocks.create).not.toHaveBeenCalled();
});

test("確認中の延長申請を重複登録しない", async () => {
  mocks.findPending.mockResolvedValue(request);
  expect(await requestMyVisitExtension({ applicationId: "app-1", requestedEndDate: "2026-11-01" })).toEqual({ success: false, error: "この特典の延長申請は確認中です" });
  expect(mocks.create).not.toHaveBeenCalled();
});

test.each(["2026-02-30", "2026-10-23", "2026-10-20", "2027-02-01"])("無効な延長日%sは登録しない", async (requestedEndDate) => {
  expect((await requestMyVisitExtension({ applicationId: "app-1", requestedEndDate })).success).toBe(false);
  expect(mocks.create).not.toHaveBeenCalled();
});

test("承認時だけ終了日を更新し、開始日・店舗承認・ポイントを操作しない", async () => {
  expect(await reviewVisitExtension({ requestId: "request-1", decision: "approved" })).toEqual({ success: true, data: undefined });
  expect(mocks.updateApplication).toHaveBeenCalledWith({ where: { id: "app-1", adminStatus: "approved", visitEndDate: "2026-10-23" }, data: { visitEndDate: "2026-11-01" } });
  expect(mocks.updateRequest).toHaveBeenCalledWith({ where: { id: "request-1", status: "pending" }, data: { status: "approved", reviewedByAdminId: "admin-1", reviewedAt: new Date(), rejectReason: null } });
  expect(mocks.lock.mock.invocationCallOrder[0]).toBeLessThan(mocks.updateApplication.mock.invocationCallOrder[0]);
});

test("却下は訪問期間を変更せず、理由を残す", async () => {
  expect((await reviewVisitExtension({ requestId: "request-1", decision: "rejected", reason: "確認が必要" })).success).toBe(true);
  expect(mocks.updateApplication).not.toHaveBeenCalled();
  expect(mocks.updateRequest).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "rejected", rejectReason: "確認が必要" }) }));
});

test("申請後に期間が変わった場合は上書きしない", async () => {
  mocks.findRequest.mockImplementation(async (args) => args.select ? { promoApplicationId: "app-1" } : { ...request, promoApplication: { ...application, visitEndDate: "2026-10-25" } });
  expect((await reviewVisitExtension({ requestId: "request-1", decision: "approved" })).success).toBe(false);
  expect(mocks.updateApplication).not.toHaveBeenCalled();
});

test("審査済み申請を再処理しない", async () => {
  mocks.findRequest.mockImplementation(async (args) => args.select ? { promoApplicationId: "app-1" } : { ...request, status: "approved" });
  expect((await reviewVisitExtension({ requestId: "request-1", decision: "approved" })).success).toBe(false);
  expect(mocks.updateApplication).not.toHaveBeenCalled();
  expect(mocks.updateRequest).not.toHaveBeenCalled();
});

test("認証失敗とDB内部エラーを安全に返す", async () => {
  mocks.player.mockRejectedValue(new Error("private auth details"));
  expect(await requestMyVisitExtension({ applicationId: "app-1", requestedEndDate: "2026-11-01" })).toEqual({ success: false, error: "訪問予定の延長申請に失敗しました" });
  expect(mocks.transaction).not.toHaveBeenCalled();
  mocks.transaction.mockRejectedValue(new Error("private database host"));
  expect(await reviewVisitExtension({ requestId: "request-1", decision: "approved" })).toEqual({ success: false, error: "延長申請の審査に失敗しました" });
});

test("一括審査は成功分と処理済みの失敗分を分け、重複IDを1回だけ処理する", async () => {
  mocks.findRequest.mockImplementation(async (args) => args.select ? { promoApplicationId: "app-1" } : {
    ...request, id: args.where.id, status: args.where.id === "done" ? "approved" : "pending",
  });
  const result = await reviewVisitExtensions({ requestIds: ["first", "done", "first"], decision: "rejected", reason: "要確認" });
  expect(result).toEqual({ processedIds: ["first"], failed: [{ id: "done", error: "この延長申請はすでに処理済みです" }] });
  expect(mocks.updateRequest).toHaveBeenCalledTimes(1);
  expect(mocks.updateApplication).not.toHaveBeenCalled();
});

test("一括審査の26件要求は更新前に拒否する", async () => {
  await expect(reviewVisitExtensions({ requestIds: Array.from({ length: 26 }, (_, index) => String(index)), decision: "approved" })).rejects.toThrow();
  expect(mocks.transaction).not.toHaveBeenCalled();
});

// 15:30 UTC は日本では 10/24 00:30、マニラではまだ 10/23 23:30。
// 訪問期間は訪問国の暦日なので、マニラ訪問なら最終日当日として延長を受け付ける。
test("延長の「今日」は日本時間ではなく申込の訪問国の日付で判定する", async () => {
  vi.setSystemTime(new Date("2026-10-23T15:30:00Z"));
  mocks.findApplication.mockResolvedValue({ ...application, country: { timezone: "Asia/Manila" } });
  expect(await requestMyVisitExtension({ applicationId: "app-1", requestedEndDate: "2026-11-01" })).toEqual({ success: true, data: undefined });
  expect(mocks.findApplication).toHaveBeenCalledWith(expect.objectContaining({ include: expect.objectContaining({ country: { select: { timezone: true } } }) }));

  mocks.create.mockClear();
  mocks.findApplication.mockResolvedValue({ ...application, country: { timezone: "Asia/Tokyo" } });
  expect(await requestMyVisitExtension({ applicationId: "app-1", requestedEndDate: "2026-11-01" })).toEqual({ success: false, error: "訪問期間が終了する前に延長を申請してください" });
  expect(mocks.create).not.toHaveBeenCalled();
});

test("延長の承認も訪問国の日付で今日を判定する", async () => {
  // 10/31 15:30 UTC: 日本は 11/01、マニラはまだ 10/31。延長後の終了日 10/31 はマニラでは今日。
  vi.setSystemTime(new Date("2026-10-31T15:30:00Z"));
  const manilaRequest = { ...request, requestedEndDate: "2026-10-31", promoApplication: { ...application, country: { timezone: "Asia/Manila" } } };
  mocks.findRequest.mockImplementation(async (args) => args.select ? { promoApplicationId: "app-1" } : manilaRequest);
  expect(await reviewVisitExtension({ requestId: "request-1", decision: "approved" })).toEqual({ success: true, data: undefined });

  mocks.updateApplication.mockClear();
  const tokyoRequest = { ...manilaRequest, promoApplication: { ...application, country: { timezone: "Asia/Tokyo" } } };
  mocks.findRequest.mockImplementation(async (args) => args.select ? { promoApplicationId: "app-1" } : tokyoRequest);
  expect((await reviewVisitExtension({ requestId: "request-1", decision: "approved" })).success).toBe(false);
  expect(mocks.updateApplication).not.toHaveBeenCalled();
});
