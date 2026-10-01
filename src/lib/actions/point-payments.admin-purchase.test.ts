import { beforeEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  product: vi.fn(),
  txProduct: vi.fn(),
  player: vi.fn(),
  createToken: vi.fn(),
  createPurchase: vi.fn(),
  createLedger: vi.fn(),
  purchaseLookup: vi.fn(),
  balance: vi.fn(),
}));
vi.mock("@/lib/auth/require-role", () => ({
  requireAdmin: mocks.requireAdmin, requireRole: vi.fn(), requirePlayer: vi.fn(), requireShopStaff: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ db: {
  storeProduct: { findUnique: mocks.product },
  pointPurchase: { findUnique: mocks.purchaseLookup },
  $transaction: async (operation: (tx: unknown) => unknown) => operation({
    pointPurchase: { findUnique: vi.fn(async () => null), create: mocks.createPurchase },
    player: { findUnique: mocks.player },
    storeProduct: { findUnique: mocks.txProduct, updateMany: vi.fn(async () => ({ count: 1 })) },
    paymentQrToken: { create: mocks.createToken },
    pointLedgerEntry: {
      create: mocks.createLedger,
      aggregate: vi.fn(async () => ({ _max: { expiresAt: new Date(Date.now() + 86400_000) } })),
    },
  }),
} }));
vi.mock("./points", () => ({ getPlayerBalance: vi.fn() }));
vi.mock("@/lib/points/balance", () => ({ calculatePlayerBalance: mocks.balance, lockPlayerBalance: vi.fn() }));

import { adminPurchaseForManagedPlayer } from "./point-payments";

const fixed = { id: "prod-1", roomId: "room-1", status: "active", pricePoints: 3300, stockQuantity: null, name: "Trip.com 3,000円分", category: "meal", room: { status: "active" } };
const request = { playerId: "vip-1", productId: "prod-1", expectedPricePoints: 3300, idempotencyKey: "admin-buy-0001" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAdmin.mockResolvedValue({ id: "admin-1", role: "admin" });
  mocks.product.mockResolvedValue({ pricePoints: 3300, roomId: "room-1" });
  mocks.txProduct.mockResolvedValue(fixed);
  mocks.player.mockResolvedValue({ status: "active", accountType: "managed" });
  mocks.balance.mockResolvedValue(10_000);
  mocks.createToken.mockResolvedValue({ id: "nonce-1" });
  mocks.createPurchase.mockResolvedValue({ id: "purchase-1" });
  mocks.purchaseLookup.mockImplementation(async ({ where }: { where: { id?: string } }) =>
    where.id
      ? { id: "purchase-1", player: { screenName: "VIP" }, productName: fixed.name, pointsUsed: 3300, ledger: [{ balanceAfter: 6700 }], paymentToken: { shortCode: "12345678" }, purchasedAt: new Date() }
      : null,
  );
});

test("代行プレイヤーのポイントで決済し、管理者が行ったものとして記録する", async () => {
  const result = await adminPurchaseForManagedPlayer(request);
  expect(result.success).toBe(true);
  // QRとしては使えない、作成時点で使用済みの一度きりキーを作る
  expect(mocks.createToken.mock.calls[0][0].data).toMatchObject({ playerId: "vip-1" });
  expect(mocks.createToken.mock.calls[0][0].data.usedAt).toBeInstanceOf(Date);
  expect(mocks.createPurchase.mock.calls[0][0].data).toMatchObject({
    playerId: "vip-1", roomId: "room-1", pointsUsed: 3300, paymentNonce: "nonce-1", processedByStaffId: "admin-1", status: "completed",
  });
  expect(mocks.createLedger.mock.calls[0][0].data).toMatchObject({
    pointsDelta: -3300, balanceAfter: 6700, approvedByActorType: "admin", createdByActorType: "admin",
  });
});

test("本人登録のプレイヤーは代行で決済できない", async () => {
  mocks.player.mockResolvedValue({ status: "active", accountType: "self" });
  await expect(adminPurchaseForManagedPlayer(request)).resolves.toEqual({
    success: false, error: "管理者が代行で使えるのは、代行プレイヤーのポイントだけです",
  });
  expect(mocks.createPurchase).not.toHaveBeenCalled();
});

test("残高が足りなければ決済しない", async () => {
  mocks.balance.mockResolvedValue(1000);
  await expect(adminPurchaseForManagedPlayer(request)).resolves.toEqual({
    success: false, error: "ポイントが不足しています（不足 2,300pt）",
  });
  expect(mocks.createToken).not.toHaveBeenCalled();
});

test("要見積りの商品は入力した見積り額で決済する", async () => {
  mocks.product.mockResolvedValue({ pricePoints: 0, roomId: "room-1" });
  mocks.txProduct.mockResolvedValue({ ...fixed, pricePoints: 0 });
  const result = await adminPurchaseForManagedPlayer({ ...request, expectedPricePoints: 5000 });
  expect(result.success).toBe(true);
  expect(mocks.createPurchase.mock.calls[0][0].data.pointsUsed).toBe(5000);
});

test("管理者でなければ決済できない", async () => {
  mocks.requireAdmin.mockRejectedValue(new Error("この操作の権限がありません"));
  const result = await adminPurchaseForManagedPlayer(request);
  expect(result.success).toBe(false);
  expect(mocks.createPurchase).not.toHaveBeenCalled();
});
