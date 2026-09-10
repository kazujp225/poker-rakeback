import { randomUUID } from "node:crypto"
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"

const sendMock = vi.hoisted(() => vi.fn())
const getUserMock = vi.hoisted(() => vi.fn())
const getClaimsMock = vi.hoisted(() => vi.fn())
const hashMock = vi.hoisted(() => vi.fn())
vi.mock("@/lib/auth", () => ({ signIn: vi.fn() }))
vi.mock("@/lib/auth/require-role", () => ({ requireAuth: vi.fn(), requireShopStaffForPasswordChange: vi.fn() }))
vi.mock("@/lib/auth/native-bcrypt", () => ({ hashPassword: hashMock, comparePassword: vi.fn() }))
vi.mock("@/lib/supabase-storage", () => ({ getSupabaseAdmin: () => ({ auth: { signInWithOtp: sendMock, getUser: getUserMock, getClaims: getClaimsMock } }) }))
import { db, disconnectDatabase } from "@/lib/db"
import { completePlayerSignup, requestPlayerPasswordReset, requestPlayerSignupVerification, resetPlayerPasswordWithEmail } from "./auth"

const databaseUrl = process.env.AUTH_EMAIL_TEST_DATABASE_URL
let email: string
const form = () => {
  const value = new FormData()
  value.set("email", email)
  value.set("screenName", "Email QA")
  value.set("password", "test-password-123")
  return value
}

describe.skipIf(!databaseUrl)("認証メールの実DB送信制限（外部メールは送信しない）", () => {
  beforeAll(async () => {
    const url = new URL(databaseUrl!)
    if (url.hostname !== "127.0.0.1" || url.port !== "5433" || url.username !== "poker" || !/^\/poker_rakeback_backend_test_[a-z0-9_]+$/.test(url.pathname)) {
      throw new Error("Dedicated local backend database required")
    }
    vi.stubEnv("DATABASE_URL", databaseUrl!)
    vi.stubEnv("AUTH_URL", "https://email-test.example.invalid")
    vi.stubEnv("AUTH_SECRET", "test-email-attempt-secret-32-bytes")
    const [actual] = await db.$queryRaw<Array<{ name: string; actor: string; port: number }>>`SELECT current_database() AS name, current_user AS actor, inet_server_port() AS port`
    expect(actual).toEqual({ name: url.pathname.slice(1), actor: "poker", port: 5432 })
  })
  beforeEach(() => {
    email = `email-${randomUUID()}@example.invalid`
    sendMock.mockReset().mockResolvedValue({ error: null })
    hashMock.mockReset().mockResolvedValue("test-password-hash")
    getUserMock.mockReset().mockResolvedValue({ data: { user: { id: "email-qa", email, email_confirmed_at: "2026-09-01" } }, error: null })
    getClaimsMock.mockReset().mockResolvedValue({ data: { claims: { sub: "email-qa", amr: [{ method: "otp" }] } }, error: null })
  })
  afterAll(async () => {
    await disconnectDatabase()
    vi.unstubAllEnvs()
  })

  test.each([true, false])("登録済み=%sでも4回目は同じ送信制限になる", async (registered) => {
    if (registered) await db.player.create({ data: { email, screenName: "QA", realNameAlpha: "", passwordHash: "test-hash" } })
    const results = []
    for (let i = 0; i < 4; i++) results.push(await requestPlayerPasswordReset(form()))
    expect(results.slice(0, 3)).toEqual(Array.from({ length: 3 }, () => ({ success: true, data: { email } })))
    expect(results[3]).toMatchObject({ success: false, error: expect.stringContaining("15分後") })
    expect(sendMock).toHaveBeenCalledTimes(registered ? 3 : 0)
    expect(await db.authEmailAttempt.count({ where: { email, purpose: "password_reset" } })).toBe(3)
  })

  test.each(["signup", "password_reset"])("%sの同時リクエストでも3件だけメールを送る", async (purpose) => {
    if (purpose === "password_reset") await db.player.create({ data: { email, screenName: "QA", realNameAlpha: "", passwordHash: "test-hash" } })
    const action = purpose === "signup" ? requestPlayerSignupVerification : requestPlayerPasswordReset
    const results = await Promise.all(Array.from({ length: 8 }, () => action(form())))
    expect(results.filter(result => result.success)).toHaveLength(3)
    expect(results.filter(result => !result.success && result.error.includes("15分後"))).toHaveLength(5)
    expect(sendMock).toHaveBeenCalledTimes(3)
    expect(await db.authEmailAttempt.count({ where: { email, purpose } })).toBe(3)
    expect(hashMock).toHaveBeenCalledTimes(purpose === "signup" ? 3 : 0)
  })

  test("送信事業者の障害でも試行記録を残して繰り返しを制限する", async () => {
    await db.player.create({ data: { email, screenName: "QA", realNameAlpha: "", passwordHash: "test-hash" } })
    sendMock.mockRejectedValue(new Error("provider unavailable"))
    for (let i = 0; i < 3; i++) expect((await requestPlayerPasswordReset(form())).success).toBe(false)
    expect(await requestPlayerPasswordReset(form())).toMatchObject({ success: false, error: expect.stringContaining("15分後") })
    expect(sendMock).toHaveBeenCalledTimes(3)
    expect(await db.authEmailAttempt.count({ where: { email } })).toBe(3)
  })

  test("期限外の試行は数えず、15分後に送信できる", async () => {
    await db.player.create({ data: { email, screenName: "QA", realNameAlpha: "", passwordHash: "old-hash" } })
    await db.authEmailAttempt.createMany({ data: Array.from({ length: 3 }, () => ({ email, purpose: "password_reset", createdAt: new Date(Date.now() - 16 * 60_000), expiresAt: new Date(Date.now() + 60_000) })) })
    expect(await requestPlayerPasswordReset(form())).toEqual({ success: true, data: { email } })
    expect(sendMock).toHaveBeenCalledTimes(1)
    expect(await db.authEmailAttempt.count({ where: { email } })).toBe(4)
  })

  test("登録済みアドレスのsignup経由でも再設定メールの上限を回避できない", async () => {
    await db.player.create({ data: { email, screenName: "QA", realNameAlpha: "", passwordHash: "old-hash" } })
    for (let i = 0; i < 3; i++) await requestPlayerPasswordReset(form())
    expect(await requestPlayerSignupVerification(form())).toEqual({ success: true, data: { email } })
    expect(sendMock).toHaveBeenCalledTimes(3)
    expect(await db.authEmailAttempt.count({ where: { email, purpose: "password_reset" } })).toBe(3)
  })

  test("認証済みメールで登録を完了し、同じリンクを再利用できない", async () => {
    expect((await requestPlayerSignupVerification(form())).success).toBe(true)
    const attempt = await db.authEmailAttempt.findFirstOrThrow({ where: { email, purpose: "signup" } })
    const input = { accessToken: "verified-token-for-testing", attemptId: attempt.id }
    const result = await completePlayerSignup(input)
    expect(result).toEqual({ success: true, loginTicket: expect.any(String) })
    const player = await db.player.findUniqueOrThrow({ where: { email } })
    expect(player.passwordHash).toBe("test-password-hash")
    expect(player.registrationStage).toBe("tier1")
    const { readEmailLoginTicket } = await import("../auth/email-login-ticket")
    const { createCredentialVersion } = await import("../auth/credential-version")
    expect(result.success && readEmailLoginTicket(result.loginTicket!)).toMatchObject({ id: player.id, credentialVersion: createCredentialVersion({ ...player, role: "player" }) })
    expect((await completePlayerSignup(input)).success).toBe(false)
    expect(await db.player.count({ where: { email } })).toBe(1)
  })

  test("同じ再設定リンクへの同時リクエストは一度だけパスワードを更新する", async () => {
    const player = await db.player.create({ data: { email, screenName: "QA", realNameAlpha: "", passwordHash: "old-hash" } })
    await requestPlayerPasswordReset(form())
    const attempt = await db.authEmailAttempt.findFirstOrThrow({ where: { email, purpose: "password_reset" } })
    const input = { accessToken: "verified-token-for-testing", attemptId: attempt.id, newPassword: "new-password-123", newPasswordConfirmation: "new-password-123" }
    const results = await Promise.all([resetPlayerPasswordWithEmail(input), resetPlayerPasswordWithEmail(input)])
    expect(results.filter(result => result.success)).toHaveLength(1)
    const completed = results.find(result => result.success)
    const { readEmailLoginTicket } = await import("../auth/email-login-ticket")
    const { createCredentialVersion } = await import("../auth/credential-version")
    expect(completed?.success && readEmailLoginTicket(completed.loginTicket!)).toMatchObject({ id: player.id, credentialVersion: createCredentialVersion({ id: player.id, role: "player", passwordHash: "test-password-hash" }) })
    expect(results.filter(result => !result.success).every(result => !("loginTicket" in result))).toBe(true)
    expect((await db.player.findUniqueOrThrow({ where: { id: player.id } })).passwordHash).toBe("test-password-hash")
    expect((await db.authEmailAttempt.findUniqueOrThrow({ where: { id: attempt.id } })).consumedAt).not.toBeNull()
  })
})
