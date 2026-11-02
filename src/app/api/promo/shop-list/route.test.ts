import { beforeEach, describe, expect, test, vi } from "vitest"

const requireShopStaffMock = vi.hoisted(() => vi.fn())
const roomFindFirstMock = vi.hoisted(() => vi.fn())
const roomFindManyMock = vi.hoisted(() => vi.fn())
const applicationFindManyMock = vi.hoisted(() => vi.fn())
const countryFindManyMock = vi.hoisted(() => vi.fn())
const sessionFindManyMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/auth/require-role", () => {
  class AuthError extends Error {
    constructor(message: string, public readonly statusCode = 401) {
      super(message)
      this.name = "AuthError"
    }
  }
  return { AuthError, requireShopStaff: requireShopStaffMock }
})
vi.mock("@/lib/db", () => ({
  db: {
    pokerRoom: { findFirst: roomFindFirstMock, findMany: roomFindManyMock },
    promoApplication: { findMany: applicationFindManyMock },
    country: { findMany: countryFindManyMock },
    session: { findMany: sessionFindManyMock },
  },
}))

import { GET } from "@/app/api/promo/shop-list/route"

const staff = {
  id: "staff-1",
  email: "staff@example.test",
  name: "Staff",
  role: "shop_staff" as const,
  scopeId: "room-own",
}

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: "application-1",
    playerId: "player-1",
    promotionId: "promotion-1",
    countryId: "country-own",
    passportImageKey: "passport-key",
    flightTicketImageKey: "flight-key",
    visitStartDate: "2026-09-01",
    visitEndDate: "2026-09-03",
    adminStatus: "approved",
    adminReviewedAt: new Date("2026-08-01T00:00:00.000Z"),
    updatedAt: new Date("2026-08-01T00:00:00.000Z"),
    createdAt: new Date("2026-07-01T00:00:00.000Z"),
    shopApprovals: [{ id: "shop-approval-1" }],
    player: {
      id: "player-1",
      screenName: "screen",
      realNameAlpha: "Real Name",
      kycVerifications: [{ id: "kyc-approved-1" }],
      status: "active",
      lastActiveAt: null,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    },
    promotion: {
      title: "Promotion",
      targetAllRooms: true,
      targetRoomIds: [],
    },
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  requireShopStaffMock.mockResolvedValue(staff)
  roomFindFirstMock.mockResolvedValue({ countryId: "country-own", country: { timezone: "Asia/Manila" } })
  roomFindManyMock.mockResolvedValue([])
  countryFindManyMock.mockResolvedValue([{ id: "country-own", name: "Japan" }])
  applicationFindManyMock.mockResolvedValue([row()])
  sessionFindManyMock.mockResolvedValue([])
})

describe("GET /api/promo/shop-list scope boundary", () => {
  test("live helper拒否はDB・URL signingより先に空結果へfail closedする", async () => {
    requireShopStaffMock.mockRejectedValue(new Error("revoked staff"))

    const response = await GET()

    expect(response.status).toBe(500)
    expect(roomFindFirstMock).not.toHaveBeenCalled()
    expect(applicationFindManyMock).not.toHaveBeenCalled()
    expect(sessionFindManyMock).not.toHaveBeenCalled()
  })

  test("DB predicateはsame-country all-roomまたは明示的own-roomだけをkey取得前に対象にする", async () => {
    await GET()

    expect(applicationFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        adminStatus: { in: ["approved", "ended"] },
        OR: [
          {
            countryId: "country-own",
            promotion: { is: { targetAllRooms: true } },
            AND: [
              {
                OR: [
                  { shopApprovals: { some: { roomId: "room-own" } } },
                  { player: { is: { sessions: { some: { roomId: "room-own" } } } } },
                ],
              },
            ],
          },
          {
            promotion: {
              is: { targetAllRooms: false, targetRoomIds: { has: "room-own" } },
            },
          },
        ],
      },
    }))
  })

  test.each([
    ["cross-country all-room", row({ countryId: "country-other" })],
    [
      "other-room targeted",
      row({ promotion: { title: "Promotion", targetAllRooms: false, targetRoomIds: ["room-other"] } }),
    ],
    ["null promotion", row({ promotion: null })],
    [
      "empty targeted rooms",
      row({ promotion: { title: "Promotion", targetAllRooms: false, targetRoomIds: [] } }),
    ],
  ])("DBが%sを返してもassertionがURL signingとPII responseを止める", async (_name, loaded) => {
    applicationFindManyMock.mockResolvedValue([loaded])

    const response = await GET()

    expect(response.status).toBe(403)
    expect(await response.json()).toHaveProperty("error")
  })

  test("same-country all-roomと明示的own-roomだけを返す", async () => {
    applicationFindManyMock.mockResolvedValue([
      row(),
      row({
        id: "application-2",
        passportImageKey: "passport-key-2",
        flightTicketImageKey: "flight-key-2",
        promotion: {
          title: "Own room",
          targetAllRooms: false,
          targetRoomIds: ["room-own"],
        },
      }),
    ])
    const response = await GET()
    const payload = await response.json() as { records: Array<{ id: string }>; roomTimezone: string | null }

    expect(roomFindFirstMock).toHaveBeenCalledWith({
      where: { id: "room-own", status: "active" },
      select: { countryId: true, country: { select: { timezone: true } } },
    })
    expect(payload.records.map((record) => record.id)).toEqual(["application-1", "application-2"])
    // 日時表示に使う店舗タイムゾーンは、ログイン中の店舗からサーバー側で決める。
    expect(payload.roomTimezone).toBe("Asia/Manila")
  })

  test.each(["pending", "rejected"])("DBが%s rowを返してもPIIとURLを返さない", async (adminStatus) => {
    applicationFindManyMock.mockResolvedValue([row({ adminStatus })])

    const response = await GET()

    expect(response.status).toBe(403)
    expect(await response.json()).toHaveProperty("error")
  })

  test("active roomが消えたらapplicationsとURL signingへ進まない", async () => {
    roomFindFirstMock.mockResolvedValue(null)

    const response = await GET()

    expect(response.status).toBe(403)
    expect(applicationFindManyMock).not.toHaveBeenCalled()
    expect(sessionFindManyMock).not.toHaveBeenCalled()
  })

  test("all-roomでも自店の審査記録も来店実績も無ければ返さない", async () => {
    applicationFindManyMock.mockResolvedValue([row({ shopApprovals: [] })])
    sessionFindManyMock.mockResolvedValue([])

    const response = await GET()

    expect(response.status).toBe(403)
  })

  test("all-roomでも自店の来店実績があれば返す", async () => {
    applicationFindManyMock.mockResolvedValue([row({ shopApprovals: [] })])
    sessionFindManyMock.mockResolvedValue([{ playerId: "player-1" }])

    const response = await GET()
    const payload = await response.json() as { records: Array<{ id: string }> }

    expect(payload.records.map((record) => record.id)).toEqual(["application-1"])
    expect(sessionFindManyMock).toHaveBeenCalledWith({
      where: { roomId: "room-own", playerId: { in: ["player-1"] } },
      select: { playerId: true },
      distinct: ["playerId"],
    })
  })

  test("店舗には署名URLもdateOfBirth/email/phoneも返さない", async () => {
    const response = await GET()
    const body = await response.text()

    expect(body).not.toContain("supabase")
    expect(body).not.toContain("player@example.test")
    expect(JSON.parse(body).records[0].application.player).toEqual({
      id: "player-1",
      screenName: "screen",
      realNameAlpha: "Real Name",
      identityVerified: true,
      status: "active",
      lastActiveAt: null,
      createdAt: "2026-01-01T00:00:00.000Z",
    })
    expect(JSON.parse(body).records[0].application.passportImageUrl).toBe(
      "/api/promo/document?applicationId=application-1&type=passport",
    )
  })

  test("本人確認は承認済みの審査があるかで判定し、登録段階には左右されない", async () => {
    applicationFindManyMock.mockResolvedValue([
      row({ id: "application-verified" }),
      row({
        id: "application-unverified",
        player: { ...row().player, id: "player-2", kycVerifications: [] },
      }),
    ])

    const response = await GET()
    const payload = await response.json() as {
      records: Array<{ id: string; application: { player: { identityVerified: boolean } } }>
    }

    expect(payload.records.map((record) => [record.id, record.application.player.identityVerified])).toEqual([
      ["application-verified", true],
      ["application-unverified", false],
    ])
    expect(applicationFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
      include: expect.objectContaining({
        player: expect.objectContaining({
          select: expect.objectContaining({
            kycVerifications: { where: { status: "approved" }, select: { id: true }, take: 1 },
          }),
        }),
      }),
    }))
  })

  test("レスポンスをprivate no-storeにする", async () => {
    const response = await GET()

    expect(response.headers.get("Cache-Control")).toBe("private, no-store")
  })
})
