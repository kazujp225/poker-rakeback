import { beforeEach, expect, test, vi } from "vitest";
const mocks = vi.hoisted(() => ({ admin: vi.fn(), approve: vi.fn(), reject: vi.fn() }));
vi.mock("@/lib/auth/require-role", () => ({ requireAdmin: mocks.admin }));
vi.mock("@/lib/actions/promo-applications", () => ({ approvePromoApplication: mocks.approve, rejectPromoApplication: mocks.reject }));
import { reviewPromoApplications } from "./promo-application-review";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.admin.mockResolvedValue({ role: "admin" });
  mocks.approve.mockResolvedValue({ success: true, data: undefined });
  mocks.reject.mockResolvedValue({ success: true, data: undefined });
});

test("重複を除いて選択した申込を承認する", async () => {
  expect(await reviewPromoApplications({ applicationIds: ["a", "b", "a"], decision: "approved" })).toEqual({ processedIds: ["a", "b"], failed: [] });
  expect(mocks.approve).toHaveBeenCalledTimes(2);
  expect(mocks.reject).not.toHaveBeenCalled();
});
test("一括却下の理由を選択した申込へ渡す", async () => {
  await reviewPromoApplications({ applicationIds: ["a", "b"], decision: "rejected", reason: "書類を再提出してください" });
  expect(mocks.reject).toHaveBeenNthCalledWith(1, "a", "書類を再提出してください");
  expect(mocks.reject).toHaveBeenNthCalledWith(2, "b", "書類を再提出してください");
});
test("一部失敗しても他の申込を処理し、結果を区別する", async () => {
  mocks.approve.mockResolvedValueOnce({ success: false, error: "処理済みです" });
  expect(await reviewPromoApplications({ applicationIds: ["a", "b"], decision: "approved" })).toEqual({ processedIds: ["b"], failed: [{ id: "a", error: "処理済みです" }] });
});
test("認証失敗と26件以上の要求では更新しない", async () => {
  await expect(reviewPromoApplications({ applicationIds: Array.from({ length: 26 }, (_, i) => String(i)), decision: "approved" })).rejects.toThrow();
  mocks.admin.mockRejectedValue(new Error("forbidden"));
  await expect(reviewPromoApplications({ applicationIds: ["a"], decision: "approved" })).rejects.toThrow("forbidden");
  expect(mocks.approve).not.toHaveBeenCalled();
  expect(mocks.reject).not.toHaveBeenCalled();
});
