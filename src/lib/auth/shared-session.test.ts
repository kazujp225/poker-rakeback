import { afterEach, describe, expect, test, vi } from "vitest"
import {
  SHARED_SESSION_COOKIE_NAME,
  isSharedSessionOrigin,
  resolveSharedCookieDomain,
  resolveSharedSessionOrigins,
  sharedSessionReturnUrl,
  type SharedSessionEnvironment,
} from "./shared-session"

const base: SharedSessionEnvironment = {
  NODE_ENV: "production",
  AUTH_URL: "https://poker-banana.com",
  AUTH_COOKIE_DOMAIN: "poker-banana.com",
  SHARED_SESSION_ORIGINS: "https://community.poker-banana.com",
}

describe("サブドメインとのログイン共有の設定", () => {
  test("未設定なら共有しない（従来どおり本体だけの Cookie）", () => {
    expect(resolveSharedCookieDomain({ ...base, AUTH_COOKIE_DOMAIN: undefined, SHARED_SESSION_ORIGINS: undefined })).toBeNull()
    expect(resolveSharedSessionOrigins({ ...base, SHARED_SESSION_ORIGINS: "" })).toEqual([])
  })

  test.each(["poker-banana.com", ".poker-banana.com", "Poker-Banana.com"])("Cookie ドメイン %s を正規化する", (value) => {
    expect(resolveSharedCookieDomain({ ...base, AUTH_COOKIE_DOMAIN: value })).toBe("poker-banana.com")
  })

  test("www 付きの本体でも親ドメインで共有できる", () => {
    expect(resolveSharedCookieDomain({ ...base, AUTH_URL: "https://www.poker-banana.com" })).toBe("poker-banana.com")
  })

  test.each([
    ["本体と無関係なドメイン", { AUTH_COOKIE_DOMAIN: "example.com" }],
    ["本体より下のドメイン", { AUTH_COOKIE_DOMAIN: "community.poker-banana.com" }],
    ["トップレベルだけ", { AUTH_COOKIE_DOMAIN: "com" }],
    ["不正な文字", { AUTH_COOKIE_DOMAIN: "poker banana.com" }],
    ["本体が http", { NODE_ENV: "development", AUTH_URL: "http://localhost:3000" }],
  ])("%s は起動時に拒否する", (_label, override) => {
    expect(() => resolveSharedCookieDomain({ ...base, ...override })).toThrow("Shared session domain is not configured correctly")
  })

  test.each([
    ["http", "http://community.poker-banana.com"],
    ["ドメイン外", "https://community.example.com"],
    ["ドメイン名の後ろに別ドメイン", "https://community.poker-banana.com.evil.com"],
    ["ポート付き", "https://community.poker-banana.com:8443"],
    ["パス付き", "https://community.poker-banana.com/app"],
    ["ワイルドカード", "https://*.poker-banana.com"],
  ])("許可する origin に %s は使えない", (_label, value) => {
    expect(() => resolveSharedSessionOrigins({ ...base, SHARED_SESSION_ORIGINS: value })).toThrow()
  })

  test("Cookie ドメイン無しで origin だけ設定するのは拒否する", () => {
    expect(() => resolveSharedSessionOrigins({ ...base, AUTH_COOKIE_DOMAIN: undefined })).toThrow()
  })

  test("許可した origin だけを受け付ける", () => {
    const env = { ...base, SHARED_SESSION_ORIGINS: "https://community.poker-banana.com, https://shop.poker-banana.com/" }
    expect(resolveSharedSessionOrigins(env)).toEqual(["https://community.poker-banana.com", "https://shop.poker-banana.com"])
    expect(isSharedSessionOrigin("https://community.poker-banana.com", env)).toBe(true)
    expect(isSharedSessionOrigin("https://evil.poker-banana.com", env)).toBe(false)
    expect(isSharedSessionOrigin("https://community.poker-banana.com.evil.com", env)).toBe(false)
    expect(isSharedSessionOrigin(null, env)).toBe(false)
  })

  test("ログイン後の戻り先は許可した origin の URL だけ", () => {
    expect(sharedSessionReturnUrl("https://community.poker-banana.com/threads/1?x=1#c", base)).toBe("https://community.poker-banana.com/threads/1?x=1#c")
    for (const bad of [
      "https://evil.com/",
      "//community.poker-banana.com/",
      "/player/home",
      "javascript:alert(1)",
      "https://user:pass@community.poker-banana.com/",
      "https://community.poker-banana.com\\@evil.com/",
      "https://community.poker-banana.com.evil.com/",
      null,
    ]) {
      expect(sharedSessionReturnUrl(bad, base)).toBeNull()
    }
  })
})

describe.sequential("ログイン Cookie の設定", () => {
  const keys = ["AUTH_SECRET", "AUTH_URL", "AUTH_COOKIE_DOMAIN", "SHARED_SESSION_ORIGINS"] as const
  const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]))
  afterEach(() => {
    for (const key of keys) {
      if (original[key] === undefined) delete process.env[key]
      else process.env[key] = original[key]
    }
    vi.resetModules()
  })

  async function loadCookies(env: Partial<Record<(typeof keys)[number], string>>) {
    vi.resetModules()
    for (const key of keys) delete process.env[key]
    process.env.AUTH_SECRET = "test-only-auth-secret-value-0000000001"
    Object.assign(process.env, env)
    return (await import("@/lib/auth.config")).authConfig.cookies.sessionToken
  }

  test("共有しない時は Cookie 名もドメインも変えない", async () => {
    const cookie = await loadCookies({})
    expect(cookie).not.toHaveProperty("name")
    expect(cookie.options).not.toHaveProperty("domain")
  })

  test("共有する時は専用の名前で親ドメインに出す", async () => {
    const cookie = await loadCookies({ AUTH_URL: "https://poker-banana.com", AUTH_COOKIE_DOMAIN: "poker-banana.com" })
    expect(cookie).toMatchObject({ name: SHARED_SESSION_COOKIE_NAME, options: { domain: "poker-banana.com", secure: true } })
  })
})
