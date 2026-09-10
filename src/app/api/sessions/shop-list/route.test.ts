import { beforeEach, describe, expect, test, vi } from "vitest"
import { NextRequest } from "next/server"

const { staff, findMany, count } = vi.hoisted(() => ({ staff: vi.fn(), findMany: vi.fn(), count: vi.fn() }))
vi.mock("@/lib/auth/require-role", () => ({ requireShopStaff: staff }))
vi.mock("@/lib/db", () => ({ db: { session: { findMany, count } } }))
import { GET } from "./route"

const request = (query = "") => new NextRequest(`http://localhost/api/sessions/shop-list${query ? `?${query}` : ""}`)
beforeEach(() => {
  vi.clearAllMocks()
  staff.mockResolvedValue({ id: "staff-own", role: "shop_staff", scopeId: "room-own" })
  findMany.mockResolvedValue([])
  count.mockResolvedValue(0)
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
  ])("valid optional filters preserve displayed JST boundaries: %s", async (query, filter) => {
    const response = await GET(request(query))
    expect(response.status).toBe(200)
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { roomId: "room-own", ...filter }, take: 100, orderBy: [{ startedAt: "desc" }, { id: "desc" }] }))
    expect(count).toHaveBeenCalledWith({ where: { roomId: "room-own", ...filter } })
  })

  test("client roomId cannot replace the authenticated room, and responses are not cached", async () => {
    count.mockResolvedValue(101)
    const response = await GET(request("roomId=room-other"))
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { roomId: "room-own" } }))
    expect(await response.json()).toEqual({ total: 101, hasMore: true, sessions: [] })
    expect(response.headers.get("Cache-Control")).toBe("private, no-store")
  })

  test("database failure stays an error without exposing internal details", async () => {
    findMany.mockRejectedValue(new Error("private database detail"))
    const response = await GET(request())
    expect(response.status).toBe(500)
    expect(await response.text()).not.toContain("private database detail")
  })
})
