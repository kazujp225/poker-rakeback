import { beforeEach, describe, expect, test, vi } from "vitest"
import type { JWT } from "next-auth/jwt"

process.env.AUTH_SECRET = process.env.AUTH_SECRET ?? "test-secret-for-live-session"

const dbMock = vi.hoisted(() => ({
  admin: { findUnique: vi.fn() },
  player: { findUnique: vi.fn() },
  shopStaff: { findUnique: vi.fn() },
}))
vi.mock("@/lib/db", () => ({ db: dbMock }))

import { isCurrentCredentialSession } from "@/lib/auth/live-session"
import { createCredentialVersion } from "@/lib/auth/credential-version"

const PASSWORD_HASH = "$2b$10$abcdefghijklmnopqrstuv"

function tokenFor(role: "admin" | "player" | "shop_staff", id: string, scopeId?: string): JWT {
  return {
    id,
    role,
    scopeId,
    credentialVersion: createCredentialVersion({ id, role, passwordHash: PASSWORD_HASH }),
  } as unknown as JWT
}

beforeEach(() => vi.clearAllMocks())

describe("isCurrentCredentialSession", () => {
  test("有効な管理者は事実を返す", async () => {
    dbMock.admin.findUnique.mockResolvedValue({ passwordHash: PASSWORD_HASH, status: "active" })

    await expect(isCurrentCredentialSession(tokenFor("admin", "a-1"))).resolves.toEqual({ mustChangePassword: false })
  })

  test("停止された管理者はnull", async () => {
    dbMock.admin.findUnique.mockResolvedValue({ passwordHash: PASSWORD_HASH, status: "inactive" })

    await expect(isCurrentCredentialSession(tokenFor("admin", "a-1"))).resolves.toBeNull()
  })

  test("停止されたプレイヤーはnull", async () => {
    dbMock.player.findUnique.mockResolvedValue({ passwordHash: PASSWORD_HASH, status: "inactive" })

    await expect(isCurrentCredentialSession(tokenFor("player", "p-1"))).resolves.toBeNull()
  })

  test("有効な店舗スタッフはmustChangePasswordを返す", async () => {
    dbMock.shopStaff.findUnique.mockResolvedValue({
      passwordHash: PASSWORD_HASH, status: "active", roomId: "room-1", mustChangePassword: true, room: { status: "active" },
    })

    await expect(isCurrentCredentialSession(tokenFor("shop_staff", "s-1", "room-1"))).resolves.toEqual({ mustChangePassword: true })
  })

  test("失効した店舗スタッフ・閉店・scopeId不一致・旧パスワードはnull", async () => {
    const base = { passwordHash: PASSWORD_HASH, status: "active", roomId: "room-1", mustChangePassword: false, room: { status: "active" } }
    const token = tokenFor("shop_staff", "s-1", "room-1")

    dbMock.shopStaff.findUnique.mockResolvedValueOnce({ ...base, status: "inactive" })
    await expect(isCurrentCredentialSession(token)).resolves.toBeNull()

    dbMock.shopStaff.findUnique.mockResolvedValueOnce({ ...base, room: { status: "inactive" } })
    await expect(isCurrentCredentialSession(token)).resolves.toBeNull()

    dbMock.shopStaff.findUnique.mockResolvedValueOnce({ ...base, roomId: "room-2" })
    await expect(isCurrentCredentialSession(token)).resolves.toBeNull()

    dbMock.shopStaff.findUnique.mockResolvedValueOnce({ ...base, passwordHash: "$2b$10$rotatedrotatedrotated" })
    await expect(isCurrentCredentialSession(token)).resolves.toBeNull()
  })
})
