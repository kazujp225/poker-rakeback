import { beforeEach, describe, expect, test, vi } from "vitest"

const requireRoleMock = vi.hoisted(() => vi.fn())
const findManyMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/auth/require-role", () => {
  class AuthError extends Error {
    constructor(message: string, public readonly statusCode = 401) {
      super(message)
      this.name = "AuthError"
    }
  }
  return { AuthError, requireRole: requireRoleMock }
})
vi.mock("@/lib/db", () => ({ db: { country: { findMany: findManyMock } } }))

import { AuthError } from "@/lib/auth/require-role"
import { GET } from "@/app/api/countries/list/route"

beforeEach(() => {
  vi.clearAllMocks()
  requireRoleMock.mockResolvedValue({ role: "player" })
  findManyMock.mockResolvedValue([{
    id: "country-1",
    code: "JP",
    name: "Japan",
    timezone: "Asia/Tokyo",
    currencyCode: "JPY",
    status: "active",
  }])
})

describe("GET /api/countries/list boundary", () => {
  test.each([401, 403])("AuthError %sを維持しDBより先に拒否する", async (statusCode) => {
    requireRoleMock.mockRejectedValue(new AuthError("denied", statusCode))

    const response = await GET()

    expect(response.status).toBe(statusCode)
    expect(findManyMock).not.toHaveBeenCalled()
  })

  test("内部例外は空の200へ変換せずgeneric 500にする", async () => {
    findManyMock.mockRejectedValue(new Error("private database error"))

    const response = await GET()

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: "国一覧の取得に失敗しました" })
  })

  test("全role live helperを1回使い成功shapeを維持する", async () => {
    const response = await GET()

    expect(requireRoleMock).toHaveBeenCalledOnce()
    expect(requireRoleMock).toHaveBeenCalledWith("admin", "shop_staff", "player")
    expect(await response.json()).toEqual({ countries: [{
      id: "country-1",
      code: "JP",
      name: "Japan",
      timezone: "Asia/Tokyo",
      currencyCode: "JPY",
      status: "active",
    }] })
  })
})
