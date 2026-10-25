import { Auth } from "@auth/core"
import Credentials from "@auth/core/providers/credentials"
import { afterEach, describe, expect, test, vi } from "vitest"
import { SHARED_SESSION_COOKIE_NAME } from "./shared-session"

// 本物の Auth.js に本体の Cookie 設定を渡し、ログイン時・ログアウト時の Set-Cookie を確かめる。

const keys = ["AUTH_SECRET", "AUTH_URL", "AUTH_COOKIE_DOMAIN", "SHARED_SESSION_ORIGINS"] as const
const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]))
afterEach(() => {
  for (const key of keys) {
    if (original[key] === undefined) delete process.env[key]
    else process.env[key] = original[key]
  }
  vi.resetModules()
})

async function authWith(env: Partial<Record<(typeof keys)[number], string>>) {
  vi.resetModules()
  for (const key of keys) delete process.env[key]
  process.env.AUTH_SECRET = "test-only-auth-secret-with-at-least-32-bytes"
  Object.assign(process.env, env)
  const { authConfig } = await import("@/lib/auth.config")
  const config = {
    basePath: "/api/auth",
    secret: process.env.AUTH_SECRET,
    trustHost: true,
    session: authConfig.session,
    cookies: authConfig.cookies,
    providers: [Credentials({
      credentials: { email: { type: "email" }, password: { type: "password" } },
      authorize: () => ({ id: "p1", email: "person@example.com", name: "Valid User", role: "player" as const }),
    })],
    logger: { error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
  }
  return (request: Request) => Auth(request, config)
}

async function signIn(handler: (request: Request) => Promise<Response>) {
  const csrf = await handler(new Request("https://poker-banana.com/api/auth/csrf"))
  const { csrfToken } = (await csrf.json()) as { csrfToken: string }
  const csrfCookie = csrf.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ")
  const response = await handler(new Request("https://poker-banana.com/api/auth/callback/credentials", {
    method: "POST",
    headers: { cookie: csrfCookie, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ csrfToken, email: "person@example.com", password: "x" }),
  }))
  return { response, csrfToken, csrfCookie }
}

describe.sequential("本物の Auth.js で出るログイン Cookie", () => {
  test("共有を設定すると専用の名前で .poker-banana.com 全体に出し、ログアウトでも同じ範囲を消す", async () => {
    const handler = await authWith({ AUTH_URL: "https://poker-banana.com", AUTH_COOKIE_DOMAIN: "poker-banana.com" })
    const { response, csrfToken, csrfCookie } = await signIn(handler)
    const session = response.headers.getSetCookie().find((value) => value.startsWith(`${SHARED_SESSION_COOKIE_NAME}=`))
    expect(session).toBeDefined()
    expect(session).toMatch(/Domain=poker-banana\.com/i)
    expect(session).toMatch(/Secure/i)
    expect(session).toMatch(/HttpOnly/i)
    expect(session).toMatch(/SameSite=Lax/i)
    expect(response.headers.getSetCookie().some((value) => value.startsWith("__Secure-authjs.session-token="))).toBe(false)

    const sessionCookie = session!.split(";")[0]
    const signOut = await handler(new Request("https://poker-banana.com/api/auth/signout", {
      method: "POST",
      headers: { cookie: `${csrfCookie}; ${sessionCookie}`, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ csrfToken }),
    }))
    const cleared = signOut.headers.getSetCookie().find((value) => value.startsWith(`${SHARED_SESSION_COOKIE_NAME}=`))
    expect(cleared).toMatch(/Domain=poker-banana\.com/i)
    expect(cleared).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/i)
  })

  test("共有しない時は従来どおり本体だけの Cookie（Domain なし）", async () => {
    const handler = await authWith({ AUTH_URL: "https://poker-banana.com" })
    const { response } = await signIn(handler)
    const session = response.headers.getSetCookie().find((value) => value.startsWith("__Secure-authjs.session-token="))
    expect(session).toBeDefined()
    expect(session).not.toMatch(/Domain=/i)
  })
})
