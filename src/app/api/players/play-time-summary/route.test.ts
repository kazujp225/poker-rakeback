import { beforeEach, describe, expect, test, vi } from "vitest"
import { NextRequest } from "next/server"

const requireAuthMock = vi.hoisted(() => vi.fn())
const buildSummaryMock = vi.hoisted(() => vi.fn())
const dbMock = vi.hoisted(() => ({
  player: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
  },
  pokerRoom: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
  },
  promoApplication: { findMany: vi.fn() },
  session: { findMany: vi.fn() },
  country: { findMany: vi.fn() },
}))

vi.mock("@/lib/auth/require-role", () => {
  class AuthError extends Error {
    constructor(
      message: string,
      public readonly statusCode: number = 401,
    ) {
      super(message)
      this.name = "AuthError"
    }
  }

  return { AuthError, requireRole: requireAuthMock }
})
vi.mock("@/lib/db", () => ({ db: dbMock }))
vi.mock("@/lib/sessions/play-time-summary", () => ({
  buildPlayerPlayTimeSummary: buildSummaryMock,
}))

import { AuthError } from "@/lib/auth/require-role"
import { GET } from "@/app/api/players/play-time-summary/route"

const admin = {
  id: "admin-1",
  email: "admin@example.test",
  name: "Admin",
  role: "admin" as const,
}
const player = {
  id: "player-1",
  email: "player@example.test",
  name: "Player",
  role: "player" as const,
}
const shopStaff = {
  id: "staff-1",
  email: "staff@example.test",
  name: "Staff",
  role: "shop_staff" as const,
  scopeId: "room-1",
}
const scopeRoom = {
  id: "room-1",
  name: "Room One",
  countryId: "country-1",
  country: { timezone: "Asia/Manila" },
}
const ownRoomSession = {
  id: "session-1",
  roomId: "room-1",
  status: "completed",
  startedAt: new Date("2026-08-01T01:00:00.000Z"),
  endedAt: new Date("2026-08-01T02:00:00.000Z"),
  totalPlayMinutes: 60,
  currentRateLabel: "1/2 NL",
  room: scopeRoom,
  events: [],
}
const summary = { playerId: "player-1", scope: "all_target_rooms" }

function makeRequest(playerId?: string) {
  const url = new URL("http://localhost/api/players/play-time-summary")
  if (playerId !== undefined) url.searchParams.set("playerId", playerId)
  return new NextRequest(url)
}

function expectNoDatabaseAccess() {
  expect(dbMock.player.findUnique).not.toHaveBeenCalled()
  expect(dbMock.player.findFirst).not.toHaveBeenCalled()
  expect(dbMock.pokerRoom.findFirst).not.toHaveBeenCalled()
  expect(dbMock.pokerRoom.findMany).not.toHaveBeenCalled()
  expect(dbMock.promoApplication.findMany).not.toHaveBeenCalled()
  expect(dbMock.session.findMany).not.toHaveBeenCalled()
  expect(dbMock.country.findMany).not.toHaveBeenCalled()
}

beforeEach(() => {
  vi.clearAllMocks()
  requireAuthMock.mockResolvedValue(admin)
  dbMock.player.findUnique.mockResolvedValue({ id: "player-1" })
  dbMock.player.findFirst.mockResolvedValue({ id: "fallback-player" })
  dbMock.pokerRoom.findFirst.mockResolvedValue(scopeRoom)
  dbMock.pokerRoom.findMany.mockResolvedValue([])
  dbMock.promoApplication.findMany.mockResolvedValue([])
  dbMock.session.findMany.mockResolvedValue([ownRoomSession])
  dbMock.country.findMany.mockResolvedValue([])
  buildSummaryMock.mockReturnValue(summary)
})

describe("GET /api/players/play-time-summary authentication", () => {
  test("未認証のAuthErrorを401で返しDBへアクセスしない", async () => {
    requireAuthMock.mockRejectedValue(new AuthError("ログインが必要です", 401))

    const response = await GET(makeRequest("player-1"))

    expect(response.status).toBe(401)
    expectNoDatabaseAccess()
  })

  test("401以外のAuthErrorもstatusCodeを維持する", async () => {
    requireAuthMock.mockRejectedValue(new AuthError("権限がありません", 403))

    const response = await GET(makeRequest("player-1"))

    expect(response.status).toBe(403)
    expectNoDatabaseAccess()
  })

  test("認証処理の通常例外はメッセージを隠した500にする", async () => {
    requireAuthMock.mockRejectedValue(new Error("session database unavailable"))

    const response = await GET(makeRequest("player-1"))

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: "稼働時間の取得に失敗しました" })
    expectNoDatabaseAccess()
  })
})

describe("GET /api/players/play-time-summary role boundaries", () => {
  test("プレイヤーはquery指定なしで自分のIDだけを使う", async () => {
    requireAuthMock.mockResolvedValue(player)

    const response = await GET(makeRequest())

    expect(response.status).toBe(200)
    expect(requireAuthMock).toHaveBeenCalledWith("admin", "shop_staff", "player")
    expect(dbMock.player.findUnique).toHaveBeenCalledWith({
      where: { id: "player-1" },
      select: { id: true },
    })
    expect(buildSummaryMock).toHaveBeenCalledWith(
      expect.objectContaining({ playerId: "player-1" }),
    )
  })

  test("プレイヤーによる他人ID指定をDBアクセス前に403で拒否する", async () => {
    requireAuthMock.mockResolvedValue(player)

    const response = await GET(makeRequest("player-2"))

    expect(response.status).toBe(403)
    expectNoDatabaseAccess()
  })

  test("管理者はplayerId未指定ならDBアクセス前に400で拒否する", async () => {
    const response = await GET(makeRequest())

    expect(response.status).toBe(400)
    expectNoDatabaseAccess()
  })

  test("未知ロールはplayerIdがあってもDBアクセス前に403で拒否する", async () => {
    requireAuthMock.mockResolvedValue({ ...admin, role: "auditor" })

    const response = await GET(makeRequest("player-1"))

    expect(response.status).toBe(403)
    expectNoDatabaseAccess()
  })

  test("店舗スタッフもplayerId指定を必須とする", async () => {
    requireAuthMock.mockResolvedValue(shopStaff)

    const response = await GET(makeRequest())

    expect(response.status).toBe(400)
    expectNoDatabaseAccess()
  })
})

describe("GET /api/players/play-time-summary database boundaries", () => {
  test("存在しないプレイヤーを404にして先頭プレイヤーへfallbackしない", async () => {
    dbMock.player.findUnique.mockResolvedValue(null)

    const response = await GET(makeRequest("missing-player"))

    expect(response.status).toBe(404)
    expect(dbMock.player.findUnique).toHaveBeenCalledWith({
      where: { id: "missing-player" },
      select: { id: true },
    })
    expect(dbMock.player.findFirst).not.toHaveBeenCalled()
    expect(buildSummaryMock).not.toHaveBeenCalled()
  })

  test.each([
    ["player", () => dbMock.player.findUnique],
    ["application", () => dbMock.promoApplication.findMany],
    ["session", () => dbMock.session.findMany],
    ["country", () => dbMock.country.findMany],
  ] as const)("%s queryの失敗を空の200にせず汎用500にする", async (_name, getMock) => {
    getMock().mockRejectedValue(new Error("private database failure"))

    const response = await GET(makeRequest("player-1"))

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: "稼働時間の取得に失敗しました" })
    expect(buildSummaryMock).not.toHaveBeenCalled()
  })
})

describe("GET /api/players/play-time-summary shop staff scope", () => {
  test("scopeIdがない店舗スタッフを403で拒否する", async () => {
    requireAuthMock.mockResolvedValue({ ...shopStaff, scopeId: "" })

    const response = await GET(makeRequest("player-1"))

    expect(response.status).toBe(403)
    expectNoDatabaseAccess()
    expect(buildSummaryMock).not.toHaveBeenCalled()
  })

  test("無効または存在しない店舗を403で拒否する", async () => {
    requireAuthMock.mockResolvedValue(shopStaff)
    dbMock.pokerRoom.findFirst.mockResolvedValue(null)

    const response = await GET(makeRequest("player-1"))

    expect(response.status).toBe(403)
    expect(dbMock.pokerRoom.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "room-1", status: "active" } }),
    )
    expect(dbMock.player.findUnique).not.toHaveBeenCalled()
    expect(buildSummaryMock).not.toHaveBeenCalled()
  })

  test("無効店舗ではplayerIdの存在にかかわらず403で拒否する", async () => {
    requireAuthMock.mockResolvedValue(shopStaff)
    dbMock.pokerRoom.findFirst.mockResolvedValue(null)
    dbMock.player.findUnique.mockResolvedValue(null)

    const response = await GET(makeRequest("missing-player"))

    expect(response.status).toBe(403)
    expect(dbMock.player.findUnique).not.toHaveBeenCalled()
  })

  test("店舗照合DBの失敗を403へ変換せず汎用500にする", async () => {
    requireAuthMock.mockResolvedValue(shopStaff)
    dbMock.pokerRoom.findFirst.mockRejectedValue(new Error("room database unavailable"))

    const response = await GET(makeRequest("player-1"))

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: "稼働時間の取得に失敗しました" })
    expect(buildSummaryMock).not.toHaveBeenCalled()
  })

  test("自店舗sessionも対象promotionもないプレイヤーを403で拒否する", async () => {
    requireAuthMock.mockResolvedValue(shopStaff)
    dbMock.promoApplication.findMany.mockResolvedValue([])
    dbMock.session.findMany.mockResolvedValue([])

    const response = await GET(makeRequest("player-1"))

    expect(response.status).toBe(403)
    expect(dbMock.player.findUnique).not.toHaveBeenCalled()
    expect(buildSummaryMock).not.toHaveBeenCalled()
  })

  test("active店舗でも不存在playerIdをscope外と同じ403で拒否する", async () => {
    requireAuthMock.mockResolvedValue(shopStaff)
    dbMock.player.findUnique.mockResolvedValue(null)
    dbMock.promoApplication.findMany.mockResolvedValue([])
    dbMock.session.findMany.mockResolvedValue([])

    const response = await GET(makeRequest("missing-player"))

    expect(response.status).toBe(403)
    expect(dbMock.player.findUnique).not.toHaveBeenCalled()
    expect(buildSummaryMock).not.toHaveBeenCalled()
  })

  test("別店舗sessionだけでは閲覧権限を付与しない", async () => {
    requireAuthMock.mockResolvedValue(shopStaff)
    dbMock.promoApplication.findMany.mockResolvedValue([])
    dbMock.session.findMany.mockResolvedValue([
      {
        ...ownRoomSession,
        id: "cross-room-session",
        roomId: "room-2",
        room: { ...scopeRoom, id: "room-2", name: "Room Two" },
      },
    ])

    const response = await GET(makeRequest("player-1"))

    expect(response.status).toBe(403)
    expect(buildSummaryMock).not.toHaveBeenCalled()
  })

  test("DB queryとbuilder入力をスタッフの店舗に限定する", async () => {
    requireAuthMock.mockResolvedValue(shopStaff)
    dbMock.promoApplication.findMany.mockResolvedValue([
      {
        id: "application-1",
        promotionId: "promotion-1",
        countryId: "country-1",
        visitStartDate: "2026-08-01",
        visitEndDate: "2026-08-02",
        promotion: {
          title: "Multi-room promotion",
          targetAllRooms: false,
          targetRoomIds: ["room-1", "room-2"],
        },
      },
    ])
    dbMock.session.findMany.mockResolvedValue([
      ownRoomSession,
      {
        ...ownRoomSession,
        id: "cross-room-session",
        roomId: "room-2",
        room: { ...scopeRoom, id: "room-2", name: "Room Two" },
      },
    ])

    const response = await GET(makeRequest("player-1"))

    expect(response.status).toBe(200)
    expect(dbMock.player.findUnique).not.toHaveBeenCalled()
    expect(dbMock.promoApplication.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          playerId: "player-1",
          adminStatus: { in: ["approved", "ended"] },
          OR: expect.arrayContaining([
            {
              promotion: {
                is: {
                  targetAllRooms: false,
                  targetRoomIds: { has: "room-1" },
                },
              },
            },
          ]),
        }),
      }),
    )
    expect(dbMock.promoApplication.findMany.mock.calls[0][0].where.OR).toHaveLength(2)
    expect(dbMock.session.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ playerId: "player-1", roomId: "room-1" }),
        take: 50,
      }),
    )
    expect(buildSummaryMock).toHaveBeenCalledWith(
      expect.objectContaining({
        scopeRoomId: "room-1",
        sessions: [expect.objectContaining({ id: "session-1", roomId: "room-1" })],
        rooms: [expect.objectContaining({ id: "room-1" })],
        applications: [
          expect.objectContaining({ targetRoomIds: ["room-1"] }),
        ],
      }),
    )
  })
})

describe("GET /api/players/play-time-summary response", () => {
  test("成功時に既存shapeとprivate no-storeを維持する", async () => {
    const response = await GET(makeRequest("player-1"))

    expect(response.status).toBe(200)
    expect(response.headers.get("Cache-Control")).toBe("private, no-store")
    expect(await response.json()).toEqual(summary)
  })
})

describe("GET /api/players/play-time-summary 稼働中の特典", () => {
  const tiers = (perHour: number) => ({
    minutesPerPoint: 60,
    pointsPerUnit: perHour,
    tiers: [
      { minHours: 1, intervalMinutes: 60, points: perHour },
      { minHours: 6, intervalMinutes: 60, points: perHour * 2 },
      { minHours: 8, intervalMinutes: 60, points: perHour * 3 },
    ],
  })
  const application = (id: string, status: string, rules: unknown[]) => ({
    id,
    promotionId: `promo-${id}`,
    countryId: "country-1",
    visitStartDate: "2026-09-30",
    visitEndDate: "2026-10-03",
    promotion: {
      title: id,
      kind: "promo",
      status,
      targetAllRooms: false,
      targetRoomIds: ["room-1"],
      pointCampaign: { status: "active", startDate: "2026-09-23", endDate: "2026-12-31", rules },
    },
  })

  test("稼働中のレートに合う設定を付け、終了済みの特典は付与対象外にする", async () => {
    dbMock.session.findMany.mockResolvedValue([{
      ...ownRoomSession,
      status: "active",
      startedAt: new Date("2026-09-30T10:45:00.000Z"),
      endedAt: null,
      currentRateLabel: "50/100",
    }])
    dbMock.promoApplication.findMany.mockResolvedValue([
      application("masters", "active", [
        { id: "rule-common", type: "continuous", targetRateLabels: [], params: { tiers: [{ minHours: 100, intervalMinutes: 60, points: 1 }] } },
        { id: "rule-25-50", type: "continuous", targetRateLabels: ["25/50"], params: tiers(25) },
        { id: "rule-50-100", type: "continuous", targetRateLabels: ["50/100"], params: tiers(50) },
      ]),
      application("archived", "archived", [
        { id: "rule-old", type: "continuous", targetRateLabels: [], params: tiers(50) },
      ]),
      application("buyin-only", "active", [
        { id: "rule-buyin", type: "per_buyin", targetRateLabels: ["50/100"], params: { pointsPerBuyin: 200 } },
      ]),
    ])
    buildSummaryMock.mockReturnValue({
      playerId: "player-1",
      promotions: [{ applicationId: "masters" }, { applicationId: "archived" }, { applicationId: "buyin-only" }],
    })

    const response = await GET(makeRequest("player-1"))
    const body = await response.json()

    expect(body.promotions).toEqual([
      { applicationId: "masters", activeGrant: { eligible: true, continuousParams: tiers(50) } },
      { applicationId: "archived", activeGrant: { eligible: false, continuousParams: null } },
      { applicationId: "buyin-only", activeGrant: { eligible: true, continuousParams: null } },
    ])
  })

  test("稼働中に選んだ特典以外は、付与対象にしない", async () => {
    dbMock.session.findMany.mockResolvedValue([{
      ...ownRoomSession,
      status: "active",
      promoApplicationId: "masters",
      startedAt: new Date("2026-09-30T10:45:00.000Z"),
      endedAt: null,
      currentRateLabel: "50/100",
    }])
    dbMock.promoApplication.findMany.mockResolvedValue([
      application("masters", "active", [
        { id: "rule-50-100", type: "continuous", targetRateLabels: ["50/100"], params: tiers(50) },
      ]),
      application("buyin-only", "active", [
        { id: "rule-buyin", type: "per_buyin", targetRateLabels: ["50/100"], params: { pointsPerBuyin: 200 } },
      ]),
    ])
    buildSummaryMock.mockReturnValue({
      playerId: "player-1",
      promotions: [{ applicationId: "masters" }, { applicationId: "buyin-only" }],
    })

    const body = await (await GET(makeRequest("player-1"))).json()

    expect(body.promotions).toEqual([
      { applicationId: "masters", activeGrant: { eligible: true, continuousParams: tiers(50) } },
      { applicationId: "buyin-only", activeGrant: { eligible: false, continuousParams: null } },
    ])
  })
})
