import { randomUUID, createHash } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

const identity = vi.hoisted(() => ({ user: {} as Record<string, unknown> }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: identity.user })) }));
import { db, disconnectDatabase } from "@/lib/db";
import { calculatePlayerBalance } from "@/lib/points/balance";
import { completePointPurchase, createPlayerPaymentCode, grantPointsFromPaymentCode, voidPointPurchase } from "./point-payments";
import { grantPointsToPlayer } from "./grant-points";
import { approveExchangeRequest, rejectExchangeRequest } from "./exchange";
import { approvePoints } from "./points";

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

const MAX_BALANCE = 2_147_483_647;

async function fillBalance(target: number) {
  const current = await calculatePlayerBalance(db, fixture.player.id);
  await db.pointLedgerEntry.create({ data: {
    playerId: fixture.player.id, entryType: "grant", pointsDelta: target - current,
    balanceAfter: target, status: "applied", effectiveAt: new Date(), expiresAt: fixture.token.expiresAt,
  } });
}

// 実際の行ロック待ちを確認してから時計だけを進める。DBのタイムアウトや
// ポーリング用タイマーは実時間のままにし、専用DBの接続・ロックを必ず解放する。
async function resumeAfterBalanceLock<T>(resumedAt: Date, operation: () => Promise<T>): Promise<T> {
  const blocker = new Client({ connectionString: databaseUrl });
  await blocker.connect();
  let pending: Promise<T> | undefined;
  try {
    await blocker.query("BEGIN");
    await blocker.query('SELECT id FROM players WHERE id = $1 FOR UPDATE', [fixture.player.id]);
    vi.useFakeTimers({ toFake: ["Date"] });
    pending = operation();
    void pending.catch(() => undefined);
    let waiting = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      await blocker.query("SELECT pg_stat_clear_snapshot()");
      const result = await blocker.query<{ waiting: boolean }>(
        "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE pg_backend_pid() = ANY(pg_blocking_pids(pid))) AS waiting",
      );
      if (result.rows[0].waiting) { waiting = true; break; }
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    expect(waiting, "対象アクションが実際にプレイヤー行のロックを待つこと").toBe(true);
    vi.setSystemTime(resumedAt);
    await blocker.query("COMMIT");
    return await pending;
  } finally {
    try {
      await blocker.query("ROLLBACK");
      await pending?.catch(() => undefined);
    } finally {
      vi.useRealTimers();
      await blocker.end();
    }
  }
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

  test("QR発行の有効期間はロック取得後から3分を確保する", async () => {
    identity.user = { id: fixture.player.id, role: "player" };
    const resumedAt = new Date(Date.now() + 60_000);
    const result = await resumeAfterBalanceLock(resumedAt, createPlayerPaymentCode);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(new Date(result.data.expiresAt).getTime() - resumedAt.getTime()).toBe(180_000);
    const token = await db.paymentQrToken.findFirstOrThrow({ where: { activePlayerKey: fixture.player.id } });
    expect(token.expiresAt.toISOString()).toBe(result.data.expiresAt);
  });

  test.each([0, 1])("店舗の取消がロック待ち後に24時間との差分%s msとなった場合、権限境界を守る", async offset => {
    const purchase = await completePointPurchase(purchaseInput());
    expect(purchase.success).toBe(true);
    if (!purchase.success) return;
    const stored = await db.pointPurchase.findUniqueOrThrow({ where: { id: purchase.data.purchaseId } });
    const resumedAt = new Date(stored.purchasedAt.getTime() + 86_400_000 + offset);
    const result = await resumeAfterBalanceLock(resumedAt, () => voidPointPurchase({ purchaseId: stored.id, reason: "window during lock" }));
    if (offset > 0) expect(result).toMatchObject({ success: false, error: expect.stringContaining("24時間") });
    else expect(result.success).toBe(true);
    expect((await db.pointPurchase.findUniqueOrThrow({ where: { id: stored.id } })).status).toBe(offset > 0 ? "completed" : "voided");
    expect(await db.pointLedgerEntry.count({ where: { relatedPurchaseId: stored.id, entryType: "purchase_refund" } })).toBe(offset > 0 ? 0 : 1);
    expect(await db.paymentVoidAuditEvent.count({ where: { purchaseId: stored.id } })).toBe(offset > 0 ? 0 : 1);
    expect((await db.storeProduct.findUniqueOrThrow({ where: { id: fixture.product.id } })).stockQuantity).toBe(offset > 0 ? 0 : 1);
  });

  test("旧交換承認はロック取得後の時刻と失効後の残高を記録する", async () => {
    identity.user = { id: fixture.admin.id, role: "admin" };
    const menu = await db.exchangeMenu.create({ data: { name: fixture.key, pricePoints: 100, category: "meal" } });
    const request = await db.pointExchangeRequest.create({ data: { playerId: fixture.player.id, menuId: menu.id, pointsUsed: 100, pointsExpireAt: fixture.token.expiresAt } });
    await db.pointLedgerEntry.create({ data: { playerId: fixture.player.id, entryType: "exchange_reserve", pointsDelta: -100, balanceAfter: 900, status: "applied", relatedExchangeId: request.id, effectiveAt: new Date(), expiresAt: fixture.token.expiresAt } });
    expect((await resumeAfterBalanceLock(fixture.token.expiresAt, () => approveExchangeRequest(request.id))).success).toBe(true);
    const confirmation = await db.pointLedgerEntry.findFirstOrThrow({ where: { relatedExchangeId: request.id, entryType: "exchange_confirm" } });
    expect(confirmation).toMatchObject({ pointsDelta: 0, balanceAfter: 0, effectiveAt: fixture.token.expiresAt });
    expect((await db.pointExchangeRequest.findUniqueOrThrow({ where: { id: request.id } })).processedAt).toEqual(fixture.token.expiresAt);
  });

  test.each(["grant", "purchase"] as const)("%sのロック待ち中にQR期限へ到達したら、金額・在庫・QRを変更しない", async kind => {
    const expiresAt = new Date(Date.now() + 60_000);
    await db.paymentQrToken.update({ where: { id: fixture.token.id }, data: { expiresAt } });
    const result = await resumeAfterBalanceLock(expiresAt, async () => kind === "grant"
      ? grantPointsFromPaymentCode({ paymentCode: fixture.code, points: 100, note: "expiry during lock", idempotencyKey: fixture.key })
      : completePointPurchase(purchaseInput()));
    expect(result).toMatchObject({ success: false, error: expect.stringContaining("有効期限") });
    expect((await db.paymentQrToken.findUniqueOrThrow({ where: { id: fixture.token.id } })).usedAt).toBeNull();
    expect(await calculatePlayerBalance(db, fixture.player.id, expiresAt)).toBe(1000);
    expect(await db.pointLedgerEntry.count({ where: { playerId: fixture.player.id } })).toBe(1);
    expect(await db.pointPurchase.count({ where: { playerId: fixture.player.id } })).toBe(0);
    expect((await db.storeProduct.findUniqueOrThrow({ where: { id: fixture.product.id } })).stockQuantity).toBe(1);
  });

  test.each(["grant", "purchase"] as const)("%sのロック取得がQR期限直前なら、取得後の時刻で計上する", async kind => {
    const expiresAt = new Date(Date.now() + 60_000);
    const resumedAt = new Date(expiresAt.getTime() - 1);
    await db.paymentQrToken.update({ where: { id: fixture.token.id }, data: { expiresAt } });
    const result = await resumeAfterBalanceLock(resumedAt, async () => kind === "grant"
      ? grantPointsFromPaymentCode({ paymentCode: fixture.code, points: 100, note: "valid after lock", idempotencyKey: fixture.key })
      : completePointPurchase(purchaseInput()));
    expect(result.success).toBe(true);
    expect((await db.paymentQrToken.findUniqueOrThrow({ where: { id: fixture.token.id } })).usedAt).toEqual(resumedAt);
    const entry = await db.pointLedgerEntry.findFirstOrThrow({ where: { playerId: fixture.player.id, entryType: kind === "grant" ? "grant" : "purchase", effectiveAt: resumedAt } });
    expect(entry.balanceAfter).toBe(kind === "grant" ? 1100 : 900);
    expect(await calculatePlayerBalance(db, fixture.player.id, resumedAt)).toBe(entry.balanceAfter);
  });

  test.each([-1, 0, 1])("旧交換返却のロック取得が期限との差分%s msのとき、返却額と残高が一致する", async offset => {
    identity.user = { id: fixture.admin.id, role: "admin" };
    const menu = await db.exchangeMenu.create({ data: { name: fixture.key, pricePoints: 100, category: "meal" } });
    const request = await db.pointExchangeRequest.create({ data: { playerId: fixture.player.id, menuId: menu.id, pointsUsed: 100, pointsExpireAt: fixture.token.expiresAt } });
    await db.pointLedgerEntry.create({ data: { playerId: fixture.player.id, entryType: "exchange_reserve", pointsDelta: -100, balanceAfter: 900, status: "applied", relatedExchangeId: request.id, effectiveAt: new Date(), expiresAt: fixture.token.expiresAt } });
    const resumedAt = new Date(fixture.token.expiresAt.getTime() + offset);
    expect((await resumeAfterBalanceLock(resumedAt, () => rejectExchangeRequest(request.id, "expiry during lock"))).success).toBe(true);
    const refund = await db.pointLedgerEntry.findFirstOrThrow({ where: { relatedExchangeId: request.id, entryType: "exchange_cancel" } });
    expect(refund.pointsDelta).toBe(offset < 0 ? 100 : 0);
    expect(refund.balanceAfter).toBe(offset < 0 ? 1000 : 0);
    expect(refund.effectiveAt).toEqual(resumedAt);
    expect(refund.expiresAt).toEqual(fixture.token.expiresAt);
    expect(await calculatePlayerBalance(db, fixture.player.id, resumedAt)).toBe(refund.balanceAfter);
    if (offset >= 0) expect(refund.note).toContain("期限切れのため返却なし");
    expect((await db.pointExchangeRequest.findUniqueOrThrow({ where: { id: request.id } })).status).toBe("rejected");
  });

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

  test.each([0, 1])("QR付与で上限との差分%sを検査し、超過時にQRも消費しない", async excess => {
    await fillBalance(MAX_BALANCE - 100 + excess);
    const input = { paymentCode: fixture.code, points: 100, note: "balance boundary", idempotencyKey: fixture.key };
    const result = await grantPointsFromPaymentCode(input);
    if (excess) {
      expect(result).toMatchObject({ success: false, error: expect.stringContaining("上限") });
      expect(await db.pointLedgerEntry.count({ where: { idempotencyKey: fixture.key } })).toBe(0);
      expect((await db.paymentQrToken.findUniqueOrThrow({ where: { id: fixture.token.id } })).usedAt).toBeNull();
      expect(await calculatePlayerBalance(db, fixture.player.id)).toBe(MAX_BALANCE - 99);
      // 失敗したコードは、上限内の金額で再試行できる。
      expect((await grantPointsFromPaymentCode({ ...input, points: 99 })).success).toBe(true);
    } else {
      expect(result).toMatchObject({ success: true, data: { balanceAfter: MAX_BALANCE } });
    }
    expect(await calculatePlayerBalance(db, fixture.player.id)).toBe(MAX_BALANCE);
  });

  test.each([0, 1])("決済取消で上限との差分%sを検査し、超過時に在庫・監査・状態を変更しない", async excess => {
    const purchase = await completePointPurchase(purchaseInput());
    expect(purchase.success).toBe(true);
    if (!purchase.success) return;
    await fillBalance(MAX_BALANCE - 100 + excess);
    const result = await voidPointPurchase({ purchaseId: purchase.data.purchaseId, reason: "balance boundary" });
    if (excess) expect(result).toMatchObject({ success: false, error: expect.stringContaining("上限") });
    else expect(result).toMatchObject({ success: true, data: { balanceAfter: MAX_BALANCE } });
    expect(await calculatePlayerBalance(db, fixture.player.id)).toBe(excess ? MAX_BALANCE - 99 : MAX_BALANCE);
    expect((await db.pointPurchase.findUniqueOrThrow({ where: { id: purchase.data.purchaseId } })).status).toBe(excess ? "completed" : "voided");
    expect((await db.storeProduct.findUniqueOrThrow({ where: { id: fixture.product.id } })).stockQuantity).toBe(excess ? 0 : 1);
    expect(await db.paymentVoidAuditEvent.count({ where: { purchaseId: purchase.data.purchaseId } })).toBe(excess ? 0 : 1);
    expect(await db.pointLedgerEntry.count({ where: { relatedPurchaseId: purchase.data.purchaseId, entryType: "purchase_refund" } })).toBe(excess ? 0 : 1);
  });

  test.each([0, 1])("旧交換返却で上限との差分%sを検査し、超過時に予約を維持する", async excess => {
    identity.user = { id: fixture.admin.id, role: "admin" };
    const menu = await db.exchangeMenu.create({ data: { name: fixture.key, pricePoints: 100, category: "meal" } });
    const request = await db.pointExchangeRequest.create({ data: { playerId: fixture.player.id, menuId: menu.id, pointsUsed: 100, pointsExpireAt: fixture.token.expiresAt } });
    await db.pointLedgerEntry.create({ data: { playerId: fixture.player.id, entryType: "exchange_reserve", pointsDelta: -100, balanceAfter: 900, status: "applied", relatedExchangeId: request.id, effectiveAt: new Date(), expiresAt: fixture.token.expiresAt } });
    await fillBalance(MAX_BALANCE - 100 + excess);
    const result = await rejectExchangeRequest(request.id, "balance boundary");
    if (excess) expect(result).toMatchObject({ success: false, error: expect.stringContaining("上限") });
    else expect(result.success).toBe(true);
    expect(await calculatePlayerBalance(db, fixture.player.id)).toBe(excess ? MAX_BALANCE - 99 : MAX_BALANCE);
    expect((await db.pointExchangeRequest.findUniqueOrThrow({ where: { id: request.id } })).status).toBe(excess ? "requested" : "rejected");
    expect(await db.pointLedgerEntry.count({ where: { relatedExchangeId: request.id, entryType: "exchange_cancel" } })).toBe(excess ? 0 : 1);
  });

  test.each([0, 1])("一括承認で上限との差分%sを検査し、後半の超過でも全件pendingに戻す", async excess => {
    identity.user = { id: fixture.admin.id, role: "admin" };
    await fillBalance(MAX_BALANCE - 100 + excess);
    const entries = [];
    for (let n = 0; n < 2; n++) entries.push(await db.pointLedgerEntry.create({ data: { playerId: fixture.player.id, entryType: "grant", pointsDelta: 50, balanceAfter: 0, status: "pending", effectiveAt: new Date(), expiresAt: fixture.token.expiresAt } }));
    const result = await approvePoints(entries.map(entry => entry.id));
    if (excess) expect(result).toMatchObject({ success: false, error: expect.stringContaining("上限") });
    else expect(result).toMatchObject({ success: true, data: { approvedCount: 2 } });
    expect(await calculatePlayerBalance(db, fixture.player.id)).toBe(excess ? MAX_BALANCE - 99 : MAX_BALANCE);
    const actual = await db.pointLedgerEntry.findMany({ where: { id: { in: entries.map(entry => entry.id) } } });
    expect(actual.every(entry => entry.status === (excess ? "pending" : "applied"))).toBe(true);
    if (excess) expect(actual.every(entry => entry.balanceAfter === 0 && entry.approvedAt === null)).toBe(true);
  });

  test("上限直前の別QR同時付与は1件だけ成立し、敗者のQRは未使用で残る", async () => {
    await fillBalance(MAX_BALANCE - 50);
    const rawToken = randomUUID();
    const secondToken = await db.paymentQrToken.create({ data: { id: createHash("sha256").update(rawToken).digest("hex"), playerId: fixture.player.id, shortCode: "00000001", expiresAt: fixture.token.expiresAt } });
    const codes = [fixture.code, `banana-points://pay/${rawToken}`];
    const results = await Promise.all(codes.map((paymentCode, n) => grantPointsFromPaymentCode({ paymentCode, points: 50, note: "parallel boundary", idempotencyKey: `${fixture.key}-${n}` })));
    expect(results.filter(result => result.success)).toHaveLength(1);
    expect(results.find(result => !result.success)).toMatchObject({ success: false, error: expect.stringContaining("上限") });
    expect(await calculatePlayerBalance(db, fixture.player.id)).toBe(MAX_BALANCE);
    const tokens = await db.paymentQrToken.findMany({ where: { id: { in: [fixture.token.id, secondToken.id] } } });
    expect(tokens.filter(token => token.usedAt === null)).toHaveLength(1);
  });
});
