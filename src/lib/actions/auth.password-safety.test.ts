import { beforeEach, describe, expect, test, vi } from "vitest"
import { Prisma } from "@/generated/prisma/client"

const state = vi.hoisted(() => ({ passwordHash: "old-hash", status: "active" }))
const hashMock = vi.hoisted(() => vi.fn())
const transactionMock = vi.hoisted(() => vi.fn())
const updateMock = vi.hoisted(() => vi.fn())
const updateManyMock = vi.hoisted(() => vi.fn())
const getUserMock = vi.hoisted(() => vi.fn())
const getClaimsMock = vi.hoisted(() => vi.fn())
vi.mock("@/lib/auth", () => ({ signIn: vi.fn() }))
vi.mock("@/lib/auth/require-role", () => ({
  requireAuth: vi.fn(async () => ({ id: "player-1", role: "player" })),
  requireShopStaffForPasswordChange: vi.fn(),
}))
vi.mock("@/lib/auth/native-bcrypt", () => ({
  hashPassword: hashMock,
  comparePassword: vi.fn(async (password: string) => password === "old-password-123"),
}))
vi.mock("@/lib/db", () => ({ db: {
  player: {
    findFirst: vi.fn(async () => ({ passwordHash: state.passwordHash })),
    update: updateMock,
    updateMany: updateManyMock,
  },
  $transaction: transactionMock,
} }))
vi.mock("@/lib/supabase-storage", () => ({ getSupabaseAdmin: () => ({ auth: { getUser: getUserMock, getClaims: getClaimsMock } }) }))

import { changePlayerPassword, completePlayerSignup, resetPlayerPasswordWithEmail } from "./auth"

const form = () => {
  const value = new FormData()
  value.set("currentPassword", "old-password-123")
  value.set("newPassword", "new-password-123")
  value.set("newPasswordConfirmation", "new-password-123")
  return value
}

beforeEach(() => {
  vi.resetAllMocks()
  state.passwordHash = "old-hash"
  state.status = "active"
  hashMock.mockResolvedValue("new-hash")
  updateMock.mockImplementation(async ({ data }) => { state.passwordHash = data.passwordHash; return {} })
  updateManyMock.mockImplementation(async ({ where, data }) => {
    if (where.passwordHash !== state.passwordHash || where.status !== state.status) return { count: 0 }
    state.passwordHash = data.passwordHash
    return { count: 1 }
  })
  getUserMock.mockResolvedValue({ data: { user: { id: "supabase-user", email: "player@example.invalid", email_confirmed_at: "2026-09-01" } }, error: null })
  getClaimsMock.mockResolvedValue({ data: { claims: { sub: "supabase-user", amr: [{ method: "otp" }] } }, error: null })
})

describe("プレイヤーのパスワード変更競合", () => {
  test("現在のパスワード確認後に別の再設定が完了したら上書きしない", async () => {
    hashMock.mockImplementation(async () => { state.passwordHash = "reset-hash"; return "new-hash" })
    expect(await changePlayerPassword(form())).toMatchObject({ success: false })
    expect(state.passwordHash).toBe("reset-hash")
  })
  test("確認後にアカウントが停止されたら変更しない", async () => {
    hashMock.mockImplementation(async () => { state.status = "suspended"; return "new-hash" })
    expect(await changePlayerPassword(form())).toMatchObject({ success: false })
    expect(state.passwordHash).toBe("old-hash")
  })
  test("有効な本人の現行パスワードが変わっていなければ変更できる", async () => {
    expect(await changePlayerPassword(form())).toEqual({ success: true })
    expect(state.passwordHash).toBe("new-hash")
  })
})

describe("メール認証の内部例外秘匿", () => {
  const accessToken = "verified-token-for-testing"
  test.each(["signup", "reset"])("%sのDB障害は内部詳細を返さない", async (kind) => {
    transactionMock.mockRejectedValue(new Prisma.PrismaClientValidationError("private_database_column_details", { clientVersion: "7.10.0" }))
    const result = kind === "signup"
      ? await completePlayerSignup({ accessToken, attemptId: "attempt-1" })
      : await resetPlayerPasswordWithEmail({ accessToken, attemptId: "attempt-1", newPassword: "new-password-123", newPasswordConfirmation: "new-password-123" })
    expect(result).toEqual({ success: false, error: kind === "signup" ? "メール認証に失敗しました" : "パスワードを再設定できませんでした" })
  })
  test("無効なリンクの案内は利用者へ返す", async () => {
    getUserMock.mockResolvedValue({ data: { user: null }, error: new Error("provider details") })
    expect(await completePlayerSignup({ accessToken, attemptId: "attempt-1" })).toEqual({ success: false, error: "認証リンクが無効か、有効期限が切れています" })
    expect(transactionMock).not.toHaveBeenCalled()
  })
})

describe("メール認証の認証方法", () => {
  test.each([
    { sub: "supabase-user", amr: [{ method: "oauth" }] },
    { sub: "supabase-user", amr: [{ method: "oauth" }, { method: "otp" }] },
    { sub: "different-user", amr: [{ method: "otp" }] },
    { sub: "supabase-user", amr: [] },
  ])("サインインで拒否するトークンを登録・再設定にも使えない: %j", async claims => {
    getClaimsMock.mockResolvedValue({ data: { claims }, error: null })
    const input = { accessToken: "verified-token-for-testing", attemptId: "attempt-1" }
    expect(await completePlayerSignup(input)).toMatchObject({ success: false })
    expect(await resetPlayerPasswordWithEmail({ ...input, newPassword: "new-password-123", newPasswordConfirmation: "new-password-123" })).toMatchObject({ success: false })
    expect(transactionMock).not.toHaveBeenCalled()
    expect(hashMock).not.toHaveBeenCalled()
  })
})
