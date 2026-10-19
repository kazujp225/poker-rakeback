import { beforeEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({ admin: vi.fn(), prior: vi.fn(), create: vi.fn(), balance: vi.fn(), lock: vi.fn(), transaction: vi.fn() }));
vi.mock("@/lib/auth/require-role", () => ({ requireAdmin: mocks.admin }));
vi.mock("@/lib/db", () => ({ db: { $transaction: mocks.transaction, pointLedgerEntry: { findUnique: mocks.prior } } }));
vi.mock("@/lib/points/balance", () => ({ calculatePlayerBalance: mocks.balance, lockPlayerBalance: mocks.lock }));
import { deductPointsFromPlayer } from "./deduct-points";

const input = { playerId: "player-1", points: 100, note: "誤付与訂正", idempotencyKey: "deduct-test-key" };
const prior = { id: "entry-1", playerId: "player-1", entryType: "adjust", pointsDelta: -100, note: "誤付与訂正", createdByActorType: "admin", createdByActorId: "admin-1", balanceAfter: 900 };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.admin.mockResolvedValue({ id: "admin-1", role: "admin" });
  mocks.balance.mockResolvedValue(1000);
  mocks.prior.mockResolvedValue(null);
  mocks.create.mockResolvedValue({ id: "entry-1" });
  mocks.transaction.mockImplementation(async (work) => work({
    pointLedgerEntry: { findUnique: mocks.prior, create: mocks.create },
    admin: { findFirst: vi.fn().mockResolvedValue({ id: "admin-1" }) },
    player: { findUnique: vi.fn().mockResolvedValue({ status: "active" }) },
  }));
});

test("残高ロック後に負の調整履歴を作り、理由と管理者を記録する", async () => {
  expect(await deductPointsFromPlayer(input)).toEqual({ success: true, data: { entryId: "entry-1", balanceAfter: 900 } });
  expect(mocks.lock).toHaveBeenCalled();
  expect(mocks.lock.mock.invocationCallOrder[0]).toBeLessThan(mocks.balance.mock.invocationCallOrder[0]);
  expect(mocks.create).toHaveBeenCalledWith({ data: expect.objectContaining({
    playerId: "player-1", pointsDelta: -100, entryType: "adjust", balanceAfter: 900,
    createdByActorType: "admin", createdByActorId: "admin-1", note: input.note, status: "applied",
  }) });
  expect(mocks.create.mock.calls[0][0].data).not.toHaveProperty("expiresAt");
});

test("残高不足は減算しない", async () => {
  mocks.balance.mockResolvedValue(99);
  expect(await deductPointsFromPlayer(input)).toEqual({ success: false, error: "利用可能なポイント残高が不足しています" });
  expect(mocks.create).not.toHaveBeenCalled();
});

test("残高と同額まで減算できる", async () => {
  mocks.balance.mockResolvedValue(100);
  expect(await deductPointsFromPlayer(input)).toMatchObject({ success: true, data: { balanceAfter: 0 } });
});

test("同じ処理の再送では二重減算しない", async () => {
  mocks.prior.mockResolvedValue(prior);
  expect(await deductPointsFromPlayer(input)).toEqual({ success: true, data: { entryId: "entry-1", balanceAfter: 900 } });
  expect(mocks.balance).not.toHaveBeenCalled();
  expect(mocks.create).not.toHaveBeenCalled();
});

test("別プレイヤーや操作の処理キーを流用できない", async () => {
  mocks.prior.mockResolvedValue({ ...prior, playerId: "another-player" });
  expect((await deductPointsFromPlayer(input)).success).toBe(false);
  expect(mocks.create).not.toHaveBeenCalled();
});

test("確定応答を失っても台帳で成功を確認できる", async () => {
  mocks.transaction.mockRejectedValue(new Error("commit response lost"));
  mocks.prior.mockResolvedValue(prior);
  expect(await deductPointsFromPlayer(input)).toMatchObject({ success: true, data: { entryId: "entry-1" } });
});

test.each([0, -1, 1.5, 2147483648])("不正な減算額を拒否する: %s", async (points) => {
  expect((await deductPointsFromPlayer({ ...input, points })).success).toBe(false);
  expect(mocks.transaction).not.toHaveBeenCalled();
});

test("管理者権限がなければ減算できない", async () => {
  mocks.admin.mockRejectedValue(new Error("denied"));
  expect((await deductPointsFromPlayer(input)).success).toBe(false);
  expect(mocks.transaction).not.toHaveBeenCalled();
});

test("空の減算理由を拒否する", async () => {
  expect((await deductPointsFromPlayer({ ...input, note: " " })).success).toBe(false);
  expect(mocks.transaction).not.toHaveBeenCalled();
});
