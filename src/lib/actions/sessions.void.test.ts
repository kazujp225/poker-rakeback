import { beforeEach, expect, test, vi } from "vitest"

const requireAuthMock = vi.hoisted(() => vi.fn())
const tx = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  session: { findUnique: vi.fn(), updateMany: vi.fn() },
  sessionEvent: { create: vi.fn() },
  pointLedgerEntry: { findMany: vi.fn(), updateMany: vi.fn() },
  promoApplication: { findFirst: vi.fn() },
  pointRule: { findMany: vi.fn() },
}))
const dbMock = vi.hoisted(() => ({ $transaction: vi.fn() }))

vi.mock("@/lib/db", () => ({ db: dbMock }))
vi.mock("@/lib/auth/require-role", () => ({
  requireAuth: requireAuthMock,
  requireAdmin: vi.fn(),
  requireRole: vi.fn(),
  requireShopStaff: vi.fn(),
  requireShopContext: vi.fn(),
}))

import { assignSessionPromo, voidSession } from "./sessions"

const admin = { id: "admin-1", role: "admin" as const, email: "a@example.com", name: "A" }
const session = {
  id: "session-1",
  playerId: "player-1",
  status: "completed",
  endedAt: new Date("2026-11-03T12:18:00Z"),
  startedAt: new Date("2026-11-03T09:01:00Z"),
  roomId: "prime",
  promoApplicationId: null,
  room: { countryId: "ph", country: { timezone: "Asia/Manila" } },
}

beforeEach(() => {
  vi.clearAllMocks()
  requireAuthMock.mockResolvedValue(admin)
  tx.$queryRaw.mockResolvedValue([])
  tx.session.findUnique.mockImplementation(async (args: { select?: unknown }) => (
    args.select ? { id: session.id, playerId: session.playerId } : session
  ))
  tx.session.updateMany.mockResolvedValue({ count: 1 })
  tx.sessionEvent.create.mockResolvedValue({ id: "event-1" })
  tx.pointLedgerEntry.updateMany.mockResolvedValue({ count: 1 })
  dbMock.$transaction.mockImplementation(async (operation: (client: typeof tx) => Promise<unknown>) => operation(tx))
})

test("管理者以外は稼働を取り消せない", async () => {
  requireAuthMock.mockResolvedValue({ ...admin, role: "player" })

  await expect(voidSession({ sessionId: "session-1", reason: "誤記録" })).resolves.toEqual({
    success: false,
    error: "稼働を取り消せるのは管理者のみです",
  })
  expect(dbMock.$transaction).not.toHaveBeenCalled()
})

test("取り消しは稼働を残し、保留の付与だけ却下する", async () => {
  tx.pointLedgerEntry.findMany.mockResolvedValue([
    { id: "pending-1", note: "保留", entryType: "grant", status: "pending" },
    { id: "applied-1", note: "確定", entryType: "grant", status: "applied" },
  ])

  await expect(voidSession({ sessionId: "session-1", reason: "同じ時刻の誤記録" })).resolves.toEqual({
    success: true,
    data: { rejectedPending: 1, keptConfirmed: 1 },
  })
  expect(tx.session.updateMany).toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({ status: "voided", currentTableId: null, currentSeatNo: null }),
  }))
  expect(tx.pointLedgerEntry.updateMany).toHaveBeenCalledTimes(1)
  expect(tx.pointLedgerEntry.updateMany).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ id: "pending-1", status: "pending" }),
    data: expect.objectContaining({ status: "rejected" }),
  }))
})

test("特典の指定は他特典の保留だけ却下し、確定済みは残す", async () => {
  tx.promoApplication.findFirst.mockResolvedValue({
    id: "house",
    countryId: "ph",
    visitStartDate: "2026-11-01",
    visitEndDate: "2026-11-05",
    promotionId: "promo-house",
    promotion: { id: "promo-house", targetAllRooms: true, targetRoomIds: [] },
  })
  tx.pointLedgerEntry.findMany.mockResolvedValue([
    { id: "other-pending", note: null, entryType: "grant", status: "pending", relatedRuleId: "rule-other" },
    { id: "other-applied", note: null, entryType: "grant", status: "applied", relatedRuleId: "rule-other" },
    { id: "own-pending", note: null, entryType: "grant", status: "pending", relatedRuleId: "rule-house" },
  ])
  tx.pointRule.findMany.mockResolvedValue([
    { id: "rule-other", campaign: { promotionId: "promo-other" } },
    { id: "rule-house", campaign: { promotionId: "promo-house" } },
  ])

  const result = await assignSessionPromo({ sessionId: "session-1", promoApplicationId: "house" })

  expect(result).toEqual({ success: true, data: { rejectedPending: 1, keptConfirmed: 1, countedOnPromo: true } })
  expect(tx.session.updateMany).toHaveBeenCalledWith(expect.objectContaining({
    data: { promoApplicationId: "house" },
  }))
  expect(tx.pointLedgerEntry.updateMany).toHaveBeenCalledTimes(1)
  expect(tx.pointLedgerEntry.updateMany).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ id: "other-pending" }),
  }))
})
