import { beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(), requireRole: vi.fn(), requireAdmin: vi.fn(), requireShopStaff: vi.fn(),
  staff: vi.fn(), admin: vi.fn(), purchase: vi.fn(), receipt: vi.fn(), refund: vi.fn(), transaction: vi.fn(),
}));
vi.mock("@/lib/auth/require-role", () => ({
  requireAuth: mocks.requireAuth, requireRole: mocks.requireRole, requireAdmin: mocks.requireAdmin,
  requireShopStaff: mocks.requireShopStaff, requirePlayer: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ db: {
  shopStaff: { findFirst: mocks.staff },
  pointPurchase: { findUnique: mocks.receipt },
  pointLedgerEntry: { findUnique: mocks.refund },
  $transaction: mocks.transaction,
} }));
vi.mock("./points", () => ({ getPlayerBalance: vi.fn() }));
vi.mock("@/lib/points/balance", () => ({ calculatePlayerBalance: vi.fn(), lockPlayerBalance: vi.fn() }));

import { voidPointPurchase } from "./point-payments";

const input = { purchaseId: "purchase-1", reason: "二重会計の確認" };
const staff = { id: "staff-1", role: "shop_staff", scopeId: "room-1" };
const purchase = { id: "purchase-1", playerId: "player-1", roomId: "room-2", status: "voided", pointsUsed: 100, purchasedAt: new Date() };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireAuth.mockResolvedValue(staff);
  mocks.requireRole.mockResolvedValue(staff);
  mocks.requireShopStaff.mockResolvedValue(staff);
  mocks.staff.mockResolvedValue({ id: staff.id, roomId: staff.scopeId });
  mocks.admin.mockResolvedValue({ id: "admin-1" });
  mocks.purchase.mockResolvedValue(purchase);
  mocks.receipt.mockResolvedValue({ ...purchase, voidedAt: new Date(), ledger: [{ pointsDelta: 100, balanceAfter: 500, effectiveAt: new Date() }] });
  mocks.refund.mockResolvedValue({ relatedPurchaseId: purchase.id, entryType: "purchase_refund", status: "applied", pointsDelta: 100 });
  mocks.transaction.mockImplementation(async (operation: (tx: unknown) => unknown) => operation({
    pointPurchase: { findUnique: mocks.purchase }, admin: { findFirst: mocks.admin },
  }));
});

describe("決済取消の再送と復旧時の権限", () => {
  test("他店舗の取消済み決済を再送しても返金額・残高を取得できない", async () => {
    const result = await voidPointPurchase(input);
    expect(result.success).toBe(false);
    expect(result).not.toHaveProperty("data");
  });

  test("競合が続いた後の復旧でも他店舗の取消結果を取得できない", async () => {
    mocks.transaction.mockRejectedValue(Object.assign(new Error("serialization failure"), { code: "P2034" }));
    const result = await voidPointPurchase(input);
    expect(result.success).toBe(false);
    expect(result).not.toHaveProperty("data");
  });

  test("無効になった管理者は取消済み結果も取得できない", async () => {
    mocks.requireAuth.mockResolvedValue({ id: "admin-1", role: "admin" });
    mocks.requireRole.mockRejectedValue(new Error("管理者アカウントが無効です"));
    mocks.admin.mockResolvedValue(null);
    await expect(voidPointPurchase(input)).rejects.toThrow("管理者アカウントが無効です");
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  test("自店舗の取消済み決済の再送は同じ結果を返し、返金を重複させない", async () => {
    mocks.purchase.mockResolvedValue({ ...purchase, roomId: staff.scopeId });
    mocks.receipt.mockResolvedValue({ ...purchase, roomId: staff.scopeId, ledger: [{ pointsDelta: 100, balanceAfter: 500, effectiveAt: new Date() }] });
    const result = await voidPointPurchase(input);
    expect(result).toMatchObject({ success: true, data: { purchaseId: purchase.id, refundedPoints: 100, balanceAfter: 500 } });
  });
});


test("競合後の復旧は期限切れの0pt返金も成功済みとして扱う", async () => {
  mocks.transaction.mockRejectedValue(Object.assign(new Error("serialization failure"), { code: "P2034" }));
  mocks.refund.mockResolvedValue({ relatedPurchaseId: purchase.id, entryType: "purchase_refund", status: "applied", pointsDelta: 0 });
  mocks.receipt.mockResolvedValue({ ...purchase, roomId: staff.scopeId, ledger: [{ pointsDelta: 0, balanceAfter: 0, effectiveAt: new Date() }] });
  const result = await voidPointPurchase(input);
  expect(result).toMatchObject({ success: true, data: { refundedPoints: 0, balanceAfter: 0 } });
});

test("権限エラーを成功済み返金の復旧処理で上書きしない", async () => {
  mocks.transaction.mockRejectedValue(new Error("自店舗の決済のみ取り消せます"));
  const result = await voidPointPurchase(input);
  expect(result.success).toBe(false);
  expect(mocks.refund).not.toHaveBeenCalled();
  expect(mocks.receipt).not.toHaveBeenCalled();
});
