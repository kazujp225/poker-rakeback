import { afterEach, describe, expect, test, vi } from "vitest"

type HeaderEntry = { key: string; value: string }
type HeaderRule = { source: string; headers: HeaderEntry[] }

async function loadHeaderConfig(nodeEnv: "development" | "production") {
  vi.resetModules()
  vi.stubEnv("NODE_ENV", nodeEnv)
  vi.stubEnv(
    "AUTH_URL",
    nodeEnv === "production" ? "https://app.example" : "http://localhost:3000",
  )
  vi.stubEnv("NEXTAUTH_URL", undefined)

  const config = (await import("../../next.config")).default as {
    headers?: () => Promise<HeaderRule[]>
  }
  if (!config.headers) throw new Error("next.config headers() is not configured")

  const rules = await config.headers()
  // /api/* の Cache-Control 規則は別エントリ（next-config.test.ts で検証）。
  const rule = rules.find((entry) => entry.source === "/:path*")
  expect(rule).toBeDefined()

  const entries = rule!.headers
  return {
    entries,
    headers: new Map(entries.map(({ key, value }) => [key, value])),
  }
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe.sequential("Next.js security headers", () => {
  test("全レスポンスへブラウザ防御ヘッダーを設定する", async () => {
    const { headers } = await loadHeaderConfig("production")

    expect(headers.get("X-Content-Type-Options")).toBe("nosniff")
    expect(headers.get("X-Frame-Options")).toBe("DENY")
    expect(headers.get("Referrer-Policy")).toBe(
      "strict-origin-when-cross-origin",
    )
    expect(headers.get("Permissions-Policy")).toBe(
      "camera=(self), geolocation=(), microphone=()",
    )
  })

  test("HSTSはHTTPSで配信するproductionだけに設定する", async () => {
    const { headers: productionHeaders } = await loadHeaderConfig("production")
    const { headers: developmentHeaders } = await loadHeaderConfig("development")

    expect(productionHeaders.get("Strict-Transport-Security")).toBe(
      "max-age=63072000; includeSubDomains; preload",
    )
    expect(developmentHeaders.has("Strict-Transport-Security")).toBe(false)
  })

  test("CSPは互換性観測中のReport-Onlyとして必要な実利用先を許可する", async () => {
    const { headers } = await loadHeaderConfig("production")
    const csp = headers.get("Content-Security-Policy-Report-Only")

    expect(headers.has("Content-Security-Policy")).toBe(false)
    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain("base-uri 'self'")
    expect(csp).toContain("object-src 'none'")
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).toContain("form-action 'self'")
    expect(csp).toContain("script-src 'self' 'unsafe-inline'")
    expect(csp).toContain(
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    )
    expect(csp).toContain("font-src 'self' data: https://fonts.gstatic.com")
    expect(csp).toContain("img-src 'self' data: blob: https:")
    expect(csp).toContain(
      "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
    )
    expect(csp).toContain("worker-src 'self' blob:")
  })

  test("CSP Report-Onlyはproductionだけに設定して開発時のHMRノイズを避ける", async () => {
    const { headers: productionHeaders } = await loadHeaderConfig("production")
    const { headers: developmentHeaders } = await loadHeaderConfig("development")

    expect(productionHeaders.has("Content-Security-Policy-Report-Only")).toBe(true)
    expect(developmentHeaders.has("Content-Security-Policy-Report-Only")).toBe(
      false,
    )
  })

  test("ヘッダー名とCSP directive名を重複させない", async () => {
    const { entries, headers } = await loadHeaderConfig("production")
    const headerNames = entries.map(({ key }) => key.toLowerCase())
    const csp = headers.get("Content-Security-Policy-Report-Only")
    const directiveNames = csp
      ?.split(";")
      .map((directive) => directive.trim().split(/\s+/, 1)[0])

    expect(new Set(headerNames).size).toBe(headerNames.length)
    expect(directiveNames).toBeDefined()
    expect(new Set(directiveNames).size).toBe(directiveNames?.length)
  })
})
