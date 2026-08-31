import { Auth } from "@auth/core"
import Credentials from "@auth/core/providers/credentials"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { LoginRateLimitError } from "@/lib/auth/password-attempt"

const callbackMode = vi.hoisted(() => ({
  value: "locked" as "locked" | "invalid" | "valid",
}))

vi.mock("@/lib/auth", () => {
  const config = {
    basePath: "/api/auth",
    secret: "test-only-auth-secret-with-at-least-32-bytes",
    trustHost: true,
    providers: [
      Credentials({
        credentials: {
          email: { type: "email" },
          password: { type: "password" },
        },
        authorize() {
          if (callbackMode.value === "locked") throw new LoginRateLimitError()
          if (callbackMode.value === "valid") {
            return {
              id: "valid-user",
              email: "person@example.com",
              name: "Valid User",
              role: "player" as const,
            }
          }
          return null
        },
      }),
    ],
    logger: {
      error: vi.fn(),
      warn: vi.fn(),
      debug: vi.fn(),
    },
  }

  return {
    handlers: {
      GET: (request: Request) => Auth(request, config),
      POST: (request: Request) => Auth(request, config),
    },
  }
})

import { GET, POST } from "./route"

function getRequest(request: Request) {
  return request as Parameters<typeof GET>[0]
}

function postRequest(request: Request) {
  return request as Parameters<typeof POST>[0]
}

async function callbackRequest(callbackUrl?: string) {
  const csrfResponse = await GET(
    getRequest(new Request("https://example.com/api/auth/csrf")),
  )
  const { csrfToken } = (await csrfResponse.json()) as { csrfToken: string }
  const cookie = csrfResponse.headers.get("set-cookie")
  if (!cookie) throw new Error("Auth.js CSRF cookie was not issued")

  return POST(
    postRequest(
      new Request("https://example.com/api/auth/callback/credentials", {
        method: "POST",
        headers: {
          cookie,
          "content-type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          csrfToken,
          email: "person@example.com",
          password: "wrong-password",
          ...(callbackUrl ? { callbackUrl } : {}),
        }),
      }),
    ),
  )
}

beforeEach(() => {
  callbackMode.value = "locked"
})

describe("real Auth.js credentials callback", () => {
  test("valid CSRFのlockout codeだけ429へ写像する", async () => {
    const response = await callbackRequest()

    expect(response.status).toBe(429)
    expect(response.headers.get("location")).toContain(
      "error=CredentialsSignin&code=login_rate_limited",
    )
  })

  test("valid CSRFの通常invalid credentialsは従来の302 contractを保つ", async () => {
    callbackMode.value = "invalid"

    const response = await callbackRequest()

    expect(response.status).toBe(302)
    expect(response.headers.get("location")).toContain(
      "error=CredentialsSignin&code=credentials",
    )
  })

  test("valid authorize成功の悪意callbackUrlはsession cookieと元302を保ち429にしない", async () => {
    callbackMode.value = "valid"
    const callbackUrl =
      "https://example.com/login?error=CredentialsSignin&code=login_rate_limited"

    const response = await callbackRequest(callbackUrl)

    expect(response.status).toBe(302)
    expect(response.headers.get("location")).toBe(callbackUrl)
    expect(response.headers.get("set-cookie")).toMatch(
      /(?:__Secure-)?authjs\.session-token(?:\.\d+)?=/,
    )
    expect(await response.text()).toBe("")
  })
})
