import { randomUUID, createHash } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

const identity = vi.hoisted(() => ({ user: {} as Record<string, unknown> }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: identity.user })) }));
import { db, disconnectDatabase } from "@/lib/db";
import { calculatePlayerBalance } from "@/lib/points/balance";
import { completePointPurchase, grantPointsFromPaymentCode, voidPointPurchase } from "./point-payments";
import { grantPointsToPlayer } from "./grant-points";

const databaseUrl = process.env.PAYMENT_TEST_DATABASE_URL;
const suite = describe.skipIf(!databaseUrl);
let fixture: Awaited<ReturnType<typeof createFixture>>;

async function createFixture() {
  const key = `backend-${randomUUID()}`;
  const country = await db.country.upsert({
    where: { code: "JP" },
    create: { code: "JP", name: "QA Japan", timezone: "Asia/Tokyo", currencyCode: "JPY" },
    update: {},
  });
  const room = await db.pokerRoom.create({ data: { name: key, countryId: country.id } });
  const admin = await db.admin.create({ data: { email: `${key}-admin@example.invalid`, name: key, passwordHash: "not-used-by-auth-mock" } });
  const staff = await db.shopStaff.create({ data: { email: `${key}-staff@example.invalid`, name: key, passwordHash: "not-used-by-auth-mock", roomId: room.id, mustChangePassword: false } });
  const player = await db.player.create({ data: { email: `${key}-player@example.invalid`, screenName: key, realNameAlpha: "QA PLAYER", passwordHash: "not-used-by-auth-mock" } });
  const expiry = new Date(Date.now() + 86400_000);
  await db.pointLedgerEntry.create({ data: { playerId: player.id, entryType: "grant", pointsDelta: 1000, balanceAfter: 1000, status: "applied", effectiveAt: new Date(), expiresAt: expiry } });
  const product = await db.storeProduct.create({ data: { roomId: room.id, name: key, category: "meal", pricePoints: 100, stockQuantity: 1, createdByStaffId: staff.id } });
  const rawToken = randomUUID();
  const token = await db.paymentQrToken.create({ data: { id: createHash("sha256").update(rawToken).digest("hex"), playerId: player.id, shortCode: "00000000", expiresAt: expiry } });
  return { key, room, admin, staff, player, product, token, code: `banana-points://pay/${rawToken}` };
}

function purchaseInput(key = fixture.key) {
  return { paymentCode: fixture.code, productId: fixture.product.id, expectedPricePoints: 100, idempotencyKey: key };
}

suite("実PostgreSQLでの決済・付与・取消の並行性", () => {
  beforeAll(async () => {
    const url = new URL(databaseUrl!);
    if (url.hostname !== "127.0.0.1" || url.port !== "5433" || url.username !== "poker" || !/^\/poker_rakeback_backend_test_[a-z0-9_]+$/.test(url.pathname)) {
      throw new Error("Dedicated local backend database required");
    }
    // URLと実接続先を照合するまで、検証用の行も作らない。
    process.env.DATABASE_URL = databaseUrl;
    const [actual] = await db.$queryRaw<Array<{ name: string; actor: string; port: number }>>`SELECT current_database() AS name, current_user AS actor, inet_server_port() AS port`;
    expect(actual).toEqual({ name: url.pathname.slice(1), actor: "poker", port: 5432 });
  });
  beforeEach(async () => {
    fixture = await createFixture();
    identity.user = { id: fixture.staff.id, role: "shop_staff", scopeId: fixture.room.id };
  });
  // Append-only台帳を破壊しない。専用DBに証跡を残し、接続のみ閉じる。
  afterAll(async () => { await disconnectDatabase(); });

  test("同じ決済の同時再送は同じレシートを返し、残高と在庫を一度だけ減らす", async () => {
    const results = await Promise.all([completePointPurchase(purchaseInput()), completePointPurchase(purchaseInput())]);
    expect(results.every(result => result.success)).toBe(true);
    expect(results[0]).toEqual(results[1]);
    expect(await db.pointPurchase.count({ where: { playerId: fixture.player.id } })).toBe(1);
    expect(await calculatePlayerBalance(db, fixture.player.id)).toBe(900);
    expect((await db.storeProduct.findUniqueOrThrow({ where: { id: fixture.product.id } })).stockQuantity).toBe(0);
  });

  test("別キーでも同じQRの同時決済は一度しか成立しない", async () => {
    const results = await Promise.all([completePointPurchase(purchaseInput(`${fixture.key}-a`)), completePointPurchase(purchaseInput(`${fixture.key}-b`))]);
    expect(results.filter(result => result.success)).toHaveLength(1);
    expect(await db.pointPurchase.count({ where: { playerId: fixture.player.id } })).toBe(1);
    expect(await calculatePlayerBalance(db, fixture.player.id)).toBe(900);
  });

  test("同じ管理者付与の同時再送は一度だけ計上する", async () => {
    identity.user = { id: fixture.admin.id, role: "admin" };
    const input = { playerId: fixture.player.id, points: 100, note: "concurrent grant", idempotencyKey: fixture.key };
    const results = await Promise.all([grantPointsToPlayer(input), grantPointsToPlayer(input)]);
    expect(results.every(result => result.success)).toBe(true);
    expect(results[0]).toEqual(results[1]);
    expect(await calculatePlayerBalance(db, fixture.player.id)).toBe(1100);
  });

  test("異なる管理者付与は両方成立し、残高スナップショットも直列化される", async () => {
    identity.user = { id: fixture.admin.id, role: "admin" };
    const results = await Promise.all(["a", "b"].map(suffix => grantPointsToPlayer({ playerId: fixture.player.id, points: 100, note: "parallel grants", idempotencyKey: `${fixture.key}-${suffix}` })));
    expect(results.every(result => result.success)).toBe(true);
    expect(results.map(result => result.success ? result.data.balanceAfter : 0).sort()).toEqual([1100, 1200]);
    expect(await calculatePlayerBalance(db, fixture.player.id)).toBe(1200);
  });

  test("同時取消は返金・在庫復元・監査記録を一度だけ作る", async () => {
    const purchase = await completePointPurchase(purchaseInput());
    expect(purchase.success).toBe(true);
    if (!purchase.success) return;
    const input = { purchaseId: purchase.data.purchaseId, reason: "concurrent void" };
    const results = await Promise.all([voidPointPurchase(input), voidPointPurchase(input)]);
    expect(results.every(result => result.success)).toBe(true);
    expect(results[0]).toEqual(results[1]);
    expect(await db.pointLedgerEntry.count({ where: { relatedPurchaseId: input.purchaseId, entryType: "purchase_refund" } })).toBe(1);
    expect(await db.paymentVoidAuditEvent.count({ where: { purchaseId: input.purchaseId } })).toBe(1);
    expect(await calculatePlayerBalance(db, fixture.player.id)).toBe(1000);
    expect((await db.storeProduct.findUniqueOrThrow({ where: { id: fixture.product.id } })).stockQuantity).toBe(1);
  });

  test("付与と購入が同じQRに同時到着しても片方だけが成立する", async () => {
    const results = await Promise.all([
      grantPointsFromPaymentCode({ paymentCode: fixture.code, points: 100, note: "grant vs purchase", idempotencyKey: `${fixture.key}-grant` }),
      completePointPurchase(purchaseInput()),
    ]);
    expect(results.filter(result => result.success)).toHaveLength(1);
    expect(await calculatePlayerBalance(db, fixture.player.id)).toBe(results[0].success ? 1100 : 900);
    expect((await db.paymentQrToken.findUniqueOrThrow({ where: { id: fixture.token.id } })).usedAt).not.toBeNull();
  });
});
