import { beforeEach, describe, expect, test, vi } from "vitest"

const requireAuthMock = vi.hoisted(() => vi.fn())
const requireShopStaffForPasswordChangeMock = vi.hoisted(() => vi.fn())
const compareMock = vi.hoisted(() => vi.fn())
const hashMock = vi.hoisted(() => vi.fn())
const dbMock = vi.hoisted(() => ({
  shopStaff: {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
}))

vi.mock("@/lib/auth", () => ({ signIn: vi.fn() }))
vi.mock("@/lib/auth/require-role", () => ({
  requireAuth: requireAuthMock,
  requireShopStaffForPasswordChange: requireShopStaffForPasswordChangeMock,
}))
vi.mock("@/lib/db", () => ({ db: dbMock }))
vi.mock("@/lib/supabase-storage", () => ({ getSupabaseAdmin: vi.fn() }))
vi.mock("@/lib/auth/native-bcrypt", () => ({
  comparePassword: compareMock,
  hashPassword: hashMock,
}))

import {
  changeShopStaffPassword,
  getShopStaffPasswordState,
} from "@/lib/actions/auth"

const activeStaff = {
  id: "staff-1",
  email: "staff@example.com",
  name: "Staff",
  role: "shop_staff" as const,
  scopeId: "room-1",
  mustChangePassword: true,
}

function passwordForm(currentPassword = "current-password", newPassword = "new-password") {
  const formData = new FormData()
  formData.set("currentPassword", currentPassword)
  formData.set("newPassword", newPassword)
  return formData
}

beforeEach(() => {
  vi.clearAllMocks()
  requireShopStaffForPasswordChangeMock.mockResolvedValue(activeStaff)
  dbMock.shopStaff.findFirst.mockResolvedValue({ passwordHash: "stored-hash" })
  dbMock.shopStaff.updateMany.mockResolvedValue({ count: 1 })
  compareMock.mockReset().mockImplementation(async (password: string) => password === "current-password")
  hashMock.mockResolvedValue("new-hash")
})

describe("getShopStaffPasswordState", () => {
  test.each([false, true])(
    "live helperのmustChangePassword=%sを返す",
    async (mustChangePassword) => {
      requireShopStaffForPasswordChangeMock.mockResolvedValue({
        ...activeStaff,
        mustChangePassword,
      })

      await expect(getShopStaffPasswordState()).resolves.toEqual({
        mustChangePassword,
      })
      expect(requireShopStaffForPasswordChangeMock).toHaveBeenCalledTimes(1)
      expect(dbMock.shopStaff.findFirst).not.toHaveBeenCalled()
    },
  )

  test("live helperの失効エラーを成功値へ変換しない", async () => {
    const revokedError = new Error("店舗アカウントが無効です")
    requireShopStaffForPasswordChangeMock.mockRejectedValue(revokedError)

    await expect(getShopStaffPasswordState()).rejects.toBe(revokedError)
  })
})

describe("changeShopStaffPassword", () => {
  test.each([
    ["same-password", "same-password"],
    ["a".repeat(72) + "old", "a".repeat(72) + "new"],
    ["あ".repeat(24) + "旧", "あ".repeat(24) + "新"],
  ])("現在の認証情報と同じパスワードを再設定して変更必須を解除しない (%#)", async (current, next) => {
    const native = await vi.importActual<typeof import("@/lib/auth/native-bcrypt")>("@/lib/auth/native-bcrypt")
    const storedHash = await native.hashPassword(current, 4)
    dbMock.shopStaff.findFirst.mockResolvedValue({ passwordHash: storedHash })
    compareMock.mockImplementation(native.comparePassword)

    await expect(changeShopStaffPassword("staff-1", passwordForm(current, next))).resolves.toEqual({
      success: false,
      error: "現在とは異なるパスワードを設定してください",
    })
    expect(hashMock).not.toHaveBeenCalled()
    expect(dbMock.shopStaff.updateMany).not.toHaveBeenCalled()
  })

  test("現在のactiveスタッフ本人以外のstaffIdをDBアクセス前に拒否する", async () => {
    const result = await changeShopStaffPassword("staff-2", passwordForm())

    expect(result).toEqual({
      success: false,
      error: "この操作の権限がありません",
    })
    expect(requireShopStaffForPasswordChangeMock).toHaveBeenCalledTimes(1)
    expect(dbMock.shopStaff.findFirst).not.toHaveBeenCalled()
    expect(compareMock).not.toHaveBeenCalled()
    expect(dbMock.shopStaff.updateMany).not.toHaveBeenCalled()
  })

  test("本人のpasswordHashもactive staff・scope・active roomで再照合する", async () => {
    await changeShopStaffPassword("staff-1", passwordForm())

    expect(dbMock.shopStaff.findFirst).toHaveBeenCalledTimes(1)
    expect(dbMock.shopStaff.findFirst).toHaveBeenCalledWith({
      where: {
        id: "staff-1",
        roomId: "room-1",
        status: "active",
        room: { is: { status: "active" } },
      },
      select: { passwordHash: true },
    })
    expect(dbMock.shopStaff.findUnique).not.toHaveBeenCalled()
  })

  test("live再照合で失効したスタッフはパスワード比較前に拒否する", async () => {
    dbMock.shopStaff.findFirst.mockResolvedValue(null)

    await expect(
      changeShopStaffPassword("staff-1", passwordForm()),
    ).resolves.toEqual({
      success: false,
      error: "スタッフが見つかりません",
    })
    expect(compareMock).not.toHaveBeenCalled()
    expect(hashMock).not.toHaveBeenCalled()
    expect(dbMock.shopStaff.updateMany).not.toHaveBeenCalled()
  })

  test("現行パスワード不一致ならflagを解除しない", async () => {
    compareMock.mockResolvedValue(false)

    await expect(
      changeShopStaffPassword("staff-1", passwordForm("wrong-password")),
    ).resolves.toEqual({
      success: false,
      error: "現在のパスワードが正しくありません",
    })
    expect(compareMock).toHaveBeenCalledWith("wrong-password", "stored-hash")
    expect(hashMock).not.toHaveBeenCalled()
    expect(dbMock.shopStaff.updateMany).not.toHaveBeenCalled()
  })

  test("現行パスワード確認後だけ本人のflagをactive条件付きで解除する", async () => {
    const result = await changeShopStaffPassword(
      "staff-1",
      passwordForm("current-password", "new-password"),
    )

    expect(result).toEqual({ success: true })
    expect(compareMock).toHaveBeenCalledWith("current-password", "stored-hash")
    expect(hashMock).toHaveBeenCalledWith("new-password", 12)
    expect(dbMock.shopStaff.updateMany).toHaveBeenCalledTimes(1)
    expect(dbMock.shopStaff.updateMany).toHaveBeenCalledWith({
      where: {
        id: "staff-1",
        roomId: "room-1",
        status: "active",
        room: { is: { status: "active" } },
        passwordHash: "stored-hash",
      },
      data: {
        passwordHash: "new-hash",
        mustChangePassword: false,
      },
    })
    expect(dbMock.shopStaff.update).not.toHaveBeenCalled()
  })

  test("更新直前に失効した場合は成功扱いにしない", async () => {
    dbMock.shopStaff.updateMany.mockResolvedValue({ count: 0 })

    await expect(
      changeShopStaffPassword("staff-1", passwordForm()),
    ).resolves.toEqual({
      success: false,
      error: "スタッフが見つかりません",
    })
  })
})
