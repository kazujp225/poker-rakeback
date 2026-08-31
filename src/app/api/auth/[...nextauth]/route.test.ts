import { beforeEach, describe, expect, test, vi } from "vitest"

const getHandler = vi.hoisted(() => vi.fn())
const postHandler = vi.hoisted(() => vi.fn())

vi.mock("@/lib/auth", () => ({
  handlers: { GET: getHandler, POST: postHandler },
}))

import { GET, POST } from "./route"

function postRequest(request: Request) {
  return request as Parameters<typeof POST>[0]
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe("credentials callback lockout response", () => {
  test("GETはAuth.js handlerをそのまま公開する", () => {
    expect(GET).toBe(getHandler)
  })

  test("通常のbad credentials応答はstatus、body、headersを変更しない", async () => {
    const original = new Response(
      JSON.stringify({
        url: "https://example.com/login?error=CredentialsSignin&code=credentials",
      }),
      {
        status: 200,
        headers: { "content-type": "application/json" },
      },
    )
    postHandler.mockResolvedValue(original)

    const result = await POST(
      postRequest(
        new Request("https://example.com/api/auth/callback/credentials", {
          method: "POST",
        }),
      ),
    )

    expect(result).toBe(original)
    expect(result.status).toBe(200)
  })

  test("credentials専用error/codeのredirectを429へ写像しbody、Location、Set-Cookieを保つ", async () => {
    const location =
      "https://example.com/login?error=CredentialsSignin&code=login_rate_limited"
    postHandler.mockResolvedValue(
      new Response("locked-response", {
        status: 302,
        headers: {
          location,
          "set-cookie": "authjs.csrf-token=preserved; Path=/; HttpOnly",
          "x-auth-contract": "preserved",
        },
      }),
    )

    const result = await POST(
      postRequest(
        new Request("https://example.com/api/auth/callback/credentials", {
          method: "POST",
        }),
      ),
    )

    expect(result.status).toBe(429)
    expect(await result.text()).toBe("locked-response")
    expect(result.headers.get("location")).toBe(location)
    expect(result.headers.get("set-cookie")).toBe(
      "authjs.csrf-token=preserved; Path=/; HttpOnly",
    )
    expect(result.headers.get("x-auth-contract")).toBe("preserved")
  })

  test("JSONのAuth.js callback URLにcredentials専用error/codeがある場合もbodyを保って429にする", async () => {
    const body = JSON.stringify({
      url: "https://example.com/login?error=CredentialsSignin&code=login_rate_limited",
    })
    postHandler.mockResolvedValue(
      new Response(body, {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    )

    const result = await POST(
      postRequest(
        new Request("https://example.com/api/auth/callback/credentials", {
          method: "POST",
        }),
      ),
    )

    expect(result.status).toBe(429)
    expect(await result.text()).toBe(body)
  })

  test("本文中の単なる文字列や別codeは429へ写像しない", async () => {
    const original = new Response("login_rate_limited", {
      status: 401,
      headers: {
        location:
          "https://example.com/login?error=CredentialsSignin&code=credentials",
      },
    })
    postHandler.mockResolvedValue(original)

    const result = await POST(
      postRequest(
        new Request("https://example.com/api/auth/callback/credentials", {
          method: "POST",
        }),
      ),
    )

    expect(result).toBe(original)
    expect(result.status).toBe(401)
  })

  test("credentials callbackでも専用codeだけなら元statusを保つ", async () => {
    const original = new Response(null, {
      status: 302,
      headers: {
        location: "https://example.com/login?code=login_rate_limited",
      },
    })
    postHandler.mockResolvedValue(original)

    const result = await POST(
      postRequest(
        new Request("https://example.com/api/auth/callback/credentials", {
          method: "POST",
        }),
      ),
    )

    expect(result).toBe(original)
    expect(result.status).toBe(302)
  })

  test("非credentials POSTはerrorと専用codeがあっても元statusを保つ", async () => {
    const original = new Response(null, {
      status: 302,
      headers: {
        location:
          "https://example.com/login?error=CredentialsSignin&code=login_rate_limited",
      },
    })
    postHandler.mockResolvedValue(original)

    const result = await POST(
      postRequest(
        new Request("https://example.com/api/auth/callback/github", {
          method: "POST",
        }),
      ),
    )

    expect(result).toBe(original)
    expect(result.status).toBe(302)
  })

  test.each([
    "authjs.session-token",
    "__Secure-authjs.session-token",
    "authjs.session-token.0",
    "__Secure-authjs.session-token.1",
  ])("exact credentials成功の%s cookieがあれば悪意callbackUrlでも元応答を保つ", async (cookieName) => {
    const headers = new Headers({
      location:
        "https://example.com/login?error=CredentialsSignin&code=login_rate_limited",
      "x-auth-contract": "preserved",
    })
    headers.append("set-cookie", `${cookieName}=signed-session; Path=/; HttpOnly`)
    headers.append("set-cookie", "authjs.callback-url=preserved; Path=/; HttpOnly")
    const original = new Response("successful-response", {
      status: 302,
      headers,
    })
    postHandler.mockResolvedValue(original)

    const result = await POST(
      postRequest(
        new Request("https://example.com/api/auth/callback/credentials", {
          method: "POST",
        }),
      ),
    )

    expect(result).toBe(original)
    expect(result.status).toBe(302)
    expect(await result.text()).toBe("successful-response")
    expect(result.headers.get("set-cookie")).toBe(original.headers.get("set-cookie"))
    expect(result.headers.get("x-auth-contract")).toBe("preserved")
  })
})
