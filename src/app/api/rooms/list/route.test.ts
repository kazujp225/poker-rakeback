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
vi.mock("@/lib/db", () => ({ db: { pokerRoom: { findMany: findManyMock } } }))

import { AuthError } from "@/lib/auth/require-role"
import { GET } from "@/app/api/rooms/list/route"

beforeEach(() => {
  vi.clearAllMocks()
  requireRoleMock.mockResolvedValue({ role: "player" })
  findManyMock.mockResolvedValue([{
    id: "room-1",
    name: "Room One",
    address: "Address",
    status: "active",
    countryId: "country-1",
    country: { name: "Japan" },
    createdAt: new Date("2026-01-02T03:04:05.000Z"),
  }])
})

describe("GET /api/rooms/list boundary", () => {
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
    expect(await response.json()).toEqual({ error: "店舗一覧の取得に失敗しました" })
  })

  test("全role live helperを1回使い成功shapeを維持する", async () => {
    const response = await GET()

    expect(requireRoleMock).toHaveBeenCalledOnce()
    expect(requireRoleMock).toHaveBeenCalledWith("admin", "shop_staff", "player")
    expect(await response.json()).toEqual({ rooms: [{
      id: "room-1",
      name: "Room One",
      address: "Address",
      status: "active",
      countryId: "country-1",
      countryName: "Japan",
      createdAt: "2026-01-02T03:04:05.000Z",
    }] })
  })
})
