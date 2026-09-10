import { beforeEach, afterEach, describe, expect, test, vi } from "vitest"

const requireAuthMock = vi.hoisted(() => vi.fn())
const lockPlayerBalanceMock = vi.hoisted(() => vi.fn())
const calculatePlayerBalanceMock = vi.hoisted(() => vi.fn())

const txMock = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  admin: { findFirst: vi.fn() },
  player: { findFirst: vi.fn(), update: vi.fn() },
  shopStaff: { findFirst: vi.fn() },
  session: { findUnique: vi.fn(), updateMany: vi.fn() },
  sessionEvent: { create: vi.fn() },
  unapprovedPointAllocation: { findMany: vi.fn(), update: vi.fn() },
  promoApplication: { findMany: vi.fn() },
  pointLedgerEntry: {
    findMany: vi.fn(),
    create: vi.fn(),
    createMany: vi.fn(),
    updateMany: vi.fn(),
  },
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
vi.mock("@/lib/points/balance", () => ({
  lockPlayerBalance: lockPlayerBalanceMock,
  calculatePlayerBalance: calculatePlayerBalanceMock,
}))

import { endSession } from "@/lib/actions/sessions"

const serverNow = new Date("2026-08-28T12:00:00.000Z")
const admin = { id: "admin-1", email: "a@example.com", name: "A", role: "admin" as const }

function sessionWithPlayMinutes(minutes: number) {
  const startedAt = new Date(serverNow.getTime() - minutes * 60 * 1000)
  return {
    id: "session-1",
    playerId: "player-1",
    roomId: "room-1",
    status: "active",
    startedAt,
    endedAt: null,
    room: { id: "room-1" },
    events: [{ eventType: "start", occurredAt: startedAt, rateLabel: "1/2" }],
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(serverNow)
  requireAuthMock.mockResolvedValue(admin)
  txMock.admin.findFirst.mockResolvedValue({ id: "admin-1" })
  txMock.session.updateMany.mockResolvedValue({ count: 1 })
  txMock.unapprovedPointAllocation.findMany.mockResolvedValue([])
  txMock.promoApplication.findMany.mockResolvedValue([])
  txMock.pointLedgerEntry.findMany.mockResolvedValue([])
  txMock.pointLedgerEntry.updateMany.mockResolvedValue({ count: 0 })
  calculatePlayerBalanceMock.mockResolvedValue(100)
  dbMock.$transaction.mockImplementation(
    async (operation: (tx: typeof txMock) => Promise<unknown>) => operation(txMock),
  )
})

afterEach(() => {
  vi.useRealTimers()
})

describe("point2_activate approval boundary", () => {
  test("ミッション完了ポイントはpendingで起票し残高へ即時反映しない", async () => {
    const session = sessionWithPlayMinutes(60)
    txMock.session.findUnique.mockResolvedValue(session)
    txMock.unapprovedPointAllocation.findMany.mockResolvedValue([
      {
        id: "mission-1",
        playerId: "player-1",
        status: "active",
        requiredHours: 1,
        completedHours: 0,
        pointsPerHour: 100,
        totalPoints: 100,
        remainingPoints: 100,
        activatedAt: null,
        createdAt: serverNow,
      },
    ])

    await expect(endSession("session-1")).resolves.toEqual({
      success: true,
      data: undefined,
    })

    expect(txMock.pointLedgerEntry.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          entryType: "point2_activate",
          pointsDelta: 100,
          status: "pending",
          balanceAfter: 0,
        }),
      }),
    )
  })

  test("進捗のみの行はdelta0のapplied監査ログのままにする", async () => {
    const session = sessionWithPlayMinutes(30)
    txMock.session.findUnique.mockResolvedValue(session)
    txMock.unapprovedPointAllocation.findMany.mockResolvedValue([
      {
        id: "mission-1",
        playerId: "player-1",
        status: "active",
        requiredHours: 2,
        completedHours: 0,
        pointsPerHour: 100,
        totalPoints: 200,
        remainingPoints: 200,
        activatedAt: null,
        createdAt: serverNow,
      },
    ])

    await endSession("session-1")

    expect(txMock.pointLedgerEntry.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          entryType: "point2_activate",
          pointsDelta: 0,
          status: "applied",
          balanceAfter: 100,
        }),
      }),
    )
  })
})

describe("expiry refresh guard", () => {
  test("短時間の稼働では既存台帳のexpiresAtを更新しない", async () => {
    txMock.session.findUnique.mockResolvedValue(sessionWithPlayMinutes(1))

    await endSession("session-1")

    expect(txMock.pointLedgerEntry.updateMany).not.toHaveBeenCalled()
  })

  test("十分な稼働では期限が実際に延びる行だけを更新する", async () => {
    txMock.session.findUnique.mockResolvedValue(sessionWithPlayMinutes(60))

    await endSession("session-1")

    const expiresAt = new Date(serverNow.getTime() + 365 * 24 * 60 * 60 * 1000)
    expect(txMock.pointLedgerEntry.updateMany).toHaveBeenCalledWith({
      where: {
        playerId: "player-1",
        status: { in: ["applied", "approved", "pending"] },
        expiresAt: { gt: serverNow, lt: expiresAt },
      },
      data: { expiresAt },
    })
  })
})
