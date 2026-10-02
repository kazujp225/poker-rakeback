import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { NextRequest } from "next/server"
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server"

vi.mock("next-auth", () => ({
  default: vi.fn(() => ({
    auth: (callback: (request: NextRequest & { auth?: unknown }) => Response) => async (request: NextRequest & { auth?: unknown }) => {
      const response = await callback(request)
      // Auth.js refreshes JWT cookies even for read-only middleware requests.
      response.headers.append("set-cookie", "authjs.session-token=rotated; HttpOnly; Path=/")
      return response
    },
  })),
}))
vi.mock("@/lib/auth.config", () => ({ authConfig: {} }))

import middleware, { config } from "@/middleware"

type TestRequest = NextRequest & { auth?: unknown }

function request(pathname: string, user?: { role: string }) {
  const value = new NextRequest(`http://localhost${pathname}`) as TestRequest
  value.auth = user ? { user } : null
  return value
}

function requestAt(
  url: string,
  user?: { role: string },
  headers?: HeadersInit,
) {
  const value = new NextRequest(url, { headers }) as TestRequest
  value.auth = user ? { user } : null
  return value
}

function isNext(response: Response) {
  return response.headers.get("x-middleware-next") === "1"
}

function locationPath(response: Response) {
  const location = response.headers.get("location")
  return location ? new URL(location).pathname + new URL(location).search : null
}

function locationOrigin(response: Response) {
  const location = response.headers.get("location")
  return location ? new URL(location).origin : null
}

function locationUrl(response: Response) {
  const location = response.headers.get("location")
  return location ? new URL(location) : null
}

function matcherRunsFor(pathname: string) {
  return unstable_doesMiddlewareMatch({
    config,
    url: `https://trusted.example${pathname}`,
  })
}

async function runMiddleware(value: TestRequest): Promise<Response> {
  const response = await middleware(value as never, {} as never)
  if (!(response instanceof Response)) throw new Error("middleware returned no response")
  return response
}

beforeEach(() => {
  vi.unstubAllEnvs()
  vi.stubEnv("NODE_ENV", "development")
  vi.stubEnv("AUTH_URL", undefined)
  vi.stubEnv("NEXTAUTH_URL", undefined)
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("middleware fail-closed boundaries", () => {
  test.each(["/admin/dashboard", "/api/players/list", "/api/auth/session", "/api/auth/signout"])(
    "遅い%sのmiddleware応答はログアウト済みCookieを再発行しない",
    async (pathname) => {
      const response = await runMiddleware(request(pathname, { role: "admin" }))
      expect(isNext(response)).toBe(true)
      expect(response.headers.get("set-cookie")).toBeNull()
    },
  )
  test("productionではsame-originの攻撃者HostもallowedOrigins任せにせず拒否する", async () => {
    vi.stubEnv("NODE_ENV", "production")
    vi.stubEnv("AUTH_URL", "https://app.example")
    const response = await runMiddleware(requestAt(
      "https://evil.example/player",
      undefined,
      {
        host: "evil.example",
        "x-forwarded-host": "evil.example",
        "x-forwarded-proto": "https",
        origin: "https://evil.example",
      },
    ))

    expect(response.status).toBe(421)
    expect(await response.json()).toEqual({ error: "不正なリクエストです" })
    expect(response.headers.get("location")).toBeNull()
  })

  test.each([
    ["Host", { host: "evil.example", "x-forwarded-host": "app.example", "x-forwarded-proto": "https" }],
    ["XFH", { host: "app.example", "x-forwarded-host": "evil.example", "x-forwarded-proto": "https" }],
    ["proto", { host: "app.example", "x-forwarded-host": "app.example", "x-forwarded-proto": "http" }],
  ])("productionの不一致%sをpublic routeでも421拒否する", async (_label, headers) => {
    vi.stubEnv("NODE_ENV", "production")
    vi.stubEnv("AUTH_URL", "https://app.example")

    const response = await runMiddleware(requestAt(
      "https://app.example/login",
      undefined,
      headers,
    ))

    expect(response.status).toBe(421)
    expect(isNext(response)).toBe(false)
  })

  test("productionのcanonical Host/XFH/protoは既存認証処理へ通す", async () => {
    vi.stubEnv("NODE_ENV", "production")
    vi.stubEnv("AUTH_URL", "https://app.example")

    const response = await runMiddleware(requestAt(
      "https://app.example/player",
      undefined,
      {
        host: "APP.EXAMPLE:443",
        "x-forwarded-host": "app.example",
        "x-forwarded-proto": "HTTPS",
      },
    ))

    expect(response.status).toBe(302)
    expect(locationOrigin(response)).toBe("https://app.example")
  })

  test("productionはXFP欠落時のHTTP requestを421拒否する", async () => {
    vi.stubEnv("NODE_ENV", "production")
    vi.stubEnv("AUTH_URL", "https://app.example")

    const response = await runMiddleware(requestAt(
      "http://app.example/player",
      undefined,
      { host: "app.example", "x-forwarded-host": "app.example" },
    ))

    expect(response.status).toBe(421)
    expect(response.headers.get("location")).toBeNull()
  })

  test("redirectはcanonical headersと不一致のrequest URL originを引き継がない", async () => {
    vi.stubEnv("NODE_ENV", "production")
    vi.stubEnv("AUTH_URL", "https://app.example")

    const response = await runMiddleware(requestAt(
      "https://evil.example/player",
      undefined,
      {
        host: "app.example",
        "x-forwarded-host": "app.example",
        "x-forwarded-proto": "https",
      },
    ))

    expect(response.status).toBe(302)
    expect(locationOrigin(response)).toBe("https://app.example")
  })

  test("production origin設定不正はrequest URLへredirectせず500で閉じる", async () => {
    vi.stubEnv("NODE_ENV", "production")
    vi.stubEnv("AUTH_URL", "https://app.example/path")

    const response = await runMiddleware(requestAt(
      "https://evil.example/player",
      undefined,
      { host: "evil.example" },
    ))

    expect(response.status).toBe(500)
    expect(response.headers.get("location")).toBeNull()
  })

  test.each(["/player", "/player/home", "/admin", "/admin/users"])(
    "未認証page %sを非本番でもcallbackUrl付き302へ送る",
    async (pathname) => {
      const response = await runMiddleware(request(pathname))

      expect(response.status).toBe(302)
      expect(locationPath(response)).toBe(`/login?callbackUrl=${encodeURIComponent(pathname)}`)
      expect(isNext(response)).toBe(false)
    },
  )

  test("未認証protected APIはgeneric JSON 401でDB側へ通さない", async () => {
    const response = await runMiddleware(request("/api/rooms/list"))

    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ error: "認証が必要です" })
    expect(isNext(response)).toBe(false)
  })

  test("認証済みprotected APIは通す", async () => {
    const response = await runMiddleware(request("/api/rooms/list", { role: "player" }))

    expect(isNext(response)).toBe(true)
  })

  test("wrong-role pageはcallbackUrlなしの/loginへ302する", async () => {
    const response = await runMiddleware(request("/player/home", { role: "shop_staff" }))

    expect(response.status).toBe(302)
    expect(locationPath(response)).toBe("/login")
  })

  test("店舗スタッフは会員限定特典の稼働レポートだけ管理者URLで開ける", async () => {
    const response = await runMiddleware(request("/admin/content/cmt0zlydm0002f58o8zc4oh8j/report", { role: "shop_staff" }))

    expect(isNext(response)).toBe(true)
  })

  test.each([
    "/admin",
    "/admin/content",
    "/admin/content/cmt0zlydm0002f58o8zc4oh8j",
    "/admin/content/cmt0zlydm0002f58o8zc4oh8j/report/extra",
    "/admin/dashboard",
  ])("店舗スタッフの管理者画面 %s はログインへ戻す", async (pathname) => {
    const response = await runMiddleware(request(pathname, { role: "shop_staff" }))

    expect(response.status).toBe(302)
    expect(locationPath(response)).toBe("/login")
  })

  test.each([
    "/api/auth",
    "/api/auth/callback",
    "/api/content",
    "/api/content/home",
    "/api/diagnose",
    "/reference",
    "/reference/index.html",
    "/reference/items/new-player-bonus.html",
  ])(
    "public exact-or-child %sは未認証でも通す",
    async (pathname) => {
      expect(isNext(await runMiddleware(request(pathname)))).toBe(true)
    },
  )

  test("public lookalikeはpublic扱いしない", async () => {
    const response = await runMiddleware(request("/api/content-private"))

    expect(response.status).toBe(401)
    expect(isNext(response)).toBe(false)
  })

  test("reference lookalikeはpublic扱いしない", async () => {
    const response = await runMiddleware(request("/reference-private"))

    expect(response.status).toBe(302)
    expect(locationPath(response)).toBe("/login?callbackUrl=%2Freference-private")
  })

  test("未ログインの/guideはログインへ誘導する", async () => {
    const response = await runMiddleware(request("/guide"))

    expect(response.status).toBe(302)
    expect(locationPath(response)).toBe("/login?callbackUrl=%2Fguide")
  })

  test.each(["/guide", "/guide/player"])(
    "playerロールは%sを閲覧できない",
    async (pathname) => {
      const response = await runMiddleware(request(pathname, { role: "player" }))

      expect(response.status).toBe(302)
      expect(locationPath(response)).toBe("/")
    },
  )

  test.each(["admin", "shop_staff"])("%sロールは/guideを閲覧できる", async (role) => {
    const response = await runMiddleware(request("/guide", { role }))

    expect(isNext(response)).toBe(true)
  })

  test("guide lookalikeはguide制限を適用しない", async () => {
    const response = await runMiddleware(request("/guide-extra", { role: "player" }))

    expect(isNext(response)).toBe(true)
  })

  test("role prefix lookalikeはrole制限を適用しない", async () => {
    const response = await runMiddleware(request("/player-extra", { role: "shop_staff" }))

    expect(isNext(response)).toBe(true)
  })

  test.each(["/_next-private", "/favicon-private"])(
    "static prefix lookalike %sはpublic扱いしない",
    async (pathname) => {
      const response = await runMiddleware(request(pathname))

      expect(response.status).toBe(302)
      expect(locationPath(response)).toBe(`/login?callbackUrl=${encodeURIComponent(pathname)}`)
    },
  )

  test.each(["/_next", "/_next/static/chunk.js", "/favicon", "/favicon/icon"])(
    "static exact-or-child %sは通す",
    async (pathname) => {
      expect(isNext(await runMiddleware(request(pathname)))).toBe(true)
    },
  )

  test.each(["/admin/room-point-settings"])(
    "admin special page %sは/admin/contentへexplicit 302する",
    async (pathname) => {
      const response = await runMiddleware(request(pathname, { role: "admin" }))

      expect(response.status).toBe(302)
      expect(locationPath(response)).toBe("/admin/content")
    },
  )

  test("admin special redirectは元requestのquery/hashを引き継がない", async () => {
    const response = await runMiddleware(requestAt(
      "https://trusted.example/admin/room-point-settings?next=https%3A%2F%2Fevil.example#fragment",
      { role: "admin" },
    ))

    expect(locationUrl(response)).toMatchObject({
      pathname: "/admin/content",
      search: "",
      hash: "",
    })
  })

  test("redirect originはHost/X-Forwarded-Protoで上書きされない", async () => {
    const response = await runMiddleware(requestAt(
      "https://trusted.example/player",
      undefined,
      { host: "evil.example", "x-forwarded-proto": "http" },
    ))

    expect(response.status).toBe(302)
    expect(locationOrigin(response)).toBe("http://localhost:3000")
  })

  test("不正なforwarded headerでもredirect生成がcatchからescapeしない", async () => {
    const response = await runMiddleware(requestAt(
      "https://trusted.example/player",
      undefined,
      { host: "%", "x-forwarded-proto": "%" },
    ))

    expect(response.status).toBe(302)
    expect(locationOrigin(response)).toBe("http://localhost:3000")
  })

  test("内部例外catchもraw headerを再評価せずtrusted originへ閉じる", async () => {
    const value = requestAt(
      "https://trusted.example/player",
      { role: "player" },
      { host: "evil.example", "x-forwarded-proto": "http" },
    )
    Object.defineProperty(value, "auth", {
      get() {
        throw new Error("session backend unavailable")
      },
    })

    const response = await runMiddleware(value)

    expect(response.status).toBe(302)
    expect(locationOrigin(response)).toBe("http://localhost:3000")
    expect(locationPath(response)).toBe("/login")
  })

  test("page catch redirectは元requestのquery/hashを引き継がない", async () => {
    const value = requestAt(
      "https://trusted.example/player?next=https%3A%2F%2Fevil.example#fragment",
      { role: "player" },
    )
    Object.defineProperty(value, "auth", {
      get() {
        throw new Error("session backend unavailable")
      },
    })

    const response = await runMiddleware(value)

    expect(locationUrl(response)).toMatchObject({
      pathname: "/login",
      search: "",
      hash: "",
    })
  })

  test("未認証redirectは元query/hashを捨てcallbackUrlだけを設定する", async () => {
    const response = await runMiddleware(requestAt(
      "https://trusted.example/player?next=https%3A%2F%2Fevil.example#fragment",
    ))

    expect(locationUrl(response)).toMatchObject({
      pathname: "/login",
      search: "?callbackUrl=%2Fplayer",
      hash: "",
    })
  })

  test.each([
    ["/api/private", 500, null],
    ["/player", 302, "/login"],
  ] as const)("内部例外時も%sをnextへfail-openしない", async (pathname, status, redirectPath) => {
    const value = request(pathname, { role: "player" })
    Object.defineProperty(value, "auth", {
      get() {
        throw new Error("session backend unavailable")
      },
    })

    const response = await runMiddleware(value)

    expect(response.status).toBe(status)
    expect(isNext(response)).toBe(false)
    if (redirectPath) expect(locationPath(response)).toBe(redirectPath)
    else expect(await response.json()).toEqual({ error: "認証処理に失敗しました" })
  })
})

describe("middleware matcher boundary", () => {
  test.each([
    "/api/content/upload",
    "/api/content/upload?source=editor",
    "/api/kyc/upload",
    "/api/promo/submit",
  ])("upload exact path %sはbody cloneを避けるためmiddleware対象外", (pathname) => {
    expect(matcherRunsFor(pathname)).toBe(false)
  })

  test.each([
    "/api/content/upload/child",
    "/api/content/upload-private",
    "/api/kyc/upload/child",
    "/api/kyc/uploaded",
    "/api/promo/submit/child",
    "/api/promo/submit-now",
  ])("upload child/lookalike %sはmiddleware対象", (pathname) => {
    expect(matcherRunsFor(pathname)).toBe(true)
  })

  test.each([
    "/_next/static/chunks/app.js",
    "/_next/image",
    "/_next/image/optimized",
    "/favicon.ico",
    "/images/poker_hero_bg.png",
    "/promo/casino-solaire.png",
    "/antscr/logo-sm.svg",
    "/monkey/monkey-01.png",
    "/download.jpg",
    "/icon.png",
    "/icon.png?v=metadata-hash",
    "/reference",
    "/reference/index.html",
    "/reference/items/new-player-bonus.html",
    "/reference/css/site.css",
  ])("legitimate static asset %sはmiddleware対象外", (pathname) => {
    expect(matcherRunsFor(pathname)).toBe(false)
  })

  test.each([
    "/api/report.png",
    "/admin/report.svg",
    "/_next/static-x",
    "/_next/image-private",
    "/favicon.ico-private",
    "/icon.png-private",
    "/api/icon.png",
    "/reference-private",
    "/api/reference.html",
  ])("protected/lookalike %sはmiddleware対象", (pathname) => {
    expect(matcherRunsFor(pathname)).toBe(true)
  })
})
