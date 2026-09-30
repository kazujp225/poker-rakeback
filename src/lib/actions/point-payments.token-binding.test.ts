import { beforeEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(), token: vi.fn(), transactionToken: vi.fn(), consumeToken: vi.fn(),
  ledger: vi.fn(), purchase: vi.fn(), lock: vi.fn(), createLedger: vi.fn(),
}));
vi.mock("@/lib/auth/require-role", () => ({
  requireAdmin: vi.fn(), requireRole: vi.fn(), requirePlayer: vi.fn(),
  requireShopStaff: vi.fn(async () => ({ id: "staff-1", role: "shop_staff", scopeId: "room-1" })),
}));
vi.mock("@/lib/db", () => ({ db: {
  shopStaff: { findFirst: vi.fn(async () => ({ id: "staff-1", roomId: "room-1" })) },
  paymentQrToken: { findUnique: mocks.token },
  storeProduct: { findUnique: vi.fn(async () => ({ priceType: "fixed" })) },
  pointLedgerEntry: { findUnique: mocks.ledger },
  pointPurchase: { findUnique: mocks.purchase },
  $transaction: mocks.transaction,
} }));
vi.mock("./points", () => ({ getPlayerBalance: vi.fn() }));
vi.mock("@/lib/points/balance", () => ({ calculatePlayerBalance: vi.fn(async () => 1000), lockPlayerBalance: mocks.lock }));

import { completePointPurchase, grantPointsFromPaymentCode } from "./point-payments";

beforeEach(() => {
  vi.clearAllMocks();
  const token = { id: "token-original", playerId: "player-1", player: { status: "active", screenName: "Player 1" }, expiresAt: new Date(Date.now() + 180_000), usedAt: null };
  mocks.token.mockResolvedValue(token);
  mocks.transactionToken.mockResolvedValue({ ...token, id: "token-reassigned", playerId: "player-2", player: { status: "active", screenName: "Player 2" } });
  mocks.ledger.mockResolvedValue(null);
  mocks.purchase.mockResolvedValue(null);
  mocks.consumeToken.mockResolvedValue({ count: 1 });
  mocks.createLedger.mockResolvedValue({ id: "new-entry" });
  mocks.transaction.mockImplementation(async (operation: (tx: unknown) => unknown) => operation({
    paymentCodeRateLimit: { findUnique: vi.fn(async () => null), upsert: vi.fn() },
    pointLedgerEntry: {
      findUnique: mocks.ledger, create: mocks.createLedger, updateMany: vi.fn(),
      aggregate: vi.fn(async () => ({ _max: { expiresAt: new Date(Date.now() + 86400_000) } })),
    },
    pointPurchase: { findUnique: mocks.purchase, create: vi.fn(async () => ({ id: "purchase-1" })) },
    shopStaff: { findFirst: vi.fn(async () => ({ id: "staff-1", roomId: "room-1" })) },
    paymentQrToken: { findUnique: mocks.transactionToken, updateMany: mocks.consumeToken },
    storeProduct: { findUnique: vi.fn(async () => ({ id: "product-1", roomId: "room-1", status: "active", pricePoints: 100, stockQuantity: null })) },
  }));
});

for (const operation of ["grant", "purchase"] as const) {
  test(`${operation}: 8桁コードが確認後に別プレイヤーへ再割当されても処理対象を変えない`, async () => {
    const result = operation === "grant"
      ? await grantPointsFromPaymentCode({ paymentCode: "12345678", points: 100, note: "テスト付与", idempotencyKey: "request-grant-1" })
      : await completePointPurchase({ paymentCode: "12345678", productId: "product-1", expectedPricePoints: 100, idempotencyKey: "request-purchase-1" });
    expect(result.success).toBe(false);
    expect(mocks.lock).not.toHaveBeenCalled();
    expect(mocks.consumeToken).not.toHaveBeenCalled();
    expect(mocks.createLedger).not.toHaveBeenCalled();
  });
}
