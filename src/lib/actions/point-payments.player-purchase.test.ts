import { beforeEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  requirePlayer: vi.fn(),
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
  requireAdmin: mocks.requireAdmin, requireRole: vi.fn(), requirePlayer: mocks.requirePlayer, requireShopStaff: vi.fn(),
}));
const recordConsentMock = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@/lib/terms/consent", () => ({ recordTermsConsent: recordConsentMock }));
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

import { playerPurchaseProduct } from "./point-payments";

const fixed = { id: "prod-1", roomId: "room-1", status: "active", pricePoints: 3300, stockQuantity: null, name: "Trip.com 3,000円分", category: "meal", room: { status: "active" } };
const request = { productId: "prod-1", expectedPricePoints: 3300, idempotencyKey: "player-use-0001", agreedToExchangeTerms: true };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requirePlayer.mockResolvedValue({ id: "player-1", role: "player" });
  mocks.product.mockResolvedValue({ pricePoints: 3300, roomId: "room-1" });
  mocks.txProduct.mockResolvedValue(fixed);
  mocks.player.mockResolvedValue({ status: "active", accountType: "self" });
  mocks.balance.mockResolvedValue(10_000);
  mocks.createToken.mockResolvedValue({ id: "nonce-1" });
  mocks.createPurchase.mockResolvedValue({ id: "purchase-1" });
  mocks.purchaseLookup.mockImplementation(async ({ where }: { where: { id?: string } }) =>
    where.id
      ? { id: "purchase-1", player: { screenName: "Player" }, productName: fixed.name, pointsUsed: 3300, ledger: [{ balanceAfter: 6700 }], paymentToken: { shortCode: "48151623" }, purchasedAt: new Date() }
      : null,
  );
});

test("プレイヤーの利用は申請中（requested）として記録し、ポイントは申請時に預かる", async () => {
  const result = await playerPurchaseProduct(request);
  expect(result).toMatchObject({ success: true, data: { useId: "48151623", pointsUsed: 3300, balanceAfter: 6700 } });
  expect(mocks.createToken.mock.calls[0][0].data).toMatchObject({ playerId: "player-1" });
  expect(mocks.createToken.mock.calls[0][0].data.shortCode).toMatch(/^\d{8}$/);
  expect(mocks.createPurchase.mock.calls[0][0].data).toMatchObject({
    playerId: "player-1", roomId: "room-1", pointsUsed: 3300, processedByStaffId: "player-1", status: "requested",
  });
  expect(mocks.createLedger.mock.calls[0][0].data).toMatchObject({
    pointsDelta: -3300, balanceAfter: 6700, approvedByActorType: "player", createdByActorType: "player",
  });
});

test("本人登録のプレイヤーも、代行プレイヤーも自分のポイントは使える", async () => {
  mocks.player.mockResolvedValue({ status: "active", accountType: "managed" });
  await expect(playerPurchaseProduct(request)).resolves.toMatchObject({ success: true });
});

test("他のプレイヤーのIDを送っても、ログイン中の本人のポイントだけを使う", async () => {
  await playerPurchaseProduct({ ...request, playerId: "someone-else" } as typeof request);
  expect(mocks.createPurchase.mock.calls[0][0].data.playerId).toBe("player-1");
});

test("要見積りの商品はプレイヤーが自分で使えない", async () => {
  mocks.product.mockResolvedValue({ pricePoints: 0, roomId: "room-1" });
  await expect(playerPurchaseProduct({ ...request, expectedPricePoints: 1 })).resolves.toEqual({
    success: false, error: "要見積りの商品は、公式LINEで金額をご相談ください",
  });
  expect(mocks.createPurchase).not.toHaveBeenCalled();
});

test("表示中の価格と違えば使わない", async () => {
  await expect(playerPurchaseProduct({ ...request, expectedPricePoints: 1000 })).resolves.toEqual({
    success: false, error: "商品価格が変更されました。商品を選び直してください",
  });
  expect(mocks.createPurchase).not.toHaveBeenCalled();
});

test("残高が足りなければ使わない", async () => {
  mocks.balance.mockResolvedValue(1000);
  await expect(playerPurchaseProduct(request)).resolves.toEqual({
    success: false, error: "ポイントが不足しています（不足 2,300pt）",
  });
  expect(mocks.createToken).not.toHaveBeenCalled();
});

test("プレイヤーでなければ使えない", async () => {
  mocks.requirePlayer.mockRejectedValue(new Error("この操作の権限がありません"));
  const result = await playerPurchaseProduct(request);
  expect(result.success).toBe(false);
  expect(mocks.createPurchase).not.toHaveBeenCalled();
});

test("交換条件・キャンセル規定に同意していなければ申請しない", async () => {
  await expect(playerPurchaseProduct({ ...request, agreedToExchangeTerms: false })).resolves.toEqual({
    success: false, error: "交換条件・キャンセル規定を確認し、同意してください",
  });
  expect(mocks.createPurchase).not.toHaveBeenCalled();
});

test("申請できたら、交換条件への同意を申請と結び付けて記録する", async () => {
  recordConsentMock.mockClear();
  await playerPurchaseProduct(request);
  expect(recordConsentMock).toHaveBeenCalledWith(expect.objectContaining({
    playerId: "player-1", context: "point_request", pointPurchaseId: "purchase-1",
  }));
});
