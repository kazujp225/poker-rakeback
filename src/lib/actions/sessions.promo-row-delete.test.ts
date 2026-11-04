import { beforeEach, expect, test, vi } from "vitest"

const requireAuthMock = vi.hoisted(() => vi.fn())
const balanceMock = vi.hoisted(() => vi.fn())
const tx = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  session: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  sessionEvent: { create: vi.fn() },
  sessionPromoExclusion: { findMany: vi.fn(), createMany: vi.fn() },
  promoApplication: { findMany: vi.fn() },
  pointLedgerEntry: { findMany: vi.fn(), createMany: vi.fn(), updateMany: vi.fn() },
  pointRule: { findMany: vi.fn() },
}))
const db = vi.hoisted(() => ({ $transaction: vi.fn() }))

vi.mock("@/lib/db", () => ({ db }))
vi.mock("@/lib/auth/require-role", () => ({
  requireAuth: requireAuthMock,
  requireAdmin: vi.fn(),
  requireRole: vi.fn(),
  requireShopStaff: vi.fn(),
  requireShopContext: vi.fn(),
}))
vi.mock("@/lib/points/balance", () => ({
  lockPlayerBalance: vi.fn(),
  calculatePlayerBalance: balanceMock,
}))

import { removeSessionFromPromo } from "./sessions"

const startedAt = new Date("2026-11-03T09:01:00Z")
const endedAt = new Date("2026-11-03T12:18:00Z")
const promos = [
  ["app-banana", "promo-banana", "Poker Banana"],
  ["app-house", "promo-house", "シェアハウス"],
  ["app-friends", "promo-friends", "友達紹介"],
  ["app-common", "promo-common", "3店舗共通"],
] as const

function applications() {
  return promos.map(([id, promotionId, title]) => ({
    id,
    promotionId,
    countryId: "ph",
    visitStartDate: "2026-11-01",
    visitEndDate: "2026-11-05",
    promotion: { id: promotionId, title, targetAllRooms: false, targetRoomIds: ["prime"] },
  }))
}

function session(promoApplicationId: string | null) {
  return {
    id: "session-kenya",
    playerId: "kenya",
    roomId: "prime",
    status: "completed",
    promoApplicationId,
    startedAt,
    endedAt,
    room: { country: { timezone: "Asia/Manila" } },
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  requireAuthMock.mockResolvedValue({ id: "admin-1", role: "admin", email: "a@example.com", name: "A" })
  balanceMock.mockResolvedValue(500)
  tx.$queryRaw.mockResolvedValue([])
  tx.session.updateMany.mockResolvedValue({ count: 1 })
  tx.session.update.mockResolvedValue({})
  tx.sessionPromoExclusion.findMany.mockResolvedValue([])
  tx.sessionPromoExclusion.createMany.mockResolvedValue({ count: 1 })
  tx.pointLedgerEntry.updateMany.mockResolvedValue({ count: 1 })
  tx.pointLedgerEntry.createMany.mockResolvedValue({ count: 1 })
  tx.promoApplication.findMany.mockResolvedValue(applications())
  tx.pointRule.findMany.mockResolvedValue([
    { id: "rule-banana", campaign: { promotionId: "promo-banana" } },
    { id: "rule-house", campaign: { promotionId: "promo-house" } },
  ])
  db.$transaction.mockImplementation(async (operation: (client: typeof tx) => Promise<unknown>) => operation(tx))
})

function useSession(promoApplicationId: string | null) {
  tx.session.findUnique.mockImplementation(async (args: { select?: { endedAt?: boolean; playerId?: boolean }; include?: unknown }) => {
    if (args.select?.playerId && !args.include) return { playerId: "kenya" }
    if (args.select?.endedAt) return { endedAt }
    return session(promoApplicationId)
  })
}

test("4行のうち1特典を削除すると、その確定ポイントだけ戻して他の3行は残す", async () => {
  useSession(null)
  tx.pointLedgerEntry.findMany.mockResolvedValue([
    { id: "banana", playerId: "kenya", pointsDelta: 100, status: "applied", note: null, entryType: "grant", relatedRuleId: "rule-banana" },
    { id: "house", playerId: "kenya", pointsDelta: 40, status: "applied", note: null, entryType: "grant", relatedRuleId: "rule-house" },
    { id: "plain", playerId: "kenya", pointsDelta: 7, status: "applied", note: "test-live", entryType: "grant", relatedRuleId: null },
  ])

  await expect(removeSessionFromPromo({ sessionId: "session-kenya", promotionId: "promo-banana" })).resolves.toEqual({
    success: true,
    data: { voided: false, reversedPoints: 100, rejectedPending: 0 },
  })
  expect(tx.session.updateMany).not.toHaveBeenCalled()
  expect(tx.sessionPromoExclusion.createMany).toHaveBeenCalledWith(expect.objectContaining({
    data: [expect.objectContaining({ promoApplicationId: "app-banana", excludedByAdminId: "admin-1" })],
  }))
  expect(tx.pointLedgerEntry.createMany).toHaveBeenCalledTimes(1)
  expect(tx.pointLedgerEntry.createMany).toHaveBeenCalledWith(expect.objectContaining({
    data: [expect.objectContaining({ entryType: "adjust", pointsDelta: -100, balanceAfter: 400, relatedSessionId: "session-kenya" })],
  }))
})

test("最後の特典を削除すると稼働を取り消し、紐づかない付与も戻す", async () => {
  useSession(null)
  tx.promoApplication.findMany.mockResolvedValue([applications()[0]])
  tx.pointLedgerEntry.findMany.mockResolvedValue([
    { id: "plain", playerId: "kenya", pointsDelta: 7, status: "applied", note: "test-live20260908-session-3", entryType: "grant", relatedRuleId: null },
  ])

  await expect(removeSessionFromPromo({ sessionId: "session-kenya", promotionId: "promo-banana" })).resolves.toEqual({
    success: true,
    data: { voided: true, reversedPoints: 7, rejectedPending: 0 },
  })
  expect(tx.session.updateMany).toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({ status: "voided" }),
  }))
  expect(tx.pointLedgerEntry.createMany).toHaveBeenCalledWith(expect.objectContaining({
    data: [expect.objectContaining({ pointsDelta: -7, balanceAfter: 493 })],
  }))
})

test("特典を固定した稼働の行を削除すると、稼働全体を取り消す", async () => {
  useSession("app-banana")
  tx.pointLedgerEntry.findMany.mockResolvedValue([
    { id: "banana", playerId: "kenya", pointsDelta: 100, status: "applied", note: null, entryType: "grant", relatedRuleId: "rule-banana" },
  ])

  const result = await removeSessionFromPromo({ sessionId: "session-kenya", promotionId: "promo-banana" })

  expect(result).toMatchObject({ success: true, data: { voided: true, reversedPoints: 100 } })
  expect(tx.sessionPromoExclusion.createMany).not.toHaveBeenCalled()
})
