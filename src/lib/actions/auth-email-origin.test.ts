import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

const headersMock = vi.hoisted(() => vi.fn())
const hashMock = vi.hoisted(() => vi.fn())
const signInWithOtpMock = vi.hoisted(() => vi.fn())
const getSupabaseAdminMock = vi.hoisted(() => vi.fn())
const dbMock = vi.hoisted(() => ({
  $transaction: vi.fn(),
  $executeRaw: vi.fn(),
  player: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
  },
  authEmailAttempt: {
    count: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
}))

vi.mock("next/headers", () => ({ headers: headersMock }))
vi.mock("@/lib/auth/native-bcrypt", () => ({
  hashPassword: hashMock,
  comparePassword: vi.fn(),
}))
vi.mock("@/lib/auth", () => ({ signIn: vi.fn() }))
vi.mock("@/lib/auth/require-role", () => ({
  requireAuth: vi.fn(),
  requireShopStaffForPasswordChange: vi.fn(),
}))
vi.mock("@/lib/db", () => ({ db: dbMock }))
vi.mock("@/lib/supabase-storage", () => ({
  getSupabaseAdmin: getSupabaseAdminMock,
}))

import {
  requestPlayerPasswordReset,
  requestPlayerSignupVerification,
} from "@/lib/actions/auth"

function signupForm() {
  const formData = new FormData()
  formData.set("email", "player@example.com")
  formData.set("screenName", "Player")
  formData.set("password", "secret-password")
  return formData
}

function resetForm() {
  const formData = new FormData()
  formData.set("email", "player@example.com")
  return formData
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv("NODE_ENV", "production")
  vi.stubEnv("AUTH_URL", "https://app.example")
  vi.stubEnv("NEXTAUTH_URL", "")
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://public-attacker.example")
  vi.stubEnv("VERCEL_URL", "vercel-attacker.example")
  headersMock.mockResolvedValue(
    new Headers({
      host: "host-attacker.example",
      "x-forwarded-host": "forwarded-attacker.example",
      "x-forwarded-proto": "http",
    }),
  )
  hashMock.mockResolvedValue("password-hash")
  dbMock.$transaction.mockImplementation(callback => callback(dbMock))
  dbMock.$executeRaw.mockResolvedValue(1)
  dbMock.authEmailAttempt.update.mockResolvedValue({})
  dbMock.player.findUnique.mockResolvedValue(null)
  dbMock.player.findFirst.mockResolvedValue({ id: "player-1" })
  dbMock.authEmailAttempt.count.mockResolvedValue(0)
  dbMock.authEmailAttempt.create.mockImplementation(({ data }) => ({
    id: data.purpose === "signup" ? "signup-attempt" : "reset-attempt",
  }))
  dbMock.authEmailAttempt.delete.mockResolvedValue({})
  signInWithOtpMock.mockResolvedValue({ error: null })
  getSupabaseAdminMock.mockReturnValue({
    auth: { signInWithOtp: signInWithOtpMock },
  })
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("authentication email canonical origin", () => {
  test("signupはrequest Host/XFH/protoを読まずAUTH_URLだけでredirectを作る", async () => {
    await expect(requestPlayerSignupVerification(signupForm())).resolves.toEqual({
      success: true,
      data: { email: "player@example.com" },
    })

    expect(signInWithOtpMock).toHaveBeenCalledWith({
      email: "player@example.com",
      options: expect.objectContaining({
        emailRedirectTo:
          "https://app.example/auth/email-verified?purpose=signup&attempt=signup-attempt",
      }),
    })
    expect(headersMock).not.toHaveBeenCalled()
  })

  test("password resetもrequest headerを読まずlegacy aliasだけでredirectを作る", async () => {
    vi.stubEnv("AUTH_URL", undefined)
    vi.stubEnv("NEXTAUTH_URL", "https://legacy.example")

    await expect(requestPlayerPasswordReset(resetForm())).resolves.toEqual({
      success: true,
      data: { email: "player@example.com" },
    })

    expect(signInWithOtpMock).toHaveBeenCalledWith({
      email: "player@example.com",
      options: expect.objectContaining({
        emailRedirectTo:
          "https://legacy.example/auth/email-verified?purpose=password_reset&attempt=reset-attempt",
      }),
    })
    expect(headersMock).not.toHaveBeenCalled()
  })

  test.each([
    ["missing", undefined],
    ["blank", " "],
    ["invalid", "https://app.example/path"],
  ])("signupはproductionの%s originをDBより前に拒否する", async (_label, authUrl) => {
    vi.stubEnv("AUTH_URL", authUrl)
    vi.stubEnv("NEXTAUTH_URL", undefined)

    await expect(requestPlayerSignupVerification(signupForm())).resolves.toMatchObject({
      success: false,
    })
    expect(dbMock.player.findUnique).not.toHaveBeenCalled()
    expect(dbMock.authEmailAttempt.create).not.toHaveBeenCalled()
    expect(getSupabaseAdminMock).not.toHaveBeenCalled()
  })

  test("password resetはblank primaryをlegacyへfallbackせずDBより前に拒否する", async () => {
    vi.stubEnv("AUTH_URL", " ")
    vi.stubEnv("NEXTAUTH_URL", "https://legacy.example")

    await expect(requestPlayerPasswordReset(resetForm())).resolves.toMatchObject({
      success: false,
    })
    expect(dbMock.player.findFirst).not.toHaveBeenCalled()
    expect(dbMock.authEmailAttempt.create).not.toHaveBeenCalled()
    expect(getSupabaseAdminMock).not.toHaveBeenCalled()
  })
})
