import { describe, expect, test } from "vitest"

import {
  isTrustedAuthRequest,
  resolveAuthOrigin,
} from "@/lib/auth-origin"

const production = { NODE_ENV: "production" }

describe("resolveAuthOrigin", () => {
  test("AUTH_URLを優先してcanonical root originへ正規化する", () => {
    expect(
      resolveAuthOrigin({
        ...production,
        AUTH_URL: "https://APP.example:443/",
        NEXTAUTH_URL: "https://legacy.example",
      }),
    ).toBe("https://app.example")
  })

  test("AUTH_URL未定義時だけNEXTAUTH_URLをlegacy aliasとして使う", () => {
    expect(
      resolveAuthOrigin({
        ...production,
        NEXTAUTH_URL: "https://legacy.example:8443",
      }),
    ).toBe("https://legacy.example:8443")
  })

  test.each([
    ["missing", undefined],
    ["blank", " \t "],
    ["invalid", "not-a-url"],
    ["http", "http://app.example"],
    ["userinfo", "https://user:password@app.example"],
    ["path", "https://app.example/auth"],
    ["query", "https://app.example?next=evil"],
    ["fragment", "https://app.example#evil"],
    ["tab", "https://app.exa\tmple"],
    ["carriage return", "https://app.exa\rmple"],
    ["line feed", "https://app.exa\nmple"],
  ])("productionの%s AUTH_URLを固定エラーで拒否する", (_label, authUrl) => {
    expect(() => resolveAuthOrigin({ ...production, AUTH_URL: authUrl })).toThrow(
      "Authentication origin is not configured correctly",
    )
  })

  test("blankのAUTH_URLを有効なlegacy値へfallbackしない", () => {
    expect(() =>
      resolveAuthOrigin({
        ...production,
        AUTH_URL: " ",
        NEXTAUTH_URL: "https://legacy.example",
      }),
    ).toThrow("Authentication origin is not configured correctly")
  })

  test.each(["development", "test"])(
    "%sで両URL未定義なら固定localhostへfallbackする",
    (nodeEnv) => {
      expect(resolveAuthOrigin({ NODE_ENV: nodeEnv })).toBe(
        "http://localhost:3000",
      )
    },
  )

  test.each([
    ["localhost", "http://localhost:3000/", "http://localhost:3000"],
    ["IPv4 loopback", "http://127.0.0.1:3100", "http://127.0.0.1:3100"],
    ["IPv6 loopback", "http://[::1]:3200/", "http://[::1]:3200"],
  ])("developmentは%sのHTTP root originだけを許可する", (_label, value, expected) => {
    expect(
      resolveAuthOrigin({ NODE_ENV: "development", AUTH_URL: value }),
    ).toBe(expected)
  })

  test("developmentでも外部hostのHTTPは拒否する", () => {
    expect(() =>
      resolveAuthOrigin({ NODE_ENV: "development", AUTH_URL: "http://evil.example" }),
    ).toThrow("Authentication origin is not configured correctly")
  })

  test("developmentでも設定済みの不正pathはfallbackしない", () => {
    expect(() =>
      resolveAuthOrigin({ NODE_ENV: "development", AUTH_URL: "http://evil.example/path" }),
    ).toThrow("Authentication origin is not configured correctly")
  })

  test("URL正規化でrootに潰れるencoded dot pathも拒否する", () => {
    expect(() =>
      resolveAuthOrigin({
        ...production,
        AUTH_URL: "https://app.example/%2e%2e",
      }),
    ).toThrow("Authentication origin is not configured correctly")
  })
})

describe("isTrustedAuthRequest", () => {
  const env = { ...production, AUTH_URL: "https://app.example" }

  const aliases = {
    ...env,
    AUTH_ALLOWED_ORIGINS: "https://legacy.example, https://SECOND.example:443/",
  }

  test.each(["app.example", "legacy.example", "second.example"])(
    "明示した正規・追加ホスト %s を許可し、正規URLは変えない",
    (host) => {
      expect(isTrustedAuthRequest(new Headers({
        host, "x-forwarded-host": host, "x-forwarded-proto": "https",
      }), aliases)).toBe(true)
      expect(resolveAuthOrigin(aliases)).toBe("https://app.example")
    },
  )

  test.each([
    { host: "evil.example", "x-forwarded-host": "evil.example", "x-forwarded-proto": "https" },
    { host: "sub.legacy.example", "x-forwarded-proto": "https" },
    { host: "legacy.example:444", "x-forwarded-proto": "https" },
    { host: "legacy.example", "x-forwarded-host": "app.example", "x-forwarded-proto": "https" },
    { host: "app.example", "x-forwarded-host": "legacy.example", "x-forwarded-proto": "https" },
    { host: "legacy.example", "x-forwarded-host": "legacy.example, evil.example", "x-forwarded-proto": "https" },
    { host: "legacy.example", "x-forwarded-proto": "http" },
    { host: "legacy.example" },
  ])("追加ホスト設定時も不正なHost・転送ヘッダーを拒否する: %j", (values) => {
    const headers = new Headers()
    for (const [name, value] of Object.entries(values)) {
      if (value !== undefined) headers.set(name, value)
    }
    expect(isTrustedAuthRequest(headers, aliases)).toBe(false)
  })

  test.each([
    "http://legacy.example", "https://*.example", "https://legacy.example/path",
    "https://user:password@legacy.example", "https://legacy.example?query=1",
    "https://legacy.example#hash", "https://legacy.example,",
    "https://legacy.exa\tmple", "not-a-url",
  ])("不正な追加origin設定 %s を拒否する", (value) => {
    expect(() => isTrustedAuthRequest(new Headers({
      host: "app.example", "x-forwarded-proto": "https",
    }), { ...env, AUTH_ALLOWED_ORIGINS: value })).toThrow(
      "Authentication origin is not configured correctly",
    )
  })

  test("追加設定なしでは旧ホストを許可しない", () => {
    expect(isTrustedAuthRequest(new Headers({
      host: "legacy.example", "x-forwarded-proto": "https",
    }), env)).toBe(false)
  })

  test("canonical Host/XFH/protoをcaseとdefault port正規化後に許可する", () => {
    const headers = new Headers({
      host: "APP.EXAMPLE:443",
      "x-forwarded-host": "app.example",
      "x-forwarded-proto": "HTTPS",
    })

    expect(isTrustedAuthRequest(headers, env)).toBe(true)
  })

  test.each([
    ["missing Host", { "x-forwarded-host": "app.example", "x-forwarded-proto": "https" }],
    ["wrong Host", { host: "evil.example", "x-forwarded-host": "app.example", "x-forwarded-proto": "https" }],
    ["wrong XFH", { host: "app.example", "x-forwarded-host": "evil.example", "x-forwarded-proto": "https" }],
    ["multi XFH", { host: "app.example", "x-forwarded-host": "app.example, evil.example", "x-forwarded-proto": "https" }],
    ["wrong proto", { host: "app.example", "x-forwarded-host": "app.example", "x-forwarded-proto": "http" }],
    ["missing proto", { host: "app.example", "x-forwarded-host": "app.example" }],
    ["multi proto", { host: "app.example", "x-forwarded-host": "app.example", "x-forwarded-proto": "https,http" }],
  ])("%sを拒否する", (_label, values) => {
    expect(isTrustedAuthRequest(new Headers(values), env)).toBe(false)
  })

  test("dev/test固定fallbackではrequest header検証を適用しない", () => {
    expect(
      isTrustedAuthRequest(new Headers({ host: "localhost" }), {
        NODE_ENV: "test",
      }),
    ).toBe(true)
  })

  test.each(["localhost:3000", "127.0.0.1:3000", "[::1]:3000"])(
    "開発用IPv4設定でも同じポートのloopback %sを許可する",
    (host) => {
      expect(isTrustedAuthRequest(new Headers({ host }), {
        NODE_ENV: "development", AUTH_URL: "http://127.0.0.1:3000",
      })).toBe(true)
    },
  )

  test.each([
    { host: "evil.example:3000" },
    { host: "localhost:3001" },
    { host: "localhost:3000", "x-forwarded-host": "evil.example:3000" },
    { host: "localhost:3000", "x-forwarded-proto": "https" },
  ])("開発時も外部ホスト・異なるポート・不正な転送元を拒否する: %j", (headers) => {
    const requestHeaders = new Headers()
    for (const [name, value] of Object.entries(headers)) {
      if (value !== undefined) requestHeaders.set(name, value)
    }
    expect(isTrustedAuthRequest(requestHeaders, {
      NODE_ENV: "development", AUTH_URL: "http://127.0.0.1:3000",
    })).toBe(false)
  })

  test("Hostのencoded dot pathをURL正規化でcanonical扱いしない", () => {
    expect(
      isTrustedAuthRequest(
        new Headers({ host: "app.example/%2e%2e" }),
        env,
      ),
    ).toBe(false)
  })

  test.each(["\t", "\r", "\n"])(
    "Host authority内のcontrol character %jを拒否する",
    (control) => {
      const headers = {
        get(name: string) {
          if (name === "host") return `app.exa${control}mple`
          if (name === "x-forwarded-host") return "app.example"
          if (name === "x-forwarded-proto") return "https"
          return null
        },
      } as Headers

      expect(isTrustedAuthRequest(headers, env)).toBe(false)
    },
  )
})
