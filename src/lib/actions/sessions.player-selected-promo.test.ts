import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { buildPlayerPlayTimeSummary, type PlayTimePromoApplication } from "@/lib/sessions/play-time-summary"

const requireAuthMock = vi.hoisted(() => vi.fn())
const requireAdminMock = vi.hoisted(() => vi.fn())
const tx = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  $executeRaw: vi.fn(),
  admin: { findFirst: vi.fn() },
  player: { findFirst: vi.fn(), update: vi.fn() },
  session: { findFirst: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
  sessionEvent: { create: vi.fn() },
  sessionBuyin: { create: vi.fn() },
  pokerTable: { findFirst: vi.fn() },
  promoApplication: { findMany: vi.fn() },
  country: { findMany: vi.fn() },
  unapprovedPointAllocation: { findMany: vi.fn() },
  pointLedgerEntry: { create: vi.fn(), createMany: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), updateMany: vi.fn() },
}))
const db = vi.hoisted(() => ({
  $transaction: vi.fn(),
  contentItem: { findUnique: vi.fn() },
  session: { findMany: vi.fn() },
  pointLedgerEntry: { groupBy: vi.fn() },
}))

vi.mock("@/lib/db", () => ({ db }))
vi.mock("@/lib/auth/require-role", () => ({
  requireAuth: requireAuthMock,
  requireAdmin: requireAdminMock,
  requireRole: vi.fn(),
  requireShopStaff: vi.fn(),
  requireShopContext: vi.fn(),
}))
vi.mock("@/lib/points/balance", () => ({
  lockPlayerBalance: vi.fn(),
  calculatePlayerBalance: vi.fn(),
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))

import { endSession, startSession } from "./sessions"
import { getPromoReportData } from "./content"

const player = { id: "kenya", email: "kenya@example.com", name: "KENYA", role: "player" as const }
const startedAt = new Date("2026-11-03T09:01:00Z")
const endedAt = new Date("2026-11-03T12:18:00Z")
const promos = [
  { id: "app-banana", promotionId: "promo-banana", title: "Poker Bananaポイントサービスのご案内" },
  { id: "app-common", promotionId: "promo-common", title: "フィリピン3店舗共通" },
  { id: "app-house", promotionId: "promo-house", title: "【マニラ】シェアハウス" },
  { id: "app-friends", promotionId: "promo-friends", title: "海外友達紹介" },
] as const

function application(promo: (typeof promos)[number], rules: Array<Record<string, unknown>> = []) {
  return {
    id: promo.id,
    playerId: player.id,
    promotionId: promo.promotionId,
    countryId: "ph",
    createdAt: startedAt,
    visitStartDate: "2026-11-01",
    visitEndDate: "2026-11-05",
    promotion: {
      id: promo.promotionId,
      title: promo.title,
      kind: "promo",
      status: "active",
      targetAllRooms: false,
      targetRoomIds: ["prime"],
      pointCampaign: {
        id: `campaign-${promo.promotionId}`,
        status: "active",
        startDate: "2026-11-01",
        endDate: "2026-11-30",
        rules,
      },
    },
  }
}

function continuous(ruleId: string) {
  return {
    id: ruleId,
    type: "continuous",
    status: "active",
    targetRoomIds: [],
    targetRateLabels: [],
    createdAt: startedAt,
    params: { tiers: [{ minHours: 0, intervalMinutes: 60, points: 100 }] },
  }
}

function achievement(ruleId: string) {
  return {
    id: ruleId,
    type: "achievement",
    status: "active",
    targetRoomIds: [],
    targetRateLabels: [],
    createdAt: startedAt,
    params: { milestones: [{ thresholdHours: 1, points: 10 }, { thresholdHours: 10, points: 999 }] },
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(endedAt)
  requireAuthMock.mockResolvedValue(player)
  requireAdminMock.mockResolvedValue({ id: "admin-1", role: "admin" })
  tx.$queryRaw.mockResolvedValue([{ status: "active" }])
  tx.player.findFirst.mockResolvedValue({ id: player.id })
  tx.session.findFirst.mockResolvedValue(null)
  tx.session.findMany.mockResolvedValue([])
  tx.session.create.mockResolvedValue({ id: "session-kenya" })
  tx.session.updateMany.mockResolvedValue({ count: 1 })
  tx.pokerTable.findFirst.mockResolvedValue({
    id: "table-1",
    seatCount: 9,
    room: { countryId: "ph", country: { timezone: "Asia/Manila" } },
    rateOption: { id: "rate-1", status: "active", label: "1/2", amountMinor: 200, currencyCode: "PHP" },
    rateOptions: [{ id: "rate-1", status: "active", label: "1/2", amountMinor: 200, currencyCode: "PHP" }],
  })
  tx.promoApplication.findMany.mockImplementation(async (args: { where?: { id?: string } }) => {
    const rows = promos.map((promo) => application(promo, [continuous(`rule-${promo.promotionId}`), achievement(`bonus-${promo.promotionId}`)]))
    return args.where?.id ? rows.filter((row) => row.id === args.where?.id) : rows
  })
  tx.country.findMany.mockResolvedValue([{ id: "ph", timezone: "Asia/Manila" }])
  tx.unapprovedPointAllocation.findMany.mockResolvedValue([])
  tx.pointLedgerEntry.findMany.mockResolvedValue([])
  tx.pointLedgerEntry.updateMany.mockResolvedValue({ count: 0 })
  tx.pointLedgerEntry.createMany.mockImplementation(async (call: { data: Array<Record<string, unknown>> }) => {
    tx.pointLedgerEntry.findUnique.mockResolvedValue({
      id: "bonus-1",
      ...call.data[0],
      relatedSessionId: "session-kenya",
    })
    return { count: 1 }
  })
  tx.session.findUnique.mockImplementation(async (args: { select?: unknown }) => {
    if (args.select) return { id: "session-kenya", playerId: player.id }
    return {
      id: "session-kenya",
      playerId: player.id,
      roomId: "prime",
      status: "active",
      startedAt,
      endedAt: null,
      promoApplicationId: "app-banana",
      room: { id: "prime", countryId: "ph", country: { timezone: "Asia/Manila" } },
      events: [{ id: "start", eventType: "start", occurredAt: startedAt, rateLabel: "1/2", createdAt: startedAt }],
    }
  })
  db.$transaction.mockImplementation(async (operation: (client: typeof tx) => Promise<unknown>) => operation(tx))
  db.pointLedgerEntry.groupBy.mockResolvedValue([])
})

afterEach(() => {
  vi.useRealTimers()
})

test("マイページで Poker Banana を選ぶと、その申込だけを稼働に保存する", async () => {
  const result = await startSession({
    roomId: "prime",
    tableId: "table-1",
    seatNo: 1,
    startedAt: endedAt.toISOString(),
    promoApplicationId: "app-banana",
  })

  expect(result).toEqual({ success: true, data: { sessionId: "session-kenya" } })
  expect(tx.promoApplication.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ id: "app-banana", playerId: "kenya", adminStatus: "approved" }),
  }))
  expect(tx.session.create).toHaveBeenCalledWith({
    data: expect.objectContaining({
      playerId: "kenya",
      roomId: "prime",
      promoApplicationId: "app-banana",
    }),
  })
})

test("終了時の付与と達成報酬は、選んだ Poker Banana だけに作る", async () => {
  tx.session.findMany.mockResolvedValue([
    {
      roomId: "prime",
      promoApplicationId: "app-banana",
      startedAt,
      endedAt,
      totalPlayMinutes: 197,
      events: [],
    },
    {
      roomId: "prime",
      promoApplicationId: "app-house",
      startedAt,
      endedAt,
      totalPlayMinutes: 1200,
      events: [],
    },
  ])

  await expect(endSession("session-kenya")).resolves.toEqual({ success: true, data: undefined })

  const grants = tx.pointLedgerEntry.create.mock.calls.map(([call]) => call.data)
  expect(grants).toHaveLength(1)
  expect(grants[0]).toMatchObject({
    entryType: "grant",
    relatedRuleId: "rule-promo-banana",
    note: expect.stringContaining("Poker Bananaポイントサービスのご案内"),
  })
  const bonuses = tx.pointLedgerEntry.createMany.mock.calls.map(([call]) => call.data[0])
  expect(bonuses).toEqual([
    expect.objectContaining({ entryType: "grant_bonus", pointsDelta: 10, relatedRuleId: "bonus-promo-banana" }),
  ])
})

function kenyaSession(promoApplicationId: string | null) {
  return {
    id: "session-kenya",
    playerId: "kenya",
    promoApplicationId,
    startedAt,
    endedAt,
    totalPlayMinutes: 197,
    player: { id: "kenya", realNameAlpha: "KENYA NAKAMURA", screenName: "KENYA" },
    room: { name: "PrimePokerClub", country: { timezone: "Asia/Manila" } },
    ledger: [],
    events: [],
    _count: { buyins: 0 },
  }
}

async function reportsFor(promoApplicationId: string | null) {
  db.session.findMany.mockResolvedValue([kenyaSession(promoApplicationId)])
  const titles: string[] = []
  for (const promo of promos) {
    db.contentItem.findUnique.mockResolvedValue({
      id: promo.promotionId,
      targetAllRooms: false,
      targetRoomIds: ["prime"],
      pointCampaign: { rules: [{ id: `rule-${promo.promotionId}`, type: "continuous", status: "active", params: {} }] },
      promoApplications: [{ id: promo.id, playerId: "kenya", visitStartDate: "2026-11-01", visitEndDate: "2026-11-05" }],
    })
    const report = await getPromoReportData(promo.promotionId)
    if (report.records.length > 0) titles.push(promo.title)
  }
  return titles
}

test("指定済みの稼働は、管理レポートでは選んだ特典の1行だけになる", async () => {
  await expect(reportsFor("app-banana")).resolves.toEqual(["Poker Bananaポイントサービスのご案内"])
})

test("特典未指定の昨日の稼働は4特典に出て、指定後は Poker Banana だけになる", async () => {
  await expect(reportsFor(null)).resolves.toEqual(promos.map((promo) => promo.title))
  await expect(reportsFor("app-banana")).resolves.toEqual(["Poker Bananaポイントサービスのご案内"])
})

test("稼働時間も、選んだ特典だけに分数が乗り、全期間の合計には残る", () => {
  const applications: PlayTimePromoApplication[] = promos.map((promo) => ({
    id: promo.id,
    promotionId: promo.promotionId,
    promotionTitle: promo.title,
    countryId: "ph",
    visitStartDate: "2026-11-01",
    visitEndDate: "2026-11-05",
    targetAllRooms: false,
    targetRoomIds: ["prime"],
  }))
  const summary = buildPlayerPlayTimeSummary({
    playerId: "kenya",
    applications,
    rooms: [{ id: "prime", name: "PrimePokerClub", countryId: "ph", timezone: "Asia/Manila" }],
    now: endedAt,
    sessions: [{
      id: "session-kenya",
      roomId: "prime",
      status: "completed",
      startedAt,
      endedAt,
      totalPlayMinutes: 197,
      promoApplicationId: "app-banana",
      events: [
        { eventType: "start", occurredAt: startedAt, rateLabel: "1/2" },
        { eventType: "end", occurredAt: endedAt },
      ],
    }],
  })

  expect(summary.promotions.filter((promo) => promo.totalMinutes > 0).map((promo) => promo.promotionTitle)).toEqual([
    "Poker Bananaポイントサービスのご案内",
  ])
  expect(summary.overall.totalMinutes).toBeGreaterThan(0)
})
