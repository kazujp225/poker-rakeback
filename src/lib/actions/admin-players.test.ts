import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ requireAdmin: vi.fn(), create: vi.fn(), hash: vi.fn() }))
vi.mock("@/lib/db", () => ({ db: { player: { create: mocks.create } } }))
vi.mock("@/lib/auth/require-role", () => ({ requireAdmin: mocks.requireAdmin }))
vi.mock("@/lib/auth/native-bcrypt", () => ({ hashPassword: mocks.hash }))

import { createManagedPlayer } from "./admin-players"
import { Prisma } from "@/generated/prisma/client"

const input = { screenName: "Customer", accountType: "self" as const, email: " User@Example.com ", password: "pass-1234" }
beforeEach(() => {
  vi.resetAllMocks()
  mocks.requireAdmin.mockResolvedValue({ id: "admin-1" })
  mocks.create.mockResolvedValue({ id: "player-1" })
  mocks.hash.mockResolvedValue("hashed-password")
})

describe("管理者によるプレイヤー作成", () => {
  it("ログイン用アカウントを正規化したメール・ハッシュ付きで作成する", async () => {
    expect(await createManagedPlayer(input)).toEqual({ success: true, data: { playerId: "player-1" } })
    expect(mocks.hash).toHaveBeenCalledWith("pass-1234", 12)
    expect(mocks.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      email: "user@example.com", passwordHash: "hashed-password", accountType: "self", status: "active", registrationStage: "tier1",
    }), select: { id: true } })
    expect(mocks.create.mock.calls[0][0].data).not.toHaveProperty("password")
  })

  it("従来の代行型はメールもパスワードも不要", async () => {
    expect((await createManagedPlayer({ screenName: "Guest" })).success).toBe(true)
    expect(mocks.hash).not.toHaveBeenCalled()
    expect(mocks.create.mock.calls[0][0].data).toMatchObject({ accountType: "managed", email: null, passwordHash: null })
  })

  it.each([
    { ...input, email: "" }, { ...input, password: "" }, { ...input, password: "short" },
    { ...input, password: "あ".repeat(25) }, { ...input, dateOfBirth: "2020-02-31" },
  ])("不正な入力を保存しない", async (value) => {
    expect((await createManagedPlayer(value)).success).toBe(false)
    expect(mocks.create).not.toHaveBeenCalled()
    expect(mocks.hash).not.toHaveBeenCalled()
  })

  it("管理者認証失敗では保存しない", async () => {
    mocks.requireAdmin.mockRejectedValue(new Error("denied"))
    expect((await createManagedPlayer(input)).success).toBe(false)
    expect(mocks.create).not.toHaveBeenCalled()
    expect(mocks.hash).not.toHaveBeenCalled()
  })

  it("同時登録によるメール重複を明示する", async () => {
    mocks.create.mockRejectedValue(new Prisma.PrismaClientKnownRequestError("duplicate", { code: "P2002", clientVersion: "test" }))
    expect(await createManagedPlayer(input)).toEqual({ success: false, error: "このメールアドレスは既に登録されています" })
  })
})
