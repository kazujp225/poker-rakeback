import { afterAll, beforeEach, describe, expect, test, vi } from "vitest"

const nextAuthMock = vi.hoisted(() =>
  vi.fn(() => ({
    handlers: {},
    signIn: vi.fn(),
    signOut: vi.fn(),
    auth: vi.fn(),
  }))
)
const credentialsProviderMock = vi.hoisted(() =>
  vi.fn((configuration: unknown) => configuration)
)
const hashMock = vi.hoisted(() => vi.fn())
const authenticatePasswordAttemptMock = vi.hoisted(() => vi.fn())
const parseTrustedClientIpMock = vi.hoisted(() => vi.fn())
const LoginRateLimitErrorMock = vi.hoisted(
  () => class LoginRateLimitError extends Error {},
)
const LoginBusyErrorMock = vi.hoisted(
  () => class LoginBusyError extends Error {},
)
const getUserMock = vi.hoisted(() => vi.fn())
const getClaimsMock = vi.hoisted(() => vi.fn())
const dbMock = vi.hoisted(() => ({
  admin: { findUnique: vi.fn() },
  shopStaff: { findUnique: vi.fn() },
  player: { findUnique: vi.fn(), create: vi.fn() },
}))

vi.mock("next-auth", () => ({ default: nextAuthMock }))
vi.mock("next-auth/providers/credentials", () => ({
  default: credentialsProviderMock,
}))
vi.mock("@/lib/auth.config", () => ({ authConfig: {} }))
vi.mock("@/lib/db", () => ({ db: dbMock }))
vi.mock("@/lib/supabase-storage", () => ({
  getSupabaseAdmin: () => ({ auth: { getUser: getUserMock, getClaims: getClaimsMock } }),
}))
vi.mock("@/lib/auth/native-bcrypt", () => ({
  hashPassword: hashMock,
}))
vi.mock("@/lib/auth/password-attempt", () => ({
  authenticatePasswordAttempt: authenticatePasswordAttemptMock,
  parseTrustedClientIp: parseTrustedClientIpMock,
  LoginRateLimitError: LoginRateLimitErrorMock,
  LoginBusyError: LoginBusyErrorMock,
}))

type CredentialsAuthorize = (
  credentials: { email?: string; password?: string; token?: string; loginTicket?: string },
  request?: Request,
) => Promise<unknown>

const demoUsers = [
  { email: "admin@example.com", id: "admin-ichiro", role: "admin" },
  { email: "staff@metrocard.ph", id: "staff-metro", role: "shop_staff" },
  { email: "staff@solaire.ph", id: "staff-solaire", role: "shop_staff" },
  { email: "staff@rwm.ph", id: "staff-rwm", role: "shop_staff" },
  { email: "taro@example.com", id: "p-taro", role: "player" },
  { email: "hanako@example.com", id: "p-hanako", role: "player" },
  { email: "kenta@example.com", id: "p-kenta", role: "player" },
  { email: "newbie@example.com", id: "p-newbie", role: "player" },
] as const

async function loadAuthorize(
  nodeEnv: "production" | "development",
  allowDemoAuth?: string
): Promise<CredentialsAuthorize> {
  vi.resetModules()
  vi.unstubAllEnvs()
  vi.stubEnv("AUTH_SECRET", "test-credentials-secret-32-bytes")
  vi.stubEnv("NODE_ENV", nodeEnv)
  vi.stubEnv("ALLOW_DEMO_AUTH", allowDemoAuth ?? "")
  if (allowDemoAuth === undefined) delete process.env.ALLOW_DEMO_AUTH

  await import("@/lib/auth")

  const providerConfiguration = credentialsProviderMock.mock.calls.at(-1)?.[0] as
    | { authorize?: CredentialsAuthorize }
    | undefined
  if (!providerConfiguration?.authorize) {
    throw new Error("Credentials authorize callback was not registered")
  }
  return providerConfiguration.authorize
}

const databaseUsers = [
  {
    kind: "admin",
    email: "db-admin@example.com",
    row: {
      id: "db-admin",
      email: "db-admin@example.com",
      name: "DB Admin",
      passwordHash: "admin-hash",
      status: "active",
    },
    expected: {
      id: "db-admin",
      email: "db-admin@example.com",
      name: "DB Admin",
      role: "admin",
    },
  },
  {
    kind: "shopStaff",
    email: "db-staff@example.com",
    row: {
      id: "db-staff",
      email: "db-staff@example.com",
      name: "DB Staff",
      roomId: "room-db",
      passwordHash: "staff-hash",
      status: "active",
    },
    expected: {
      id: "db-staff",
      email: "db-staff@example.com",
      name: "DB Staff",
      role: "shop_staff",
      scopeId: "room-db",
    },
  },
  {
    kind: "player",
    email: "db-player@example.com",
    row: {
      id: "db-player",
      email: "db-player@example.com",
      screenName: "DB Player",
      passwordHash: "player-hash",
      status: "active",
    },
    expected: {
      id: "db-player",
      email: "db-player@example.com",
      name: "DB Player",
      role: "player",
    },
  },
] as const

beforeEach(() => {
  vi.clearAllMocks()
  getUserMock.mockReset()
  getClaimsMock.mockReset()
  getClaimsMock.mockResolvedValue({ data: { claims: { sub: "supabase-user", amr: [{ method: "otp" }] } }, error: null })
  dbMock.admin.findUnique.mockResolvedValue(null)
  dbMock.shopStaff.findUnique.mockResolvedValue(null)
  dbMock.player.findUnique.mockResolvedValue(null)
  dbMock.player.create.mockResolvedValue(null)
  authenticatePasswordAttemptMock.mockResolvedValue(null)
  parseTrustedClientIpMock.mockReturnValue("203.0.113.7")
  hashMock.mockResolvedValue("generated-hash")
})

afterAll(() => {
  vi.unstubAllEnvs()
})

describe("Credentials authorize demo identity guard", () => {
  test.each(["false", "true"])(
    "本番ではALLOW_DEMO_AUTH=%sでも全固定デモメールをDB照合前に拒否する",
    async (allowDemoAuth) => {
      const authorize = await loadAuthorize("production", allowDemoAuth)

      for (const demo of demoUsers) {
        await expect(
          authorize({ email: demo.email, password: "arbitrary-password" })
        ).resolves.toBeNull()
      }

      expect(authenticatePasswordAttemptMock).not.toHaveBeenCalled()
    }
  )

  test.each([undefined, "false"])(
    "非本番でも明示opt-inが%sなら固定デモメールを拒否する",
    async (allowDemoAuth) => {
      const authorize = await loadAuthorize("development", allowDemoAuth)

      await expect(
        authorize({ email: " ADMIN@EXAMPLE.COM ", password: "anything" })
      ).resolves.toBeNull()
      expect(authenticatePasswordAttemptMock).not.toHaveBeenCalled()
    }
  )

  test("非本番の明示opt-inではexact固定リストだけをsynthetic demoとして返す", async () => {
    const authorize = await loadAuthorize("development", "true")

    for (const demo of demoUsers) {
      await expect(
        authorize({ email: demo.email.toUpperCase(), password: "anything" })
      ).resolves.toMatchObject({
        id: demo.id,
        email: demo.email,
        role: demo.role,
        isDemo: true,
      })
    }

    for (const email of ["administrator@example.com", "staff@unknown.example"]) {
      await expect(authorize({ email, password: "anything" })).resolves.toBeNull()
    }
  })

  test.each([
    ["admin", "admin-ichiro"],
    ["shopStaff", "staff-metro"],
    ["player", "p-taro"],
  ] as const)("DBの%s行が固定デモIDならメール変更後も拒否する", async (kind, id) => {
    const authorize = await loadAuthorize("production", "false")
    const email = `renamed-${kind.toLowerCase()}@example.com`
    const row = {
      id,
      email,
      name: "Renamed demo",
      role:
        kind === "admin"
          ? ("admin" as const)
          : kind === "shopStaff"
            ? ("shop_staff" as const)
            : ("player" as const),
      scopeId: kind === "shopStaff" ? "room-1" : null,
      passwordHash: "stored-hash",
      status: "active",
    }
    authenticatePasswordAttemptMock.mockImplementationOnce(
      async ({ rejectIdentity }: { rejectIdentity: (identity: typeof row) => boolean }) => {
        expect(rejectIdentity(row)).toBe(true)
        return null
      },
    )

    await expect(authorize({ email, password: "valid-password" })).resolves.toBeNull()
    expect(authenticatePasswordAttemptMock).toHaveBeenCalledOnce()
  })

  test("Supabase検証トークンの固定デモメールを拒否する", async () => {
    const authorize = await loadAuthorize("production", "false")
    getUserMock.mockResolvedValue({
      data: {
        user: {
          id: "supabase-user",
          email: "ADMIN@EXAMPLE.COM",
          email_confirmed_at: "2026-08-27T00:00:00.000Z",
        },
      },
      error: null,
    })

    await expect(authorize({ token: "opaque-token" })).resolves.toBeNull()
    expect(dbMock.player.findUnique).not.toHaveBeenCalled()
    expect(dbMock.player.create).not.toHaveBeenCalled()
  })

  test("Supabase検証トークンでも固定デモIDの既存playerを拒否する", async () => {
    const authorize = await loadAuthorize("production", "false")
    getUserMock.mockResolvedValue({
      data: {
        user: {
          id: "supabase-user",
          email: "renamed-player@example.com",
          email_confirmed_at: "2026-08-27T00:00:00.000Z",
        },
      },
      error: null,
    })
    dbMock.player.findUnique.mockResolvedValue({
      id: "p-taro",
      email: "renamed-player@example.com",
      screenName: "Renamed demo",
      status: "active",
    })

    await expect(authorize({ token: "opaque-token" })).resolves.toBeNull()
  })
})

describe("Credentials authorize database users", () => {
  test("DB例外時に認証ユーザーへフォールバックせず、資格情報なしで記録する", async () => {
    const authorize = await loadAuthorize("production", "false")
    const error = new Error("database unavailable")
    authenticatePasswordAttemptMock.mockRejectedValue(error)
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {})

    await expect(
      authorize({ email: "normal@example.com", password: "password" })
    ).resolves.toBeNull()
    expect(consoleError).toHaveBeenCalledWith("[auth.credentials] unexpected error", error)
    expect(JSON.stringify(consoleError.mock.calls)).not.toMatch(/normal@example\.com|"password"/)
    consoleError.mockRestore()
  })

  test("LoginBusyErrorは記録せずnullを返す", async () => {
    const authorize = await loadAuthorize("production", "false")
    authenticatePasswordAttemptMock.mockRejectedValue(new LoginBusyErrorMock())
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {})

    await expect(
      authorize({ email: "normal@example.com", password: "password" })
    ).resolves.toBeNull()
    expect(consoleError).not.toHaveBeenCalled()
    consoleError.mockRestore()
  })

  test.each([
    ["欠落", {}],
    ["空", { "cf-connecting-ip": "" }],
    ["invalid", { "cf-connecting-ip": "not-an-ip" }],
    ["複数", { "cf-connecting-ip": "203.0.113.1, 203.0.113.2" }],
  ])(
    "productionの%s CFはXFF末尾のIPで認証を続行する（Cloudflare非経由の本番でログイン不能にしない）",
    async (_case, headers) => {
      const authorize = await loadAuthorize("production", "false")
      const actual = await vi.importActual<
        typeof import("@/lib/auth/password-attempt")
      >("@/lib/auth/password-attempt")
      parseTrustedClientIpMock.mockImplementation(actual.parseTrustedClientIp)
      authenticatePasswordAttemptMock.mockResolvedValue(null)

      await expect(
        authorize(
          { email: "normal@example.com", password: "password" },
          new Request("https://example.com/api/auth/callback/credentials", {
            headers: {
              ...headers,
              "x-forwarded-for": "198.51.100.20",
            },
          }),
        ),
      ).resolves.toBeNull()

      expect(authenticatePasswordAttemptMock).toHaveBeenCalledWith(
        expect.objectContaining({ ip: "198.51.100.20" }),
      )
    },
  )

  test("productionでプロキシ由来ヘッダが皆無ならpassword transaction前に閉じる", async () => {
    const authorize = await loadAuthorize("production", "false")
    const actual = await vi.importActual<
      typeof import("@/lib/auth/password-attempt")
    >("@/lib/auth/password-attempt")
    parseTrustedClientIpMock.mockImplementation(actual.parseTrustedClientIp)

    await expect(
      authorize(
        { email: "normal@example.com", password: "password" },
        new Request("https://example.com/api/auth/callback/credentials"),
      ),
    ).resolves.toBeNull()

    expect(authenticatePasswordAttemptMock).not.toHaveBeenCalled()
  })

  test("productionでクライアントが偽装したXFF先頭ではなく末尾のIPを使う", async () => {
    const authorize = await loadAuthorize("production", "false")
    const actual = await vi.importActual<
      typeof import("@/lib/auth/password-attempt")
    >("@/lib/auth/password-attempt")
    parseTrustedClientIpMock.mockImplementation(actual.parseTrustedClientIp)
    authenticatePasswordAttemptMock.mockResolvedValue(null)

    await expect(
      authorize(
        { email: "normal@example.com", password: "password" },
        new Request("https://example.com/api/auth/callback/credentials", {
          headers: { "x-forwarded-for": "1.1.1.1, 203.0.113.9" },
        }),
      ),
    ).resolves.toBeNull()

    expect(authenticatePasswordAttemptMock).toHaveBeenCalledWith(
      expect.objectContaining({ ip: "203.0.113.9" }),
    )
  })

  test.each(databaseUsers)(
    "$kindのactive通常ユーザーはvalid passwordで正しいsession userになる",
    async ({ email, expected }) => {
      const authorize = await loadAuthorize("production", "false")
      authenticatePasswordAttemptMock.mockResolvedValue(expected)
      const request = new Request("https://example.com/api/auth/callback/credentials")

      await expect(
        authorize(
          { email: email.toUpperCase(), password: "valid-password" },
          request,
        ),
      ).resolves.toEqual(expected)
      expect(parseTrustedClientIpMock).toHaveBeenCalledWith(request)
      expect(authenticatePasswordAttemptMock).toHaveBeenCalledWith(
        expect.objectContaining({
          database: dbMock,
          email,
          password: "valid-password",
          ip: "203.0.113.7",
        }),
      )
    }
  )

  test.each(databaseUsers)(
    "$kindのsuspended通常ユーザーをhash一致でも拒否する",
    async ({ email }) => {
      const authorize = await loadAuthorize("production", "false")

      await expect(
        authorize({ email, password: "valid-password" })
      ).resolves.toBeNull()
      expect(authenticatePasswordAttemptMock).toHaveBeenCalledOnce()
    }
  )

  test.each(databaseUsers)(
    "$kindのactive通常ユーザーをinvalid passwordで拒否する",
    async ({ email }) => {
      const authorize = await loadAuthorize("production", "false")

      await expect(
        authorize({ email, password: "invalid-password" })
      ).resolves.toBeNull()
      expect(authenticatePasswordAttemptMock).toHaveBeenCalledOnce()
    }
  )

  test("lockout専用errorだけはAuth.jsへ伝播する", async () => {
    const authorize = await loadAuthorize("production", "false")
    authenticatePasswordAttemptMock.mockRejectedValue(
      new LoginRateLimitErrorMock(),
    )

    await expect(
      authorize({ email: "normal@example.com", password: "password" }),
    ).rejects.toBeInstanceOf(LoginRateLimitErrorMock)
  })
})


describe("Credentials verified email token sign-in", () => {
  function verifiedUser() {
    getUserMock.mockResolvedValue({ data: { user: {
      id: "supabase-user", email: "member@example.com",
      email_confirmed_at: "2026-09-08T00:00:00.000Z",
      app_metadata: { provider: "email", providers: ["email", "google"] },
    } }, error: null })
    dbMock.player.findUnique.mockResolvedValue({
      id: "member-1", email: "member@example.com", screenName: "Member", status: "active", passwordHash: "stored-hash",
    })
  }

  test.each(["otp", "magiclink", "recovery", "email/signup", "password"])(
    "外部で検証済みの%s tokenだけではアプリに再ログインできない", async (method) => {
      const authorize = await loadAuthorize("production")
      verifiedUser()
      getClaimsMock.mockResolvedValue({ data: { claims: { sub: "supabase-user", amr: [{ method }] } }, error: null })
      await expect(authorize({ token: "verified-token" })).resolves.toBeNull()
      expect(getClaimsMock).not.toHaveBeenCalled()
      expect(dbMock.player.create).not.toHaveBeenCalled()
    },
  )

  test.each([
    { amr: [{ method: "oauth" }] },
    { amr: [{ method: "oauth" }, { method: "otp" }] },
    { amr: [{ method: "token_refresh" }] },
    { amr: [] },
    { amr: undefined },
  ])("rejects OAuth or missing email authentication even with email provider metadata ($amr)", async ({ amr }) => {
    const authorize = await loadAuthorize("production")
    verifiedUser()
    getClaimsMock.mockResolvedValue({ data: { claims: { sub: "supabase-user", amr } }, error: null })
    await expect(authorize({ token: "verified-token" })).resolves.toBeNull()
    expect(dbMock.player.findUnique).not.toHaveBeenCalled()
    expect(dbMock.player.create).not.toHaveBeenCalled()
  })

  test("rejects invalid claims and mismatched token subjects", async () => {
    const authorize = await loadAuthorize("production")
    verifiedUser()
    getClaimsMock.mockResolvedValueOnce({ data: null, error: new Error("invalid signature") })
    await expect(authorize({ token: "invalid-token" })).resolves.toBeNull()
    getClaimsMock.mockResolvedValueOnce({ data: { claims: { sub: "another-user", amr: [{ method: "otp" }] } }, error: null })
    await expect(authorize({ token: "mismatched-token" })).resolves.toBeNull()
    expect(dbMock.player.findUnique).not.toHaveBeenCalled()
  })

  test("email token does not provision an unregistered player", async () => {
    const authorize = await loadAuthorize("production")
    verifiedUser()
    dbMock.player.findUnique.mockResolvedValue(null)
    await expect(authorize({ token: "verified-token" })).resolves.toBeNull()
    expect(dbMock.player.create).not.toHaveBeenCalled()
  })
})

describe("Credentials email login ticket", () => {
  test("完了時のチケットでだけログインし、認証情報が変わったら拒否する", async () => {
    const authorize = await loadAuthorize("production")
    const { createEmailLoginTicket } = await import("./email-login-ticket")
    const player = { id: "ticket-player", email: "ticket@example.invalid", screenName: "Ticket Player", status: "active", passwordHash: "original-hash" }
    dbMock.player.findUnique.mockResolvedValue(player)
    const loginTicket = createEmailLoginTicket(player)
    await expect(authorize({ loginTicket })).resolves.toMatchObject({ id: player.id, role: "player", credentialVersion: expect.stringMatching(/^[a-f0-9]{64}$/) })
    expect(getUserMock).not.toHaveBeenCalled()
    dbMock.player.findUnique.mockResolvedValue({ ...player, passwordHash: "reset-hash" })
    await expect(authorize({ loginTicket })).resolves.toBeNull()
    await expect(authorize({ loginTicket: createEmailLoginTicket({ ...player, passwordHash: "reset-hash" }) })).resolves.toMatchObject({ id: player.id })
  })

  test("改ざん・期限切れのチケットをDBより前に拒否する", async () => {
    const authorize = await loadAuthorize("production")
    const { createEmailLoginTicket } = await import("./email-login-ticket")
    const loginTicket = createEmailLoginTicket({ id: "ticket-player", passwordHash: "original-hash" })
    for (const invalid of ["", "x".repeat(1025), "untrusted.token", loginTicket + ".extra", loginTicket.slice(0, -1) + (loginTicket.endsWith("a") ? "b" : "a")]) {
      await expect(authorize({ loginTicket: invalid })).resolves.toBeNull()
    }
    vi.useFakeTimers()
    try {
      vi.setSystemTime(Date.now() + 60_001)
      await expect(authorize({ loginTicket })).resolves.toBeNull()
    } finally { vi.useRealTimers() }
    expect(dbMock.player.findUnique).not.toHaveBeenCalled()
  })

  test.each(["missing", "suspended", "demo"])("%sプレイヤーへチケットでログインできない", async state => {
    const authorize = await loadAuthorize("production")
    const { createEmailLoginTicket } = await import("./email-login-ticket")
    const player = { id: state === "demo" ? "p-taro" : "ticket-player", passwordHash: "original-hash", email: "ticket@example.invalid", screenName: "Ticket", status: state === "suspended" ? "suspended" : "active" }
    dbMock.player.findUnique.mockResolvedValue(state === "missing" ? null : player)
    await expect(authorize({ loginTicket: createEmailLoginTicket(player) })).resolves.toBeNull()
  })
})
