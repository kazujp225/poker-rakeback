import { beforeEach, describe, expect, test, vi } from "vitest"

const requireRoleMock = vi.hoisted(() => vi.fn())
const requireAuthMock = vi.hoisted(() => vi.fn())
const findUniqueMock = vi.hoisted(() => vi.fn())
const applicationFindFirstMock = vi.hoisted(() => vi.fn())
const roomFindFirstMock = vi.hoisted(() => vi.fn())
const createSignedUrlMock = vi.hoisted(() => vi.fn())
const storageTimeout = vi.hoisted(() => ({ code: "SUPABASE_REQUEST_TIMEOUT" }))

vi.mock("@/lib/auth/require-role", () => {
  class AuthError extends Error {
    constructor(message: string, public readonly statusCode = 401) {
      super(message)
      this.name = "AuthError"
    }
  }
  return {
    AuthError,
    requireAuth: requireAuthMock,
    requireRole: requireRoleMock,
  }
})
vi.mock("@/lib/db", () => ({
  db: {
    promoApplication: {
      findUnique: findUniqueMock,
      findFirst: applicationFindFirstMock,
    },
    pokerRoom: { findFirst: roomFindFirstMock },
  },
}))
vi.mock("@/lib/supabase-storage", () => ({
  KYC_BUCKET: "kyc-documents",
  SUPABASE_TIMEOUT_USER_MESSAGE: "時間内に処理できませんでした",
  isSupabaseTimeoutError: (error: unknown) => error === storageTimeout,
  getSupabaseAdmin: () => ({
    storage: {
      from: () => ({ createSignedUrl: createSignedUrlMock }),
    },
  }),
}))

import { AuthError } from "@/lib/auth/require-role"
import { GET } from "@/app/api/promo/document/route"

const staff = {
  id: "staff-1",
  email: "staff@example.test",
  name: "Staff",
  role: "shop_staff" as const,
  scopeId: "room-own",
}
const admin = {
  id: "admin-1",
  email: "admin@example.test",
  name: "Admin",
  role: "admin" as const,
}

function request(type = "passport") {
  return {
    nextUrl: new URL(`https://example.test/api/promo/document?applicationId=app-1&type=${type}`),
  }
}

function application(overrides: Record<string, unknown> = {}) {
  return {
    adminStatus: "approved",
    countryId: "country-own",
    passportImageKey: "passport-key",
    flightTicketImageKey: "flight-key",
    promotion: { targetAllRooms: true, targetRoomIds: [] },
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  requireRoleMock.mockResolvedValue(staff)
  requireAuthMock.mockRejectedValue(new Error("JWT-only helper must not run"))
  findUniqueMock.mockResolvedValue(application())
  applicationFindFirstMock.mockResolvedValue(application())
  roomFindFirstMock.mockResolvedValue({ id: "room-own", countryId: "country-own" })
  createSignedUrlMock.mockResolvedValue({
    data: { signedUrl: "https://storage.example.test/signed" },
    error: null,
  })
})

describe("GET /api/promo/document scope boundary", () => {
  test("live mixed-role helper拒否はDB・storageより先にstatusを維持する", async () => {
    requireRoleMock.mockRejectedValue(new AuthError("店舗アカウントが無効です", 403))

    const response = await GET(request() as never)

    expect(response.status).toBe(403)
    expect(findUniqueMock).not.toHaveBeenCalled()
    expect(createSignedUrlMock).not.toHaveBeenCalled()
    expect(requireRoleMock).toHaveBeenCalledWith("admin", "shop_staff")
    expect(requireAuthMock).not.toHaveBeenCalled()
  })

  test.each([
    [
      "cross-country all-room",
      application({ countryId: "country-other" }),
      { id: "room-own", countryId: "country-own" },
    ],
    [
      "other-room targeted",
      application({
        promotion: { targetAllRooms: false, targetRoomIds: ["room-other"] },
      }),
      { id: "room-own", countryId: "country-own" },
    ],
    ["null promotion", application({ promotion: null }), { id: "room-own", countryId: "country-own" }],
    [
      "empty targeted rooms",
      application({ promotion: { targetAllRooms: false, targetRoomIds: [] } }),
      { id: "room-own", countryId: "country-own" },
    ],
    ["archived room race", application(), null],
  ])("%sのshopは403でsigned URLを生成しない", async (_name, loadedApplication, room) => {
    applicationFindFirstMock.mockResolvedValue(room ? null : loadedApplication)
    roomFindFirstMock.mockResolvedValue(room)

    const response = await GET(request() as never)

    expect(response.status).toBe(403)
    expect(findUniqueMock).not.toHaveBeenCalled()
    expect(createSignedUrlMock).not.toHaveBeenCalled()
  })

  test("shopはapprovedかつsame-country all-roomならactive room確認後に署名する", async () => {
    const response = await GET(request() as never)

    expect(roomFindFirstMock).toHaveBeenCalledWith({
      where: { id: "room-own", status: "active" },
      select: { id: true, countryId: true },
    })
    expect(findUniqueMock).not.toHaveBeenCalled()
    expect(applicationFindFirstMock).toHaveBeenCalledWith({
      where: {
        id: "app-1",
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
      select: { passportImageKey: true },
    })
    expect(createSignedUrlMock).toHaveBeenCalledWith("passport-key", 300)
    expect(response.status).toBe(307)
    expect(response.headers.get("location")).toBe("https://storage.example.test/signed")
  })

  test.each(["pending", "rejected"])("shopは%s applicationのkeyを取得・署名しない", async (adminStatus) => {
    applicationFindFirstMock.mockResolvedValue(null)

    const response = await GET(request() as never)

    expect(response.status).toBe(403)
    expect(findUniqueMock).not.toHaveBeenCalled()
    expect(createSignedUrlMock).not.toHaveBeenCalled()
  })

  test("adminはroom queryなしで署名できる", async () => {
    requireRoleMock.mockResolvedValue(admin)
    findUniqueMock.mockResolvedValue(application({ countryId: "country-other", promotion: null }))

    const response = await GET(request("flight") as never)

    expect(response.status).toBe(307)
    expect(roomFindFirstMock).not.toHaveBeenCalled()
    expect(findUniqueMock).toHaveBeenCalledWith({
      where: { id: "app-1" },
      select: { flightTicketImageKey: true },
    })
    expect(createSignedUrlMock).toHaveBeenCalledWith("flight-key", 300)
  })

  test("statusまたはscopeが対象外ならkeyを取得せず署名しない", async () => {
    applicationFindFirstMock.mockResolvedValue(null)

    const response = await GET(request() as never)

    expect(response.status).toBe(403)
    expect(applicationFindFirstMock).toHaveBeenCalledOnce()
    expect(createSignedUrlMock).not.toHaveBeenCalled()
  })

  test("storage error detailを500 responseへ露出しない", async () => {
    createSignedUrlMock.mockResolvedValue({
      data: null,
      error: new Error("private storage detail"),
    })

    const response = await GET(request() as never)

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: "書類画像の取得に失敗しました" })
  })

  test("storage timeoutは詳細を露出せず504で安定表示する", async () => {
    createSignedUrlMock.mockResolvedValue({ data: null, error: storageTimeout })

    const response = await GET(request() as never)

    expect(response.status).toBe(504)
    expect(await response.json()).toEqual({ error: "時間内に処理できませんでした" })
  })
})
