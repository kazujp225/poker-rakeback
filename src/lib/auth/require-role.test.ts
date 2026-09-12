import { beforeEach, describe, expect, test, vi } from "vitest"

const authMock = vi.hoisted(() => vi.fn())
const dbMock = vi.hoisted(() => ({
  admin: { findFirst: vi.fn() },
  player: { findFirst: vi.fn() },
  shopStaff: { findFirst: vi.fn() },
}))

vi.mock("@/lib/auth", () => ({ auth: authMock }))
vi.mock("@/lib/db", () => ({ db: dbMock }))

import {
  requireAdmin,
  requireAuth,
  requirePlayer,
  requirePlayerOwnership,
  requireRole,
  requireShopContext,
  requireShopStaff,
  requireShopStaffForPasswordChange,
} from "@/lib/auth/require-role"

const admin = {
  id: "admin-1",
  email: "admin@example.com",
  name: "Admin",
  role: "admin" as const,
}

const player = {
  id: "player-1",
  email: "player@example.com",
  name: "Player",
  role: "player" as const,
}

const shopStaff = {
  id: "staff-1",
  email: "staff@example.com",
  name: "Staff",
  role: "shop_staff" as const,
  scopeId: "room-1",
}

function authenticateAs(user: object) {
  authMock.mockResolvedValue({ user })
}

function expectNoRoleDatabaseAccess() {
  expect(dbMock.admin.findFirst).not.toHaveBeenCalled()
  expect(dbMock.player.findFirst).not.toHaveBeenCalled()
  expect(dbMock.shopStaff.findFirst).not.toHaveBeenCalled()
}

beforeEach(() => {
  vi.clearAllMocks()
  dbMock.admin.findFirst.mockResolvedValue({ id: admin.id })
  dbMock.player.findFirst.mockResolvedValue({ id: player.id })
  dbMock.shopStaff.findFirst.mockResolvedValue({
    roomId: shopStaff.scopeId,
    mustChangePassword: false,
  })
})

describe("requireAuth", () => {
  test("未ログインを401のAuthErrorで拒否する", async () => {
    authMock.mockResolvedValue(null)

    await expect(requireAuth()).rejects.toMatchObject({
      name: "AuthError",
      statusCode: 401,
    })
  })

  test("ログイン済みユーザーを返す", async () => {
    authenticateAs(player)

    await expect(requireAuth()).resolves.toEqual(player)
  })
})

describe("requireAuth also validates current account state", () => {
  test.each([
    [admin, "admin"],
    [player, "player"],
    [shopStaff, "shopStaff"],
  ] as const)("停止・削除後の%sの既存JWTを拒否する", async (user, model) => {
    authenticateAs(user)
    dbMock[model].findFirst.mockResolvedValue(null)
    await expect(requireAuth()).rejects.toMatchObject({ name: "AuthError", statusCode: 403 })
  })

  test("初回パスワード未変更の店舗を通常の認証経路で通さない", async () => {
    authenticateAs(shopStaff)
    dbMock.shopStaff.findFirst.mockResolvedValue({ roomId: shopStaff.scopeId, mustChangePassword: true })
    await expect(requireAuth()).rejects.toMatchObject({ name: "AuthError", statusCode: 403 })
    await expect(requireShopStaffForPasswordChange()).resolves.toMatchObject({ mustChangePassword: true })
  })
})

describe("live role validation", () => {
  test("許可外ロールをDBアクセス前に403で拒否する", async () => {
    authenticateAs(player)

    await expect(requireRole("admin", "shop_staff")).rejects.toMatchObject({
      name: "AuthError",
      statusCode: 403,
    })
    expectNoRoleDatabaseAccess()
  })

  test("未知のセッションロールをDBアクセス前に403で拒否する", async () => {
    authenticateAs({ ...player, role: "auditor" })

    await expect(requireRole("admin", "player")).rejects.toMatchObject({
      name: "AuthError",
      statusCode: 403,
    })
    expectNoRoleDatabaseAccess()
  })

  test("active管理者をexact 1 queryで検証する", async () => {
    authenticateAs(admin)

    await expect(requireAdmin()).resolves.toEqual(admin)
    expect(dbMock.admin.findFirst).toHaveBeenCalledTimes(1)
    expect(dbMock.admin.findFirst).toHaveBeenCalledWith({
      where: { id: "admin-1", status: "active" },
      select: { id: true },
    })
    expect(dbMock.player.findFirst).not.toHaveBeenCalled()
    expect(dbMock.shopStaff.findFirst).not.toHaveBeenCalled()
  })

  test.each(["suspended", "missing"])("%s管理者を403で拒否する", async () => {
    authenticateAs(admin)
    dbMock.admin.findFirst.mockResolvedValue(null)

    await expect(requireAdmin()).rejects.toMatchObject({
      name: "AuthError",
      statusCode: 403,
    })
  })

  test("activeプレイヤーをexact 1 queryで検証する", async () => {
    authenticateAs(player)

    await expect(requirePlayer()).resolves.toEqual(player)
    expect(dbMock.player.findFirst).toHaveBeenCalledTimes(1)
    expect(dbMock.player.findFirst).toHaveBeenCalledWith({
      where: { id: "player-1", status: "active" },
      select: { id: true },
    })
    expect(dbMock.admin.findFirst).not.toHaveBeenCalled()
    expect(dbMock.shopStaff.findFirst).not.toHaveBeenCalled()
  })

  test.each(["suspended", "deleted", "missing"])(
    "%sプレイヤーを403で拒否する",
    async () => {
      authenticateAs(player)
      dbMock.player.findFirst.mockResolvedValue(null)

      await expect(requirePlayer()).rejects.toMatchObject({
        name: "AuthError",
        statusCode: 403,
      })
    },
  )

  test("active店舗とactiveスタッフをclaimed scope込みのexact 1 queryで検証する", async () => {
    authenticateAs(shopStaff)

    await expect(requireShopStaff()).resolves.toEqual(shopStaff)
    expect(dbMock.shopStaff.findFirst).toHaveBeenCalledTimes(1)
    expect(dbMock.shopStaff.findFirst).toHaveBeenCalledWith({
      where: {
        id: "staff-1",
        roomId: "room-1",
        status: "active",
        room: { is: { status: "active" } },
      },
      select: { roomId: true, mustChangePassword: true },
    })
    expect(dbMock.admin.findFirst).not.toHaveBeenCalled()
    expect(dbMock.player.findFirst).not.toHaveBeenCalled()
  })

  test("店舗スタッフにはDBのauthoritative roomIdを返す", async () => {
    authenticateAs(shopStaff)
    dbMock.shopStaff.findFirst.mockResolvedValue({
      roomId: "room-authoritative",
      mustChangePassword: false,
    })

    await expect(requireShopStaff()).resolves.toEqual({
      ...shopStaff,
      scopeId: "room-authoritative",
    })
  })

  test("scopeなし店舗スタッフをDBアクセス前に403で拒否する", async () => {
    authenticateAs({ ...shopStaff, scopeId: "" })

    await expect(requireShopStaff()).rejects.toMatchObject({
      name: "AuthError",
      statusCode: 403,
    })
    expectNoRoleDatabaseAccess()
  })

  test.each(["suspended", "mismatched", "archived-room", "missing"])(
    "%s店舗スタッフを403で拒否する",
    async () => {
      authenticateAs(shopStaff)
      dbMock.shopStaff.findFirst.mockResolvedValue(null)

      await expect(requireShopStaff()).rejects.toMatchObject({
        name: "AuthError",
        statusCode: 403,
      })
    },
  )

  test("初回パスワード未変更スタッフを通常経路では403にする", async () => {
    authenticateAs(shopStaff)
    dbMock.shopStaff.findFirst.mockResolvedValue({
      roomId: "room-1",
      mustChangePassword: true,
    })

    await expect(requireShopStaff()).rejects.toMatchObject({
      name: "AuthError",
      statusCode: 403,
      message: "初回パスワード変更が必要です",
    })
  })

  test("mixed requireRoleも実際のロールを1queryで検証する", async () => {
    authenticateAs(shopStaff)

    await expect(requireRole("admin", "shop_staff")).resolves.toEqual(shopStaff)
    expect(dbMock.shopStaff.findFirst).toHaveBeenCalledTimes(1)
    expect(dbMock.admin.findFirst).not.toHaveBeenCalled()
  })

  test("isDemo=trueでもDB検証を迂回しない", async () => {
    authenticateAs({ ...shopStaff, isDemo: true })
    dbMock.shopStaff.findFirst.mockResolvedValue(null)

    await expect(requireShopStaff()).rejects.toMatchObject({
      name: "AuthError",
      statusCode: 403,
    })
    expect(dbMock.shopStaff.findFirst).toHaveBeenCalledTimes(1)
  })

  test("DB例外を失効扱いの403へ変換しない", async () => {
    const databaseError = new Error("database unavailable")
    authenticateAs(admin)
    dbMock.admin.findFirst.mockRejectedValue(databaseError)

    await expect(requireAdmin()).rejects.toBe(databaseError)
  })
})

describe("password-change exception", () => {
  test.each([false, true])(
    "activeで自店舗のstaffはmustChangePassword=%sでも許可する",
    async (mustChangePassword) => {
      authenticateAs(shopStaff)
      dbMock.shopStaff.findFirst.mockResolvedValue({
        roomId: "room-1",
        mustChangePassword,
      })

      await expect(requireShopStaffForPasswordChange()).resolves.toEqual({
        ...shopStaff,
        scopeId: "room-1",
        mustChangePassword,
      })
      expect(dbMock.shopStaff.findFirst).toHaveBeenCalledTimes(1)
    },
  )

  test.each([
    ["scopeなし", { ...shopStaff, scopeId: "" }],
    ["管理者", admin],
    ["isDemoのDB不一致", { ...shopStaff, isDemo: true }],
  ])("%sを例外経路でも拒否する", async (_label, sessionUser) => {
    authenticateAs(sessionUser)
    dbMock.shopStaff.findFirst.mockResolvedValue(null)

    await expect(requireShopStaffForPasswordChange()).rejects.toMatchObject({
      name: "AuthError",
      statusCode: 403,
    })
  })
})

describe("ownership and shop context", () => {
  test("プレイヤー本人のデータだけをactive検証後に許可する", async () => {
    authenticateAs(player)
    await expect(requirePlayerOwnership("player-1")).resolves.toEqual(player)

    authenticateAs(player)
    await expect(requirePlayerOwnership("player-2")).rejects.toMatchObject({
      name: "AuthError",
      statusCode: 403,
    })
    expect(dbMock.player.findFirst).toHaveBeenCalledTimes(2)
  })

  test("active管理者だけが任意店舗へアクセスできる", async () => {
    authenticateAs(admin)

    await expect(requireShopContext("room-2")).resolves.toEqual(admin)
    expect(dbMock.admin.findFirst).toHaveBeenCalledTimes(1)

    vi.clearAllMocks()
    authenticateAs(admin)
    dbMock.admin.findFirst.mockResolvedValue(null)
    await expect(requireShopContext("room-2")).rejects.toMatchObject({
      name: "AuthError",
      statusCode: 403,
    })
  })

  test("active店舗スタッフはDB由来の自店舗だけへアクセスできる", async () => {
    authenticateAs(shopStaff)

    await expect(requireShopContext("room-1")).resolves.toEqual(shopStaff)

    authenticateAs(shopStaff)
    await expect(requireShopContext("room-2")).rejects.toMatchObject({
      name: "AuthError",
      statusCode: 403,
    })
    expect(dbMock.shopStaff.findFirst).toHaveBeenCalledTimes(2)
  })

  test("プレイヤーをDBアクセス前に店舗コンテキストから拒否する", async () => {
    authenticateAs(player)

    await expect(requireShopContext("room-1")).rejects.toMatchObject({
      name: "AuthError",
      statusCode: 403,
    })
    expectNoRoleDatabaseAccess()
  })
})


test.each([undefined, null, "", "   ", 123])("署名済みセッションでも不正な利用者ID %s はDB照会前に拒否する", async id => {
  authenticateAs({ ...admin, id })
  await expect(requireAdmin()).rejects.toMatchObject({ name: "AuthError", statusCode: 401 })
  expectNoRoleDatabaseAccess()
})

describe("jwtコールバックで照合済みのセッション(live)", () => {
  test("管理者をDB再照会なしで通す", async () => {
    authenticateAs({ ...admin, live: true })

    await expect(requireAdmin()).resolves.toMatchObject({ id: admin.id, role: "admin" })
    expectNoRoleDatabaseAccess()
  })

  test("プレイヤーをDB再照会なしで通す", async () => {
    authenticateAs({ ...player, live: true })

    await expect(requirePlayer()).resolves.toMatchObject({ id: player.id, role: "player" })
    expectNoRoleDatabaseAccess()
  })

  test("店舗スタッフをDB再照会なしで通し、mustChangePasswordは返さない", async () => {
    authenticateAs({ ...shopStaff, live: true, mustChangePassword: false })

    await expect(requireShopStaff()).resolves.toMatchObject({ id: shopStaff.id, scopeId: "room-1" })
    expectNoRoleDatabaseAccess()
  })

  test("初回パスワード変更が必要な店舗スタッフをDB再照会なしで403にする", async () => {
    authenticateAs({ ...shopStaff, live: true, mustChangePassword: true })

    await expect(requireShopStaff()).rejects.toMatchObject({
      name: "AuthError",
      message: "初回パスワード変更が必要です",
      statusCode: 403,
    })
    expectNoRoleDatabaseAccess()
  })

  test("パスワード変更経路ではmustChangePasswordをセッションから返す", async () => {
    authenticateAs({ ...shopStaff, live: true, mustChangePassword: true })

    await expect(requireShopStaffForPasswordChange()).resolves.toMatchObject({
      id: shopStaff.id,
      scopeId: "room-1",
      mustChangePassword: true,
    })
    expectNoRoleDatabaseAccess()
  })
})

describe("失効アカウントはjwtコールバックがsessionごと落とす", () => {
  // isCurrentCredentialSessionがnullを返すとcallbacks.jwtがnullを返し、auth()はnullになる。
  test.each(["admin", "shop_staff", "player"])("%s の失効後は401で拒否する", async () => {
    authMock.mockResolvedValue(null)

    await expect(requireRole("admin", "shop_staff", "player")).rejects.toMatchObject({
      name: "AuthError",
      message: "ログインが必要です",
      statusCode: 401,
    })
    expectNoRoleDatabaseAccess()
  })
})
