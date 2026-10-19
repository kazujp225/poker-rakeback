import { beforeEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), findMany: vi.fn() }));
vi.mock("@/lib/auth/require-role", () => ({ requireAuth: mocks.auth, requireAdmin: vi.fn(), requirePlayer: vi.fn(), requireRole: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { pointLedgerEntry: { findMany: mocks.findMany } } }));
import { getPointHistory } from "./points";

beforeEach(() => { vi.resetAllMocks(); mocks.auth.mockResolvedValue({ id: "player-1", role: "player" }); mocks.findMany.mockResolvedValue([]); });

test.each([["grant", { gt: 0 }], ["deduct", { lt: 0 }]] as const)("本人の%s履歴をサーバー側で絞り込む", async (direction, pointsDelta) => {
  await getPointHistory("player-1", { direction, limit: 30 });
  expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { playerId: "player-1", pointsDelta }, take: 30 }));
});
test("他人の履歴を閲覧できない", async () => {
  await expect(getPointHistory("another-player", { direction: "deduct" })).rejects.toThrow("このポイント履歴を閲覧する権限がありません");
  expect(mocks.findMany).not.toHaveBeenCalled();
});
test("既定のすべて表示は従来どおり絞り込まない", async () => {
  await getPointHistory("player-1");
  expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { playerId: "player-1" } }));
});
