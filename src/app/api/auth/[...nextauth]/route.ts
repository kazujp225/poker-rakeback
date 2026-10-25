import { handlers } from "@/lib/auth"

const RATE_LIMIT_CODE = "login_rate_limited"
// 共有時の Cookie 名（__Secure-authjs.shared-session-token、shared-session.ts）も含める。
const SESSION_COOKIE_PATTERN =
  /(?:^|,\s*)(?:__Secure-)?authjs\.(?:shared-)?session-token(?:\.\d+)?=/

function isCredentialsCallback(value: string) {
  try {
    return new URL(value).pathname === "/api/auth/callback/credentials"
  } catch {
    return false
  }
}

function hasRateLimitError(value: string, baseUrl: string) {
  try {
    const params = new URL(value, baseUrl).searchParams
    return (
      params.get("error") === "CredentialsSignin" &&
      params.get("code") === RATE_LIMIT_CODE
    )
  } catch {
    return false
  }
}

async function isRateLimitResponse(response: Response, baseUrl: string) {
  const headers = response.headers as Headers & {
    getSetCookie?: () => string[]
  }
  const setCookies = headers.getSetCookie?.() ?? [headers.get("set-cookie") ?? ""]
  if (setCookies.some((cookie) => SESSION_COOKIE_PATTERN.test(cookie))) {
    return false
  }

  const location = response.headers.get("location")
  if (location && hasRateLimitError(location, baseUrl)) return true

  if (!response.headers.get("content-type")?.includes("application/json")) {
    return false
  }

  try {
    const body = (await response.clone().json()) as { url?: unknown }
    return typeof body.url === "string" && hasRateLimitError(body.url, baseUrl)
  } catch {
    return false
  }
}

export const GET = handlers.GET
export const POST: typeof handlers.POST = async (request) => {
  const response = await handlers.POST(request)
  if (
    !isCredentialsCallback(request.url) ||
    !(await isRateLimitResponse(response, request.url))
  ) {
    return response
  }

  return new Response(response.body, {
    status: 429,
    headers: response.headers,
  })
}
