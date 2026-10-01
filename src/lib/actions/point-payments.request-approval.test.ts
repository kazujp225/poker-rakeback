import { beforeEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  activeAdmin: vi.fn(),
  findPurchase: vi.fn(),
  updateMany: vi.fn(),
}));
vi.mock("@/lib/auth/require-role", () => ({
  requireAdmin: mocks.requireAdmin, requireRole: vi.fn(), requirePlayer: vi.fn(), requireShopStaff: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ db: {
  admin: { findFirst: mocks.activeAdmin },
  pointPurchase: { findUnique: mocks.findPurchase, updateMany: mocks.updateMany },
} }));
vi.mock("./points", () => ({ getPlayerBalance: vi.fn() }));
vi.mock("@/lib/points/balance", () => ({ calculatePlayerBalance: vi.fn(), lockPlayerBalance: vi.fn() }));

import { approvePointRequest } from "./point-payments";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAdmin.mockResolvedValue({ id: "admin-1", role: "admin" });
  mocks.activeAdmin.mockResolvedValue({ id: "admin-1" });
  mocks.findPurchase.mockResolvedValue({ id: "purchase-1", status: "requested", paymentToken: { shortCode: "48151623" } });
  mocks.updateMany.mockResolvedValue({ count: 1 });
});

test("管理者が承認すると完了になり、承認した管理者を記録して取引IDを返す", async () => {
  await expect(approvePointRequest({ purchaseId: "purchase-1" })).resolves.toEqual({
    success: true, data: { purchaseId: "purchase-1", useId: "48151623" },
  });
  expect(mocks.updateMany).toHaveBeenCalledWith({
    where: { id: "purchase-1", status: "requested" },
    data: { status: "completed", processedByStaffId: "admin-1" },
  });
});

test("承認済みの申請をもう一度承認しても、そのまま取引IDを返す", async () => {
  mocks.findPurchase.mockResolvedValue({ id: "purchase-1", status: "completed", paymentToken: { shortCode: "48151623" } });
  await expect(approvePointRequest({ purchaseId: "purchase-1" })).resolves.toMatchObject({ success: true });
  expect(mocks.updateMany).not.toHaveBeenCalled();
});

test("却下済みの申請は承認できない", async () => {
  mocks.findPurchase.mockResolvedValue({ id: "purchase-1", status: "voided", paymentToken: { shortCode: "48151623" } });
  await expect(approvePointRequest({ purchaseId: "purchase-1" })).resolves.toEqual({
    success: false, error: "この申請は却下・取消されています",
  });
});

test("管理者でなければ承認できない", async () => {
  mocks.requireAdmin.mockRejectedValue(new Error("この操作の権限がありません"));
  const result = await approvePointRequest({ purchaseId: "purchase-1" });
  expect(result.success).toBe(false);
  expect(mocks.updateMany).not.toHaveBeenCalled();
});
