import { beforeEach, describe, expect, test, vi } from "vitest"
import { NextRequest } from "next/server"

const { staff, findMany, count, roomFind } = vi.hoisted(() => ({ staff: vi.fn(), findMany: vi.fn(), count: vi.fn(), roomFind: vi.fn() }))
vi.mock("@/lib/auth/require-role", () => ({ requireShopStaff: staff }))
vi.mock("@/lib/db", () => ({ db: { session: { findMany, count }, pokerRoom: { findUnique: roomFind } } }))
import { GET } from "./route"

const request = (query = "") => new NextRequest(`http://localhost/api/sessions/shop-list${query ? `?${query}` : ""}`)
beforeEach(() => {
  vi.clearAllMocks()
  staff.mockResolvedValue({ id: "staff-own", role: "shop_staff", scopeId: "room-own" })
  findMany.mockResolvedValue([])
  count.mockResolvedValue(0)
  roomFind.mockResolvedValue({ country: { timezone: "Asia/Tokyo" } })
})

describe("shop session list filters", () => {
  test.each([
    "from=2026-02-30", "to=2026-02-30", "from=2026-13-01", "to=invalid",
    "from=2026-9-01", "from=2026-09-10&to=2026-09-01", "from=", "to=",
    "status=unknown", "status=", "from=2026-09-01&from=2026-09-02",
    "status=active&status=completed", "to=2026-09-01&to=2026-09-02",
  ])("invalid supplied filter %s returns 400 before querying sessions", async query => {
    const response = await GET(request(query))
    expect(response.status).toBe(400)
    expect(await response.json()).toHaveProperty("error")
    expect(response.headers.get("Cache-Control")).toBe("private, no-store")
    expect(staff).toHaveBeenCalledOnce()
    expect(findMany).not.toHaveBeenCalled()
    expect(count).not.toHaveBeenCalled()
    expect(roomFind).not.toHaveBeenCalled()
  })

  test.each([401, 403])("authorization %s takes precedence over invalid input", async statusCode => {
    staff.mockRejectedValue(Object.assign(new Error("private auth detail"), { name: "AuthError", statusCode }))
    const response = await GET(request("from=invalid"))
    expect(response.status).toBe(statusCode)
    expect(await response.text()).not.toContain("private auth detail")
    expect(findMany).not.toHaveBeenCalled()
    expect(count).not.toHaveBeenCalled()
  })

  test.each([
    ["", {}],
    ["from=2024-02-29", { startedAt: { gte: new Date("2024-02-28T15:00:00Z") } }],
    ["to=2024-02-29", { startedAt: { lte: new Date("2024-02-29T14:59:59.999Z") } }],
    ["from=2024-02-29&to=2024-02-29&status=completed", { status: "completed", startedAt: { gte: new Date("2024-02-28T15:00:00Z"), lte: new Date("2024-02-29T14:59:59.999Z") } }],
  ])("valid optional filters use store-day boundaries (Tokyo store): %s", async (query, filter) => {
    const response = await GET(request(query))
    expect(response.status).toBe(200)
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { roomId: "room-own", ...filter }, take: 100, orderBy: [{ startedAt: "desc" }, { id: "desc" }] }))
    expect(count).toHaveBeenCalledWith({ where: { roomId: "room-own", ...filter } })
  })

  test.each([
    ["from=2026-09-01", { startedAt: { gte: new Date("2026-08-31T16:00:00Z") } }],
    ["to=2026-09-30", { startedAt: { lte: new Date("2026-09-30T15:59:59.999Z") } }],
    ["from=2026-09-01&to=2026-09-30", { startedAt: { gte: new Date("2026-08-31T16:00:00Z"), lte: new Date("2026-09-30T15:59:59.999Z") } }],
  ])("day boundaries follow the shop's store timezone (Asia/Manila): %s", async (query, filter) => {
    roomFind.mockResolvedValue({ country: { timezone: "Asia/Manila" } })
    const response = await GET(request(`${query}&timezone=Asia/Tokyo`))
    expect(response.status).toBe(200)
    expect(roomFind).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "room-own" } }))
    expect(count).toHaveBeenCalledWith({ where: { roomId: "room-own", ...filter } })
    expect((await response.json()).roomTimezone).toBe("Asia/Manila")
  })

  test("Manila session at 07:30 local on the 1st is inside that day, not the previous Japan day", async () => {
    roomFind.mockResolvedValue({ country: { timezone: "Asia/Manila" } })
    await GET(request("from=2026-09-01&to=2026-09-01"))
    const { gte, lte } = count.mock.calls[0][0].where.startedAt
    const startedAt = new Date("2026-08-31T23:30:00Z") // 2026-09-01 07:30 Manila
    expect(startedAt >= gte && startedAt <= lte).toBe(true)
    const prevDay = new Date("2026-08-31T15:30:00Z") // 2026-08-31 23:30 Manila (09-01 00:30 JST)
    expect(prevDay >= gte).toBe(false)
  })

  test("missing store timezone falls back to Japan-day boundaries", async () => {
    roomFind.mockResolvedValue(null)
    const response = await GET(request("from=2024-02-29"))
    expect(count).toHaveBeenCalledWith({ where: { roomId: "room-own", startedAt: { gte: new Date("2024-02-28T15:00:00Z") } } })
    expect((await response.json()).roomTimezone).toBeNull()
  })

  test("client roomId cannot replace the authenticated room, and responses are not cached", async () => {
    count.mockResolvedValue(101)
    const response = await GET(request("roomId=room-other"))
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { roomId: "room-own" } }))
    expect(await response.json()).toEqual({ total: 101, hasMore: true, roomTimezone: "Asia/Tokyo", sessions: [] })
    expect(response.headers.get("Cache-Control")).toBe("private, no-store")
  })

  test("database failure stays an error without exposing internal details", async () => {
    findMany.mockRejectedValue(new Error("private database detail"))
    const response = await GET(request())
    expect(response.status).toBe(500)
    expect(await response.text()).not.toContain("private database detail")
  })
})
