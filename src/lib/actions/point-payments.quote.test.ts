import { beforeEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  product: vi.fn(),
  txProduct: vi.fn(),
  createPurchase: vi.fn(),
  createLedger: vi.fn(),
  receipt: vi.fn(),
}));
vi.mock("@/lib/auth/require-role", () => ({
  requireAdmin: vi.fn(), requireRole: vi.fn(), requirePlayer: vi.fn(),
  requireShopStaff: vi.fn(async () => ({ id: "staff-1", role: "shop_staff", scopeId: "room-1" })),
}));

const token = {
  id: "token-1",
  playerId: "player-1",
  player: { id: "player-1", status: "active", screenName: "Player 1" },
  expiresAt: new Date(Date.now() + 180_000),
  usedAt: null,
};

vi.mock("@/lib/db", () => ({ db: {
  shopStaff: { findFirst: vi.fn(async () => ({ id: "staff-1", roomId: "room-1" })) },
  paymentQrToken: { findUnique: vi.fn(async () => token) },
  storeProduct: { findUnique: mocks.product },
  pointPurchase: { findUnique: mocks.receipt },
  $transaction: async (operation: (tx: unknown) => unknown) => operation({
    pointPurchase: { findUnique: vi.fn(async () => null), create: mocks.createPurchase },
    shopStaff: { findFirst: vi.fn(async () => ({ roomId: "room-1" })) },
    paymentQrToken: { findUnique: vi.fn(async () => token), updateMany: vi.fn(async () => ({ count: 1 })) },
    storeProduct: { findUnique: mocks.txProduct, updateMany: vi.fn(async () => ({ count: 1 })) },
    pointLedgerEntry: {
      create: mocks.createLedger,
      aggregate: vi.fn(async () => ({ _max: { expiresAt: new Date(Date.now() + 86400_000) } })),
    },
  }),
} }));
vi.mock("./points", () => ({ getPlayerBalance: vi.fn() }));
vi.mock("@/lib/points/balance", () => ({ calculatePlayerBalance: vi.fn(async () => 10_000), lockPlayerBalance: vi.fn() }));

import { completePointPurchase } from "./point-payments";

const quoteProduct = { id: "hotel-1", roomId: "room-1", status: "active", priceType: "quote", pricePoints: 0, stockQuantity: null, name: "ホテル 1泊", category: "lodging" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.product.mockResolvedValue({ priceType: "quote" });
  mocks.txProduct.mockResolvedValue(quoteProduct);
  mocks.createPurchase.mockResolvedValue({ id: "purchase-1" });
  mocks.receipt.mockImplementation(async ({ where }: { where: { id?: string; idempotencyKey?: string } }) =>
    where.id
      ? { id: "purchase-1", player: { screenName: "Player 1" }, productName: "ホテル 1泊", pointsUsed: 6000, ledger: [{ balanceAfter: 4000 }], purchasedAt: new Date() }
      : null,
  );
});

test("要見積りの商品は、店舗が入力した見積り額でポイントを差し引く", async () => {
  const result = await completePointPurchase({ paymentCode: "a".repeat(43), productId: "hotel-1", expectedPricePoints: 6000, idempotencyKey: "quote-purchase-0001" });
  expect(result.success).toBe(true);
  expect(mocks.createPurchase).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ pointsUsed: 6000 }) }));
  expect(mocks.createLedger).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ pointsDelta: -6000, balanceAfter: 4000 }) }));
});

test("見積り額が残高を超えると決済しない", async () => {
  const result = await completePointPurchase({ paymentCode: "a".repeat(43), productId: "hotel-1", expectedPricePoints: 12_000, idempotencyKey: "quote-purchase-0002" });
  expect(result).toEqual({ success: false, error: "ポイントが不足しています（不足 2,000pt）" });
  expect(mocks.createPurchase).not.toHaveBeenCalled();
});

test("固定価格の商品は、表示中の価格と違う金額では決済しない", async () => {
  mocks.product.mockResolvedValue({ priceType: "fixed" });
  mocks.txProduct.mockResolvedValue({ ...quoteProduct, priceType: "fixed", pricePoints: 3000 });
  const result = await completePointPurchase({ paymentCode: "a".repeat(43), productId: "hotel-1", expectedPricePoints: 100, idempotencyKey: "quote-purchase-0003" });
  expect(result).toEqual({ success: false, error: "商品価格が変更されました。商品を選び直してください" });
  expect(mocks.createPurchase).not.toHaveBeenCalled();
});
