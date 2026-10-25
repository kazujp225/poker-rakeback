import { NextRequest } from "next/server"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

const authMock = vi.hoisted(() => vi.fn())
vi.mock("@/lib/auth", () => ({ auth: authMock }))

import { GET as getMe, OPTIONS as optionsMe } from "./route"
import { GET as getReturn } from "../return/route"

const COMMUNITY = "https://community.poker-banana.com"

function request(url: string, headers: Record<string, string> = {}) {
  return new NextRequest(url, { headers })
}

beforeEach(() => {
  vi.stubEnv("AUTH_URL", "https://poker-banana.com")
  vi.stubEnv("AUTH_COOKIE_DOMAIN", "poker-banana.com")
  vi.stubEnv("SHARED_SESSION_ORIGINS", COMMUNITY)
  authMock.mockReset()
})
afterEach(() => vi.unstubAllEnvs())

describe("/api/auth/me", () => {
  test("許可した別アプリには Cookie 付きで会員ID・権限・表示名だけを返す", async () => {
    authMock.mockResolvedValue({ user: { id: "p1", role: "player", name: "waka", email: "secret@example.com" } })
    const response = await getMe(request("https://poker-banana.com/api/auth/me", { origin: COMMUNITY }))
    expect(response.status).toBe(200)
    expect(response.headers.get("access-control-allow-origin")).toBe(COMMUNITY)
    expect(response.headers.get("access-control-allow-credentials")).toBe("true")
    expect(response.headers.get("cache-control")).toBe("no-store, private")
    expect(await response.json()).toEqual({ authenticated: true, user: { id: "p1", role: "player", name: "waka" } })
  })

  test("未ログインなら authenticated: false", async () => {
    authMock.mockResolvedValue(null)
    const response = await getMe(request("https://poker-banana.com/api/auth/me", { origin: COMMUNITY }))
    expect(await response.json()).toEqual({ authenticated: false })
  })

  test("Origin なし（別アプリのサーバーから Cookie を付けて呼ぶ）でも答える", async () => {
    authMock.mockResolvedValue({ user: { id: "a1", role: "admin", name: "管理者" } })
    const response = await getMe(request("https://poker-banana.com/api/auth/me"))
    expect(response.headers.get("access-control-allow-origin")).toBeNull()
    expect(await response.json()).toMatchObject({ authenticated: true, user: { id: "a1", role: "admin" } })
  })

  test.each(["https://evil.com", "https://evil.poker-banana.com", "https://community.poker-banana.com.evil.com"])("許可していない %s には答えない", async (origin) => {
    authMock.mockResolvedValue({ user: { id: "p1", role: "player", name: "waka" } })
    const response = await getMe(request("https://poker-banana.com/api/auth/me", { origin }))
    expect(response.status).toBe(403)
    expect(response.headers.get("access-control-allow-origin")).toBeNull()
    expect(authMock).not.toHaveBeenCalled()
  })

  test("事前確認（OPTIONS）は許可した origin だけ通す", async () => {
    expect((await optionsMe(request("https://poker-banana.com/api/auth/me", { origin: COMMUNITY }))).status).toBe(204)
    expect((await optionsMe(request("https://poker-banana.com/api/auth/me", { origin: "https://evil.com" }))).status).toBe(403)
  })

  test("共有を設定していなければ別アプリからは問い合わせできない", async () => {
    vi.stubEnv("AUTH_COOKIE_DOMAIN", "")
    vi.stubEnv("SHARED_SESSION_ORIGINS", "")
    const response = await getMe(request("https://poker-banana.com/api/auth/me", { origin: COMMUNITY }))
    expect(response.status).toBe(403)
  })
})

describe("/api/auth/return", () => {
  test("ログイン済みなら別アプリへ戻す", async () => {
    authMock.mockResolvedValue({ user: { id: "p1", role: "player" } })
    const response = await getReturn(request(`https://poker-banana.com/api/auth/return?to=${encodeURIComponent(`${COMMUNITY}/threads/1`)}`))
    expect(response.status).toBe(303)
    expect(response.headers.get("location")).toBe(`${COMMUNITY}/threads/1`)
  })

  test("未ログインなら本体のログイン画面へ送り、ログイン後にここへ戻す", async () => {
    authMock.mockResolvedValue(null)
    const to = `${COMMUNITY}/threads/1`
    const response = await getReturn(request(`https://poker-banana.com/api/auth/return?to=${encodeURIComponent(to)}`))
    const location = new URL(response.headers.get("location")!)
    expect(location.origin).toBe("https://poker-banana.com")
    expect(location.pathname).toBe("/login")
    expect(location.searchParams.get("callbackUrl")).toBe(`/api/auth/return?to=${encodeURIComponent(to)}`)
  })

  test.each(["https://evil.com/", "https://community.poker-banana.com.evil.com/", "/admin", ""])("許可していない戻り先 %s は本体のトップへ", async (to) => {
    authMock.mockResolvedValue({ user: { id: "p1", role: "player" } })
    const response = await getReturn(request(`https://poker-banana.com/api/auth/return?to=${encodeURIComponent(to)}`))
    expect(response.headers.get("location")).toBe("https://poker-banana.com/")
  })
})
