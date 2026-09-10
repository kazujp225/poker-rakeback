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
const startedAt = new Date(serverNow.getTime() - 60 * 60 * 1000)

function continuousRule(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    type: "continuous",
    status: "active",
    params: { tiers: [{ minHours: 0, intervalMinutes: 60, points: 100 }] },
    targetRoomIds: [],
    targetRateLabels: [],
    createdAt: serverNow,
    ...overrides,
  }
}

function promoApplication(rules: Array<Record<string, unknown>>) {
  return {
    id: "app-1",
    playerId: "player-1",
    promotionId: "promotion-1",
    createdAt: serverNow,
    visitStartDate: "2026-08-01",
    visitEndDate: "2026-12-31",
    countryId: "country-1",
    promotion: {
      id: "promotion-1",
      title: "Promo",
      kind: "promo",
      status: "active",
      targetAllRooms: true,
      targetRoomIds: [],
      pointCampaign: {
        id: "campaign-1",
        status: "active",
        startDate: "2026-08-01",
        endDate: "2026-12-31",
        rules,
      },
    },
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(serverNow)
  requireAuthMock.mockResolvedValue(admin)
  txMock.admin.findFirst.mockResolvedValue({ id: "admin-1" })
  txMock.session.updateMany.mockResolvedValue({ count: 1 })
  txMock.session.findUnique.mockResolvedValue({
    id: "session-1",
    playerId: "player-1",
    roomId: "room-1",
    status: "active",
    startedAt,
    endedAt: null,
    room: { id: "room-1", countryId: "country-1" },
    events: [{ eventType: "start", occurredAt: startedAt, rateLabel: "1/2" }],
  })
  txMock.unapprovedPointAllocation.findMany.mockResolvedValue([])
  txMock.pointLedgerEntry.findMany.mockResolvedValue([])
  txMock.pointLedgerEntry.updateMany.mockResolvedValue({ count: 0 })
  calculatePlayerBalanceMock.mockResolvedValue(0)
  dbMock.$transaction.mockImplementation(
    async (operation: (tx: typeof txMock) => Promise<unknown>) => operation(txMock),
  )
})

afterEach(() => {
  vi.useRealTimers()
})

function grantCalls() {
  return txMock.pointLedgerEntry.create.mock.calls
    .map(([call]) => call.data)
    .filter((data: { entryType: string }) => data.entryType === "grant")
}

describe("continuous rule grants", () => {
  test("同一キャンペーンの複数continuousルールで重複付与しない", async () => {
    txMock.promoApplication.findMany.mockResolvedValue([
      promoApplication([continuousRule("rule-a"), continuousRule("rule-b")]),
    ])

    await endSession("session-1")

    expect(grantCalls()).toHaveLength(1)
    expect(grantCalls()[0].pointsDelta).toBe(100)
  })

  test("他店舗のみを対象にしたcontinuousルールでは付与しない", async () => {
    txMock.promoApplication.findMany.mockResolvedValue([
      promoApplication([continuousRule("rule-a", { targetRoomIds: ["room-other"] })]),
    ])

    await endSession("session-1")

    expect(grantCalls()).toHaveLength(0)
  })

  test("対象店舗を含むルールだけが選ばれる", async () => {
    txMock.promoApplication.findMany.mockResolvedValue([
      promoApplication([
        continuousRule("rule-other", { targetRoomIds: ["room-other"] }),
        continuousRule("rule-own", { targetRoomIds: ["room-1"] }),
      ]),
    ])

    await endSession("session-1")

    expect(grantCalls()).toHaveLength(1)
    expect(grantCalls()[0].pointsDelta).toBe(100)
  })

  test("全店舗対象でも申込国と異なる店舗では付与しない", async () => {
    txMock.promoApplication.findMany.mockResolvedValue([
      { ...promoApplication([continuousRule("rule-a")]), countryId: "country-other" },
    ])

    await endSession("session-1")

    expect(grantCalls()).toHaveLength(0)
  })

  test("旧形式の小数ポイントも台帳の整数へ丸める", async () => {
    txMock.promoApplication.findMany.mockResolvedValue([
      promoApplication([
        continuousRule("rule-a", {
          params: { minutesPerPoint: 60, pointsPerUnit: 1.6 },
        }),
      ]),
    ])

    await endSession("session-1")

    expect(grantCalls()[0]).toMatchObject({
      pointsDelta: 2,
      sourceAmountMinor: 2,
    })
  })
})
