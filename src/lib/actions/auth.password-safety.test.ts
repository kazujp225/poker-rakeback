import { beforeEach, describe, expect, test, vi } from "vitest"
import { Prisma } from "@/generated/prisma/client"
import { AppError } from "@/lib/errors"

const state = vi.hoisted(() => ({ passwordHash: "old-hash", status: "active" }))
const hashMock = vi.hoisted(() => vi.fn())
const transactionMock = vi.hoisted(() => vi.fn())
const updateMock = vi.hoisted(() => vi.fn())
const updateManyMock = vi.hoisted(() => vi.fn())
const getUserMock = vi.hoisted(() => vi.fn())
const getClaimsMock = vi.hoisted(() => vi.fn())
const createMock = vi.hoisted(() => vi.fn())
const recordConsentMock = vi.hoisted(() => vi.fn(async () => true))
vi.mock("@/lib/terms/consent", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/terms/consent")>()),
  recordTermsConsent: recordConsentMock,
}))
vi.mock("@/lib/auth", () => ({ signIn: vi.fn() }))
vi.mock("@/lib/auth/email-login-ticket", () => ({ createEmailLoginTicket: vi.fn(() => "login-ticket") }))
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
    create: createMock,
  },
  $transaction: transactionMock,
} }))
vi.mock("@/lib/supabase-storage", () => ({ getSupabaseAdmin: () => ({ auth: { getUser: getUserMock, getClaims: getClaimsMock } }) }))

import { changePlayerPassword, completePlayerSignup, registerPlayer, resetPlayerPasswordWithEmail } from "./auth"
import { KEY_CONSENT_ITEMS } from "@/lib/terms/banana-point"

const signupForm = (email = " New@Example.invalid ") => {
  const value = new FormData()
  value.set("email", email)
  value.set("screenName", " new_player ")
  value.set("realNameAlpha", " taro yamada ")
  value.set("password", "password123")
  value.set("consents", JSON.stringify(KEY_CONSENT_ITEMS.map((item) => item.key)))
  return value
}

describe("メール確認なしの即時登録", () => {
  beforeEach(() => {
    transactionMock.mockResolvedValue({ id: "attempt-1" })
    createMock.mockResolvedValue({ id: "player-new" })
  })

  test("入力を正規化してプレイヤーを作り、ログインチケットを返す", async () => {
    expect(await registerPlayer(signupForm())).toEqual({ success: true, loginTicket: "login-ticket" })
    expect(createMock).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ email: "new@example.invalid", screenName: "new_player", realNameAlpha: "TARO YAMADA", passwordHash: "new-hash", status: "active", registrationStage: "tier1" }),
    }))
  })

  test.each([null, "", "   ", "山田太郎"])("本名が未入力または英字表記でなければ登録しない: %s", async (name) => {
    const value = signupForm()
    if (name === null) value.delete("realNameAlpha")
    else value.set("realNameAlpha", name)
    expect(await registerPlayer(value)).toMatchObject({ success: false, fieldErrors: { realNameAlpha: expect.any(String) } })
    expect(createMock).not.toHaveBeenCalled()
    expect(transactionMock).not.toHaveBeenCalled()
  })

  test("重要事項6項目への同意を、会員登録時の同意として記録する", async () => {
    recordConsentMock.mockClear()
    await registerPlayer(signupForm())
    expect(recordConsentMock).toHaveBeenCalledWith(expect.objectContaining({
      playerId: "player-new",
      context: "signup",
      items: KEY_CONSENT_ITEMS.map(({ key, text }) => ({ key, text })),
    }))
  })

  test("重要事項にひとつでも同意していなければ登録しない", async () => {
    createMock.mockClear()
    const form = signupForm()
    form.set("consents", JSON.stringify(KEY_CONSENT_ITEMS.slice(0, 5).map((item) => item.key)))
    expect(await registerPlayer(form)).toEqual({ success: false, error: "利用規約の重要事項をすべて確認し、同意してください" })
    form.delete("consents")
    expect(await registerPlayer(form)).toMatchObject({ success: false })
    expect(createMock).not.toHaveBeenCalled()
  })

  test("登録済みアドレスは既存アカウントを変更せずに案内する", async () => {
    createMock.mockRejectedValue(new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "7.10.0" }))
    expect(await registerPlayer(signupForm())).toMatchObject({ success: false, error: "このメールアドレスは既に登録されています" })
  })

  test("送信回数の上限に達したら上限の案内を返し、プレイヤーを作らない", async () => {
    transactionMock.mockRejectedValue(new AppError("認証メールの送信回数が多すぎます。15分後にもう一度お試しください"))
    expect(await registerPlayer(signupForm())).toEqual({ success: false, error: "認証メールの送信回数が多すぎます。15分後にもう一度お試しください" })
    expect(createMock).not.toHaveBeenCalled()
  })

  test("不正な入力はDBに触れない", async () => {
    expect(await registerPlayer(signupForm("not-an-email"))).toMatchObject({ success: false, fieldErrors: { email: expect.any(String) } })
    expect(transactionMock).not.toHaveBeenCalled()
    expect(createMock).not.toHaveBeenCalled()
  })

  test("DB障害は内部詳細を返さない", async () => {
    createMock.mockRejectedValue(new Prisma.PrismaClientValidationError("private_database_column_details", { clientVersion: "7.10.0" }))
    expect(await registerPlayer(signupForm())).toEqual({ success: false, error: "登録に失敗しました" })
  })
})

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
