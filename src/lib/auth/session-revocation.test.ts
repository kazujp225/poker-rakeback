import type { NextAuthConfig } from "next-auth"
import { afterEach, beforeEach, expect, test, vi } from "vitest"

const captured = vi.hoisted(() => ({ config: null as NextAuthConfig | null }))
const database = vi.hoisted(() => ({
  admin: { findUnique: vi.fn() },
  shopStaff: { findUnique: vi.fn() },
  player: { findUnique: vi.fn() },
}))
vi.mock("next-auth", () => ({ default: (config: NextAuthConfig) => { captured.config = config; return { handlers: {}, auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() } } }))
vi.mock("@/lib/db", () => ({ db: database }))

beforeEach(async () => {
  vi.resetModules()
  vi.resetAllMocks()
  vi.stubEnv("AUTH_SECRET", "test-session-revocation-secret-32-bytes")
  vi.stubEnv("ALLOW_DEMO_AUTH", "false")
  for (const model of Object.values(database)) model.findUnique.mockResolvedValue({ id: "account", passwordHash: "changed-hash", status: "active" })
  database.shopStaff.findUnique.mockResolvedValue({ id: "account", passwordHash: "changed-hash", status: "active", roomId: "room", room: { status: "active" } })
  await import("@/lib/auth")
})
afterEach(() => vi.unstubAllEnvs())

test.each(["admin", "shop_staff", "player"])("%sの失効検証情報がない既存JWTを拒否する", async role => {
  const callback = captured.config!.callbacks!.jwt!
  const token = { id: "account", role, scopeId: "room" }
  expect(await callback({ token } as unknown as Parameters<typeof callback>[0])).toBeNull()
})

async function signedToken(role: "admin" | "shop_staff" | "player", passwordHash = "changed-hash") {
  const { createCredentialVersion } = await import("./credential-version")
  const callback = captured.config!.callbacks!.jwt!
  const user = { id: "account", email: "account@example.invalid", role, scopeId: role === "shop_staff" ? "room" : undefined, credentialVersion: createCredentialVersion({ id: "account", role, passwordHash }) }
  return callback({ token: {}, user, trigger: "signIn" } as unknown as Parameters<typeof callback>[0])
}

test.each(["admin", "shop_staff", "player"] as const)("%sの変更前JWTを拒否し、新しいログインだけを通す", async role => {
  const token = await signedToken(role)
  expect(token).toMatchObject({ id: "account", role, credentialVersion: expect.stringMatching(/^[a-f0-9]{64}$/) })
  const model = role === "shop_staff" ? database.shopStaff : database[role]
  model.findUnique.mockResolvedValue({ passwordHash: "new-hash", status: "active", ...(role === "shop_staff" ? { roomId: "room", room: { status: "active" } } : {}) })
  const callback = captured.config!.callbacks!.jwt!
  expect(await callback({ token } as unknown as Parameters<typeof callback>[0])).toBeNull()
  expect(await signedToken(role, "new-hash")).toMatchObject({ id: "account" })
})

test.each(["admin", "shop_staff", "player"] as const)("%sの停止・削除後も既存JWTを拒否する", async role => {
  const token = await signedToken(role)
  const callback = captured.config!.callbacks!.jwt!
  const model = role === "shop_staff" ? database.shopStaff : database[role]
  for (const account of [null, { passwordHash: "changed-hash", status: "suspended" }]) {
    model.findUnique.mockResolvedValue(account)
    expect(await callback({ token } as unknown as Parameters<typeof callback>[0])).toBeNull()
  }
})

test("店舗移動・店舗停止を古いJWTで迂回できない", async () => {
  const token = await signedToken("shop_staff")
  const callback = captured.config!.callbacks!.jwt!
  for (const account of [
    { passwordHash: "changed-hash", status: "active", roomId: "other-room", room: { status: "active" } },
    { passwordHash: "changed-hash", status: "active", roomId: "room", room: { status: "archived" } },
  ]) {
    database.shopStaff.findUnique.mockResolvedValue(account)
    expect(await callback({ token } as unknown as Parameters<typeof callback>[0])).toBeNull()
  }
})

test("クライアントのsession更新で認証情報・ID・権限を書き換えられない", async () => {
  const token = await signedToken("player")
  const callback = captured.config!.callbacks!.jwt!
  const refreshed = await callback({ token, trigger: "update", session: { id: "other", role: "admin", credentialVersion: "forged" } } as unknown as Parameters<typeof callback>[0])
  expect(refreshed).toEqual(token)
  database.player.findUnique.mockResolvedValue({ passwordHash: "new-hash", status: "active" })
  const { createCredentialVersion } = await import("./credential-version")
  expect(await callback({ token, trigger: "update", session: { credentialVersion: createCredentialVersion({ id: "account", role: "player", passwordHash: "new-hash" }) } } as unknown as Parameters<typeof callback>[0])).toBeNull()
})

test("パスワードハッシュも失効検証値もクライアントsessionへ返さない", async () => {
  const token = await signedToken("player")
  const callback = captured.config!.callbacks!.session!
  const session = await callback({ session: { user: { name: "Account", email: "account@example.invalid" }, expires: "2099-01-01" }, token } as unknown as Parameters<typeof callback>[0])
  expect(JSON.stringify(session)).not.toContain("changed-hash")
  expect(session.user).not.toHaveProperty("credentialVersion")
  expect(session).not.toHaveProperty("credentialVersion")
})

test("同じハッシュでも別アカウント・別権限の失効検証値は使えない", async () => {
  const { createCredentialVersion, matchesCredentialVersion } = await import("./credential-version")
  const identity = { id: "account", role: "player" as const, passwordHash: "changed-hash" }
  const version = createCredentialVersion(identity)
  expect(matchesCredentialVersion(version, { ...identity, id: "other" })).toBe(false)
  expect(matchesCredentialVersion(version, { ...identity, role: "admin" })).toBe(false)
  for (const malformed of [undefined, null, "", "x".repeat(64), "a".repeat(63), "a".repeat(65)]) expect(matchesCredentialVersion(malformed, identity)).toBe(false)
})

test.each(["admin", "shop_staff", "player"] as const)("実Auth.jsの%s Cookieを変更後に再送してもsessionを復活できない", async role => {
  const { Auth } = await import("@auth/core")
  const { default: Credentials } = await import("@auth/core/providers/credentials")
  const { createCredentialVersion } = await import("./credential-version")
  let passwordHash = "changed-hash"
  const config: NextAuthConfig = {
    ...captured.config!, basePath: "/api/auth", trustHost: true,
    providers: [Credentials({ authorize: () => ({ id: "account", name: "Account", email: "account@example.invalid", role, scopeId: role === "shop_staff" ? "room" : undefined, credentialVersion: createCredentialVersion({ id: "account", role, passwordHash }) }) })],
    logger: { error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
  }
  const request = (path: string, init?: RequestInit) => Auth(new Request(`https://test.example/api/auth/${path}`, init), config)
  const login = async () => {
    const csrf = await request("csrf")
    const { csrfToken } = await csrf.json()
    const cookie = csrf.headers.getSetCookie().map(value => value.split(";")[0]).join("; ")
    const response = await request("callback/credentials", { method: "POST", headers: { cookie, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrfToken }) })
    expect(response.status).toBe(302)
    const sessionCookie = response.headers.getSetCookie().filter(value => value.includes("authjs.session-token")).map(value => value.split(";")[0]).join("; ")
    expect(sessionCookie).toMatch(/authjs.session-token=.+/)
    return sessionCookie
  }
  const oldCookie = await login()
  const before = await request("session", { headers: { cookie: oldCookie } })
  expect(await before.json()).toMatchObject({ user: { id: "account", role } })
  passwordHash = "new-hash"
  const model = role === "shop_staff" ? database.shopStaff : database[role]
  model.findUnique.mockResolvedValue({ passwordHash, status: "active", ...(role === "shop_staff" ? { roomId: "room", room: { status: "active" } } : {}) })
  for (let retry = 0; retry < 2; retry++) {
    const denied = await request("session", { headers: { cookie: oldCookie } })
    expect(await denied.json()).toBeNull()
    expect(denied.headers.get("set-cookie")).toContain("Max-Age=0")
  }
  const newCookie = await login()
  const after = await request("session", { headers: { cookie: newCookie } })
  expect(await after.json()).toMatchObject({ user: { id: "account", role } })
  model.findUnique.mockRejectedValue(new Error("private database credentials"))
  const failure = await request("session", { headers: { cookie: newCookie } })
  expect(await failure.json()).toBeNull()
  expect(JSON.stringify(vi.mocked(config.logger!.error!).mock.calls)).not.toContain("private database credentials")
})
