import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"
import * as React from "react"
import { type ReactElement, type ReactNode } from "react"

const requireAdminOrShopStaffMock = vi.hoisted(() => vi.fn())
const requirePlayerMock = vi.hoisted(() => vi.fn())
const requireShopPasswordMock = vi.hoisted(() => vi.fn())
const redirectMock = vi.hoisted(() => vi.fn())
const adminFrameMock = vi.hoisted(() => vi.fn())
const playerFrameMock = vi.hoisted(() => vi.fn())
const shopFrameMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/auth/require-role", () => {
  class AuthError extends Error {
    constructor(message: string, public readonly statusCode = 401) {
      super(message)
      this.name = "AuthError"
    }
  }
  return {
    AuthError,
    requireAdminOrShopStaff: requireAdminOrShopStaffMock,
    requirePlayer: requirePlayerMock,
    requireShopStaffForPasswordChange: requireShopPasswordMock,
  }
})
vi.mock("next/navigation", () => ({ redirect: redirectMock }))
vi.mock("@/app/(admin)/admin-frame", () => ({ AdminFrame: adminFrameMock }))
vi.mock("@/app/(player)/player-frame", () => ({ PlayerFrame: playerFrameMock }))
vi.mock("@/app/(shop)/shop-frame", () => ({ ShopFrame: shopFrameMock }))

import { AuthError } from "@/lib/auth/require-role"

type Layout = (props: { children: ReactNode }) => Promise<ReactElement<{ children?: ReactNode }>>

let AdminLayout: Layout
let PlayerLayout: Layout
let ShopLayout: Layout

beforeAll(async () => {
  ;(globalThis as typeof globalThis & { React?: typeof React }).React = React
  ;({ default: AdminLayout } = await import("@/app/(admin)/layout"))
  ;({ default: PlayerLayout } = await import("@/app/(player)/layout"))
  ;({ default: ShopLayout } = await import("@/app/(shop)/layout"))
})

afterAll(() => {
  Reflect.deleteProperty(globalThis, "React")
})

beforeEach(() => {
  vi.clearAllMocks()
  requireAdminOrShopStaffMock.mockResolvedValue({ role: "admin" })
  requirePlayerMock.mockResolvedValue({ role: "player" })
  requireShopPasswordMock.mockResolvedValue({ role: "shop_staff" })
  redirectMock.mockImplementation(() => {
    throw new Error("NEXT_REDIRECT")
  })
})

const child = React.createElement("section", { id: "protected" })

test("店舗スタッフの管理者レイアウトは店舗フレームを返す", async () => {
  requireAdminOrShopStaffMock.mockResolvedValue({ role: "shop_staff", scopeId: "room-1" })

  const tree = await AdminLayout({ children: child })

  expect(tree.type).toBe(shopFrameMock)
  expect(tree.props.children).toBe(child)
})

describe.each([
  ["admin", () => AdminLayout({ children: child }), requireAdminOrShopStaffMock, adminFrameMock],
  ["player", () => PlayerLayout({ children: child }), requirePlayerMock, playerFrameMock],
  ["shop", () => ShopLayout({ children: child }), requireShopPasswordMock, shopFrameMock],
] as const)("%s layout live guard", (_name, render, guard, frame) => {
  test("live helper完了後だけ対応Frameを返す", async () => {
    const tree = await render()

    expect(guard).toHaveBeenCalledTimes(1)
    expect(tree.type).toBe(frame)
    expect(tree.props.children).toBe(child)
  })

  test.each([401, 403])("AuthError %sは/loginへredirectする", async (statusCode) => {
    guard.mockRejectedValue(new AuthError("denied", statusCode))

    await expect(render()).rejects.toThrow("NEXT_REDIRECT")
    expect(redirectMock).toHaveBeenCalledWith("/login")
  })

  test("内部例外はredirectへ変換せず伝播する", async () => {
    const failure = new Error("database unavailable")
    guard.mockRejectedValue(failure)

    await expect(render()).rejects.toBe(failure)
    expect(redirectMock).not.toHaveBeenCalled()
  })
})
