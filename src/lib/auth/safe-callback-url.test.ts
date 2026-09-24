import { describe, expect, test } from "vitest"
import { sanitizeSameOriginPath, signupReturnPath } from "./safe-callback-url"

const TRUSTED_ORIGIN = "https://poker.example"
const NORMALIZATION_ESCAPE_CALLBACKS = [
  "/..//evil.example",
  "/foo/..//evil.example",
  "/..//callback.invalid",
  "/foo/..//callback.invalid",
  "/%2e%2e//evil.example",
  "/a/..///evil.example",
  "/a/b/../..///evil.example",
  "/.%2e//evil.example",
]

describe("sanitizeSameOriginPath", () => {
  test.each([
    ["/", "/"],
    ["/player/home", "/player/home"],
    ["/admin/dashboard/", "/admin/dashboard/"],
    ["/player;mode=demo/home", "/player;mode=demo/home"],
    ["/player/./history/../home", "/player/home"],
    ["/players/テスト", "/players/%E3%83%86%E3%82%B9%E3%83%88"],
    ["/players/%E3%83%86%E3%82%B9%E3%83%88", "/players/%E3%83%86%E3%82%B9%E3%83%88"],
    ["/discount/%25off?rate=100%25", "/discount/%25off?rate=100%25"],
    ["/shop/dashboard?tab=sessions", "/shop/dashboard?tab=sessions"],
    ["/player/home#availability", "/player/home#availability"],
    ["/player/home?tab=history#latest", "/player/home?tab=history#latest"],
    ["/?next=https%3A%2F%2Fevil.example", "/?next=https%3A%2F%2Fevil.example"],
  ])("normalizes an internal destination: %s", (raw, expected) => {
    expect(sanitizeSameOriginPath(raw)).toBe(expected)
  })

  test("accepts middleware and promotion callback parameters after one query decode", () => {
    const middlewareCallback = new URLSearchParams("callbackUrl=%2Fadmin%2Fusers").get("callbackUrl")
    const promotionCallback = new URLSearchParams(
      "callbackUrl=%2Fplayer%2Fpromotions%2Fpromo-1%2Fapply%3Fstep%3Ddetails",
    ).get("callbackUrl")

    expect(sanitizeSameOriginPath(middlewareCallback)).toBe("/admin/users")
    expect(sanitizeSameOriginPath(promotionCallback)).toBe(
      "/player/promotions/promo-1/apply?step=details",
    )
  })

  test.each([
    null,
    undefined,
    "",
    "https://evil.example",
    "http://evil.example",
    "javascript:alert(1)",
    "data:text/html,evil",
    "//evil.example/path",
    "///evil.example/path",
    "////evil.example/path",
    "/\\evil.example/path",
    "\\evil.example/path",
    "//user:password@evil.example/path",
    " /player/home",
    "\u0000/player/home",
    "/\u0000/player/home",
    "/\t/evil.example",
    "/\n/evil.example",
    "/\r/evil.example",
    "/\u007f/player/home",
    "//[",
    "/%",
    "/%2",
    "/%zz",
    "/player?next=%",
    "/player?next=%2",
    "/player#note=%zz",
    "/player/%2fadmin",
    "/player/%2Fadmin",
    "/player/%5cadmin",
    "/player/%5Cadmin",
    "/player/%00admin",
    "/player/%09admin",
    "/player/%0aadmin",
    "/player/%0Dadmin",
    "/player/%1fadmin",
    "/player/%7fadmin",
  ])("rejects an unsafe or ambiguous destination: %s", (raw) => {
    expect(sanitizeSameOriginPath(raw)).toBeNull()
  })

  test.each(NORMALIZATION_ESCAPE_CALLBACKS)(
    "rejects a path that normalizes to a protocol-relative destination: %s",
    (raw) => {
      expect(sanitizeSameOriginPath(raw)).toBeNull()
    },
  )

  test("does not reject encoded URL-looking values in a query or hash", () => {
    expect(sanitizeSameOriginPath("/search?path=%2Fadmin%2Fusers#note=%5Cserver")).toBe(
      "/search?path=%2Fadmin%2Fusers#note=%5Cserver",
    )
  })

  test.each([
    "/",
    "/player/home",
    "/shop/dashboard?tab=sessions",
    "/player/home#availability",
    "/players/%E3%83%86%E3%82%B9%E3%83%88",
  ])("always returns an internal path on the trusted origin: %s", (raw) => {
    const result = sanitizeSameOriginPath(raw)

    expect(result).not.toBeNull()
    expect(result?.startsWith("/")).toBe(true)
    expect(result?.startsWith("//")).toBe(false)
    expect(new URL(result!, TRUSTED_ORIGIN).origin).toBe(TRUSTED_ORIGIN)
  })

  test.each(NORMALIZATION_ESCAPE_CALLBACKS)(
    "never emits a normalized value that a browser reinterprets off-origin: %s",
    (raw) => {
      const result = sanitizeSameOriginPath(raw)
      if (result === null) return

      expect(result.startsWith("/")).toBe(true)
      expect(result.startsWith("//")).toBe(false)
      expect(new URL(result, TRUSTED_ORIGIN).origin).toBe(TRUSTED_ORIGIN)
    },
  )
})

describe("signupReturnPath", () => {
  test("特典ページから来たときは、その特典ページへ戻す", () => {
    expect(signupReturnPath("?next=/promotions/abc123")).toBe("/promotions/abc123")
    expect(signupReturnPath("?next=%2Fpromotions%2Fabc123")).toBe("/promotions/abc123")
  })

  test("next が無い、または外部への移動になるときはホームへ", () => {
    expect(signupReturnPath("")).toBe("/player/home")
    expect(signupReturnPath("?next=//evil.example/")).toBe("/player/home")
    expect(signupReturnPath("?next=https://evil.example/")).toBe("/player/home")
    expect(signupReturnPath("?next=/\\evil.example")).toBe("/player/home")
  })
})
