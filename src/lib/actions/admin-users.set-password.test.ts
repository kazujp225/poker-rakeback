import { beforeEach, describe, expect, test, vi } from "vitest"

const requireAdminMock = vi.hoisted(() => vi.fn())
const updateManyMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/db", () => ({ db: { admin: { updateMany: updateManyMock } } }))
vi.mock("@/lib/auth/require-role", () => ({ requireAdmin: requireAdminMock }))
vi.mock("@/lib/auth/native-bcrypt", () => ({ hashPassword: vi.fn(async (p: string) => `hashed:${p}`) }))

import { setAdminPassword } from "@/lib/actions/admin-users"

beforeEach(() => {
  vi.clearAllMocks()
  requireAdminMock.mockResolvedValue({ id: "admin-1", role: "admin" })
  updateManyMock.mockResolvedValue({ count: 1 })
})

describe("setAdminPassword", () => {
  test("指定したパスワードをハッシュ化して保存する", async () => {
    await expect(setAdminPassword("admin-2", { newPassword: "secret123", newPasswordConfirmation: "secret123" }))
      .resolves.toEqual({ success: true, data: undefined })
    expect(updateManyMock).toHaveBeenCalledWith({ where: { id: "admin-2" }, data: { passwordHash: "hashed:secret123" } })
  })

  test("管理者でなければ何も変更しない", async () => {
    requireAdminMock.mockRejectedValue(new Error("forbidden"))
    await expect(setAdminPassword("admin-2", { newPassword: "secret123", newPasswordConfirmation: "secret123" })).rejects.toThrow()
    expect(updateManyMock).not.toHaveBeenCalled()
  })

  test.each([
    ["確認用が一致しない", { newPassword: "secret123", newPasswordConfirmation: "secret124" }],
    ["6文字未満", { newPassword: "abc", newPasswordConfirmation: "abc" }],
  ])("%sと拒否する", async (_label, input) => {
    await expect(setAdminPassword("admin-2", input)).resolves.toMatchObject({ success: false })
    expect(updateManyMock).not.toHaveBeenCalled()
  })

  test("存在しない管理者は失敗を返す", async () => {
    updateManyMock.mockResolvedValue({ count: 0 })
    await expect(setAdminPassword("missing", { newPassword: "secret123", newPasswordConfirmation: "secret123" }))
      .resolves.toEqual({ success: false, error: "対象の管理者が見つかりません" })
  })
})
