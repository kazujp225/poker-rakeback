import { beforeEach, describe, expect, test, vi } from "vitest"

const requireRoleMock = vi.hoisted(() => vi.fn())
const requireShopContextMock = vi.hoisted(() => vi.fn())
const dbMock = vi.hoisted(() => ({
  exchangeMenu: { findMany: vi.fn() },
  country: { findMany: vi.fn() },
  pokerTable: { findMany: vi.fn() },
  rateOption: { findMany: vi.fn() },
}))

vi.mock("@/lib/auth/require-role", () => ({
  requireRole: requireRoleMock,
  requireShopContext: requireShopContextMock,
  requireAdmin: vi.fn(),
  requireAuth: vi.fn(),
  requireShopStaff: vi.fn(),
  requirePlayer: vi.fn(),
}))
vi.mock("@/lib/db", () => ({ db: dbMock }))

import { getExchangeMenus } from "@/lib/actions/exchange"
import {
  getActiveCountries,
  getRateOptionsForRoom,
  getTablesForRoom,
} from "@/lib/actions/sessions"
import { getRateOptions } from "@/lib/actions/master"

beforeEach(() => {
  vi.clearAllMocks()
  requireRoleMock.mockResolvedValue({ role: "player" })
  requireShopContextMock.mockResolvedValue({ role: "admin" })
  dbMock.exchangeMenu.findMany.mockResolvedValue([])
  dbMock.country.findMany.mockResolvedValue([])
  dbMock.pokerTable.findMany.mockResolvedValue([])
  dbMock.rateOption.findMany.mockResolvedValue([])
})

describe("all-role server actions", () => {
  test.each([
    ["exchange menus", () => getExchangeMenus()],
    ["active countries", () => getActiveCountries()],
    ["room tables", () => getTablesForRoom("room-1")],
    ["room rates", () => getRateOptionsForRoom("room-1")],
  ] as const)("%sはcumulative live helperをDBより先に1回使う", async (_name, call) => {
    await call()

    expect(requireRoleMock).toHaveBeenCalledOnce()
    expect(requireRoleMock).toHaveBeenCalledWith("admin", "shop_staff", "player")
  })

  test.each([
    ["exchange menus", () => getExchangeMenus()],
    ["active countries", () => getActiveCountries()],
    ["room tables", () => getTablesForRoom("room-1")],
    ["room rates", () => getRateOptionsForRoom("room-1")],
  ] as const)("%sはlive拒否時にDBへ触れず例外を伝播する", async (_name, call) => {
    const denied = new Error("revoked")
    requireRoleMock.mockRejectedValue(denied)

    await expect(call()).rejects.toBe(denied)
    expect(dbMock.exchangeMenu.findMany).not.toHaveBeenCalled()
    expect(dbMock.country.findMany).not.toHaveBeenCalled()
    expect(dbMock.pokerTable.findMany).not.toHaveBeenCalled()
    expect(dbMock.rateOption.findMany).not.toHaveBeenCalled()
  })

  test("getExchangeMenusはactive filter/sortとDB return shapeを維持する", async () => {
    const rows = [{ id: "menu-1", marker: "exchange-row" }]
    dbMock.exchangeMenu.findMany.mockResolvedValue(rows)

    await expect(getExchangeMenus()).resolves.toBe(rows)
    expect(dbMock.exchangeMenu.findMany).toHaveBeenCalledWith({
      where: { status: "active" },
      orderBy: { sortOrder: "asc" },
    })
  })

  test("getActiveCountriesはactive filter/name sortとDB return shapeを維持する", async () => {
    const rows = [{ id: "country-1", marker: "country-row" }]
    dbMock.country.findMany.mockResolvedValue(rows)

    await expect(getActiveCountries()).resolves.toBe(rows)
    expect(dbMock.country.findMany).toHaveBeenCalledWith({
      where: { status: "active" },
      orderBy: { name: "asc" },
    })
  })

  test("getTablesForRoomはroom/status/include/sortとDB return shapeを維持する", async () => {
    const rows = [{ id: "table-1", marker: "table-row" }]
    dbMock.pokerTable.findMany.mockResolvedValue(rows)

    await expect(getTablesForRoom("room-1")).resolves.toBe(rows)
    expect(dbMock.pokerTable.findMany).toHaveBeenCalledWith({
      where: { roomId: "room-1", status: "active" },
      include: { rateOption: true, rateOptions: true },
      orderBy: { sortOrder: "asc" },
    })
  })

  test("getRateOptionsForRoomはroom/status/sortとDB return shapeを維持する", async () => {
    const rows = [{ id: "rate-1", marker: "session-rate-row" }]
    dbMock.rateOption.findMany.mockResolvedValue(rows)

    await expect(getRateOptionsForRoom("room-1")).resolves.toBe(rows)
    expect(dbMock.rateOption.findMany).toHaveBeenCalledWith({
      where: { roomId: "room-1", status: "active" },
      orderBy: { sortOrder: "asc" },
    })
  })
})

describe("master getRateOptions shop scope", () => {
  test("roomIdをlive shop contextで検証してからqueryする", async () => {
    await getRateOptions("room-1")

    expect(requireShopContextMock).toHaveBeenCalledOnce()
    expect(requireShopContextMock).toHaveBeenCalledWith("room-1")
    expect(dbMock.rateOption.findMany).toHaveBeenCalledOnce()
  })

  test("scope拒否時にDBへ触れず例外を伝播する", async () => {
    const denied = new Error("wrong room")
    requireShopContextMock.mockRejectedValue(denied)

    await expect(getRateOptions("room-1")).rejects.toBe(denied)
    expect(dbMock.rateOption.findMany).not.toHaveBeenCalled()
  })

  test("room/status/sortとDB return shapeを維持する", async () => {
    const rows = [{ id: "rate-1", marker: "master-rate-row" }]
    dbMock.rateOption.findMany.mockResolvedValue(rows)

    await expect(getRateOptions("room-1")).resolves.toBe(rows)
    expect(dbMock.rateOption.findMany).toHaveBeenCalledWith({
      where: { roomId: "room-1", status: "active" },
      orderBy: { sortOrder: "asc" },
    })
  })
})
