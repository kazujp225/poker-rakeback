import { beforeEach, describe, expect, test, vi } from "vitest"
import { NextRequest } from "next/server"

const requireAdminMock = vi.hoisted(() => vi.fn())
const createSignedUrlMock = vi.hoisted(() => vi.fn())
const dbMock = vi.hoisted(() => ({
  player: { findUnique: vi.fn(), count: vi.fn(), findMany: vi.fn() },
  promoApplication: { count: vi.fn(), findMany: vi.fn() },
}))

vi.mock("@/lib/auth/require-role", () => {
  class AuthError extends Error {
    constructor(message: string, public readonly statusCode = 401) {
      super(message)
      this.name = "AuthError"
    }
  }
  return { AuthError, requireAdmin: requireAdminMock }
})
vi.mock("@/lib/db", () => ({ db: dbMock }))
vi.mock("@/lib/supabase-storage", () => ({
  getSupabaseAdmin: () => ({ storage: { from: () => ({ createSignedUrl: createSignedUrlMock }) } }),
  isSupabaseTimeoutError: () => false,
  KYC_BUCKET: "kyc",
  SUPABASE_TIMEOUT_USER_MESSAGE: "timeout",
}))

import { AuthError } from "@/lib/auth/require-role"
import { GET as getPlayerDetail } from "@/app/api/players/detail/route"
import { GET as listPlayers } from "@/app/api/players/list/route"
import { GET as getKycImage } from "@/app/api/kyc/image/route"
import { GET as listPromo } from "@/app/api/promo/list/route"

const req = (path: string) => new NextRequest(`http://localhost${path}`)

beforeEach(() => {
  vi.clearAllMocks()
  requireAdminMock.mockResolvedValue({ id: "admin-1", role: "admin" })
})

describe("API のステータスコード", () => {
  test("players/detail は AuthError の 403 を 500 に潰さない", async () => {
    requireAdminMock.mockRejectedValue(new AuthError("denied", 403))

    const response = await getPlayerDetail(req("/api/players/detail?id=p1"))

    expect(response.status).toBe(403)
    expect(dbMock.player.findUnique).not.toHaveBeenCalled()
  })

  test("players/list は制御文字を含む検索語を 400 で拒否する", async () => {
    const response = await listPlayers(req("/api/players/list?q=a%00b"))

    expect(response.status).toBe(400)
    expect(dbMock.player.findMany).not.toHaveBeenCalled()
  })

  test("kyc/image は存在しないキーを 404 にする", async () => {
    createSignedUrlMock.mockResolvedValue({ data: null, error: { message: "Object not found", statusCode: "404" } })

    const response = await getKycImage(req("/api/kyc/image?key=p1/missing.jpg"))

    expect(response.status).toBe(404)
  })

  test("kyc/image はそれ以外のストレージ障害を 500 のまま返しログする", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    createSignedUrlMock.mockResolvedValue({ data: null, error: { message: "Internal", statusCode: "500" } })

    const response = await getKycImage(req("/api/kyc/image?key=p1/a.jpg"))

    expect(response.status).toBe(500)
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })

  test("promo/list は不正な status を 400 で拒否する", async () => {
    const response = await listPromo(req("/api/promo/list?status=bogus"))

    expect(response.status).toBe(400)
    expect(dbMock.promoApplication.count).not.toHaveBeenCalled()
  })
})
