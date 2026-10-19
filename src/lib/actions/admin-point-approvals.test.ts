import { beforeEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(), approvePoints: vi.fn(), reviewSessionBuyin: vi.fn(),
}));
vi.mock("@/lib/auth/require-role", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("@/lib/actions/points", () => ({ approvePoints: mocks.approvePoints, getAdminPointEntries: vi.fn() }));
vi.mock("@/lib/actions/sessions", () => ({ reviewSessionBuyin: mocks.reviewSessionBuyin, getAdminSessionBuyins: vi.fn() }));
import { approveAdminPointRequests } from "./admin-point-approvals";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireAdmin.mockResolvedValue({ role: "admin" });
  mocks.approvePoints.mockResolvedValue({ success: true, data: { approvedCount: 1 } });
  mocks.reviewSessionBuyin.mockResolvedValue({ success: true, data: undefined });
});

test("バイインと通常申請を混在選択しても、それぞれの承認処理へ元のIDを渡す", async () => {
  const result = await approveAdminPointRequests([
    { kind: "buyin", sourceId: "same-id" }, { kind: "ledger", sourceId: "same-id" },
  ]);
  expect(mocks.approvePoints).toHaveBeenCalledWith(["same-id"]);
  expect(mocks.reviewSessionBuyin).toHaveBeenCalledWith({ buyinId: "same-id", status: "approved" });
  expect(result).toEqual({ approvedCount: 2, succeeded: ["ledger:same-id", "buyin:same-id"], failed: [] });
});

test("一部の申請が失敗しても残りを処理し、成功と失敗を別々に返す", async () => {
  mocks.reviewSessionBuyin
    .mockResolvedValueOnce({ success: false, error: "設定を確認してください" })
    .mockResolvedValueOnce({ success: true, data: undefined });
  const result = await approveAdminPointRequests([
    { kind: "ledger", sourceId: "grant" },
    { kind: "buyin", sourceId: "bad" },
    { kind: "buyin", sourceId: "good" },
  ]);
  expect(result).toEqual({
    approvedCount: 2, succeeded: ["ledger:grant", "buyin:good"],
    failed: [{ key: "buyin:bad", error: "設定を確認してください" }],
  });
});

test("通常申請の例外後もバイインを処理し、失敗した種類を成功と報告しない", async () => {
  mocks.approvePoints.mockRejectedValue(new Error("connection lost"));
  const result = await approveAdminPointRequests([
    { kind: "ledger", sourceId: "grant" }, { kind: "buyin", sourceId: "buyin" },
  ]);
  expect(result.approvedCount).toBe(1);
  expect(result.succeeded).toEqual(["buyin:buyin"]);
  expect(result.failed.map((failure) => failure.key)).toEqual(["ledger:grant"]);
});

test("同じ申請が重複していても1回だけ処理する", async () => {
  await approveAdminPointRequests([{ kind: "buyin", sourceId: "one" }, { kind: "buyin", sourceId: "one" }]);
  expect(mocks.reviewSessionBuyin).toHaveBeenCalledTimes(1);
});

test("26件の選択は一切更新せずに拒否する", async () => {
  await expect(approveAdminPointRequests(Array.from({ length: 26 }, (_, i) => ({ kind: "buyin", sourceId: String(i) })))).rejects.toThrow("25件");
  expect(mocks.approvePoints).not.toHaveBeenCalled();
  expect(mocks.reviewSessionBuyin).not.toHaveBeenCalled();
});

test("管理者認証に失敗した場合は更新しない", async () => {
  mocks.requireAdmin.mockRejectedValue(new Error("forbidden"));
  await expect(approveAdminPointRequests([{ kind: "buyin", sourceId: "one" }])).rejects.toThrow("forbidden");
  expect(mocks.reviewSessionBuyin).not.toHaveBeenCalled();
});
