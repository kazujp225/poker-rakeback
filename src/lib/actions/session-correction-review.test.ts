import { beforeEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({ admin: vi.fn(), approve: vi.fn(), reject: vi.fn() }));
vi.mock("@/lib/auth/require-role", () => ({ requireAdmin: mocks.admin }));
vi.mock("@/lib/actions/sessions", () => ({
  approveSessionCorrectionRequest: mocks.approve,
  rejectSessionCorrectionRequest: mocks.reject,
}));
import { reviewSessionCorrectionRequests } from "./session-correction-review";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.admin.mockResolvedValue({ role: "admin" });
  mocks.approve.mockResolvedValue({ success: true, data: { sessionId: "session" } });
  mocks.reject.mockResolvedValue({ success: true, data: undefined });
});

test.each(["approved", "rejected"] as const)("選択した申請だけをまとめて%sする", async (decision) => {
  const result = await reviewSessionCorrectionRequests(["first", "second"], decision);
  expect(result).toEqual({ processedIds: ["first", "second"], failed: [] });
  const called = decision === "approved" ? mocks.approve : mocks.reject;
  const unused = decision === "approved" ? mocks.reject : mocks.approve;
  expect(called).toHaveBeenCalledTimes(2);
  expect(called).toHaveBeenNthCalledWith(1, "first");
  expect(called).toHaveBeenNthCalledWith(2, "second");
  expect(unused).not.toHaveBeenCalled();
});

test("個別調整が必要な申請の承認条件を回避せず、失敗分だけ残す", async () => {
  mocks.approve.mockResolvedValueOnce({ success: false, error: "プロモミッション進捗があるため個別調整が必要です" });
  const result = await reviewSessionCorrectionRequests(["manual", "normal"], "approved");
  expect(result.processedIds).toEqual(["normal"]);
  expect(result.failed).toEqual([{ id: "manual", error: "プロモミッション進捗があるため個別調整が必要です" }]);
  expect(mocks.approve).toHaveBeenNthCalledWith(1, "manual");
});

test("1件の通信失敗で残りの処理を止めず、内部情報を返さない", async () => {
  mocks.reject.mockRejectedValueOnce(new Error("private database endpoint"));
  const result = await reviewSessionCorrectionRequests(["bad", "good"], "rejected");
  expect(result.processedIds).toEqual(["good"]);
  expect(result.failed).toEqual([{ id: "bad", error: "申請を処理できませんでした。一覧を再取得して確認してください" }]);
});

test("重複した申請を二重に処理しない", async () => {
  expect((await reviewSessionCorrectionRequests(["same", "same"], "rejected")).processedIds).toEqual(["same"]);
  expect(mocks.reject).toHaveBeenCalledTimes(1);
});

test.each([{ ids: [] }, { ids: Array.from({ length: 26 }, (_, index) => String(index)) }])("空または上限超過を更新前に拒否する", async ({ ids }) => {
  await expect(reviewSessionCorrectionRequests(ids, "approved")).rejects.toThrow();
  expect(mocks.approve).not.toHaveBeenCalled();
  expect(mocks.reject).not.toHaveBeenCalled();
});

test("認可に失敗した場合はどの申請も処理しない", async () => {
  mocks.admin.mockRejectedValue(new Error("forbidden"));
  await expect(reviewSessionCorrectionRequests(["first"], "approved")).rejects.toThrow("forbidden");
  expect(mocks.approve).not.toHaveBeenCalled();
  expect(mocks.reject).not.toHaveBeenCalled();
});
