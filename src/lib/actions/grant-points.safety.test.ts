import { beforeEach, expect, test, vi } from "vitest";
import { Prisma } from "@/generated/prisma/client";
const mocks = vi.hoisted(() => ({ prior: vi.fn(), create: vi.fn(), transaction: vi.fn(), balance: vi.fn() }));
vi.mock("@/lib/auth/require-role", () => ({ requireAdmin: vi.fn(async () => ({ id: "admin-1", role: "admin" })) }));
vi.mock("@/lib/db", () => ({ db: { pointLedgerEntry: { findUnique: mocks.prior }, $transaction: mocks.transaction } }));
vi.mock("@/lib/points/balance", () => ({ calculatePlayerBalance: mocks.balance, lockPlayerBalance: vi.fn() }));
import { grantPointsToPlayer } from "./grant-points";
const input = { playerId: "player-1", points: 100, note: "修正確認", idempotencyKey: "grant-safety-1" };
beforeEach(() => {
  vi.resetAllMocks();
  mocks.prior.mockResolvedValue(null);
  mocks.balance.mockResolvedValue(1000);
  mocks.create.mockResolvedValue({ id: "entry-1" });
  mocks.transaction.mockImplementation(async (operation: (tx: unknown) => unknown) => operation({
    pointLedgerEntry: { findUnique: mocks.prior, aggregate: vi.fn(async () => ({ _max: { expiresAt: null } })), create: mocks.create, updateMany: vi.fn() },
    admin: { findFirst: vi.fn(async () => ({ id: "admin-1" })) },
    player: { findUnique: vi.fn(async () => ({ status: "active" })) },
  }));
});

test.each([
  new Error("internal database host and query details"),
  new Prisma.PrismaClientInitializationError("internal database host and query details", "7.10.0"),
  new Prisma.PrismaClientUnknownRequestError("internal database host and query details", { clientVersion: "7.10.0" }),
])("DB障害の詳細をプレイヤー付与レスポンスに露出しない (%s)", async error => {
  mocks.prior.mockRejectedValue(error);
  expect(await grantPointsToPlayer(input)).toEqual({ success: false, error: "ポイント付与に失敗しました" });
});

test("DB整数上限を超える入力は書込み前に拒否する", async () => {
  const result = await grantPointsToPlayer({ ...input, points: 2_147_483_648 });
  expect(result.success).toBe(false);
  expect(mocks.transaction).not.toHaveBeenCalled();
});

test("付与後残高がDB整数上限を超える場合は台帳へ書き込まない", async () => {
  mocks.balance.mockResolvedValue(2_147_483_647);
  const result = await grantPointsToPlayer(input);
  expect(result.success).toBe(false);
  expect(mocks.create).not.toHaveBeenCalled();
});

test("通常の管理者付与は残高付きの成功結果を返す", async () => {
  expect(await grantPointsToPlayer(input)).toEqual({ success: true, data: { entryId: "entry-1", balanceAfter: 1100 } });
});
