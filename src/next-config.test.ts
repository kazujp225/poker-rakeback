import { afterEach, expect, test, vi } from "vitest"

async function loadNextConfig(values: {
  nodeEnv: string
  authUrl?: string
  nextAuthUrl?: string
}) {
  vi.resetModules()
  vi.stubEnv("NODE_ENV", values.nodeEnv)
  vi.stubEnv("AUTH_URL", values.authUrl)
  vi.stubEnv("NEXTAUTH_URL", values.nextAuthUrl)
  return (await import("../next.config")).default
}

function allowedOrigins(config: Awaited<ReturnType<typeof loadNextConfig>>) {
  return config.experimental?.serverActions?.allowedOrigins
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

test("Server Actionsへcanonical config由来のschemeなしexact hostだけを追加する", async () => {
  const config = await loadNextConfig({
    nodeEnv: "production",
    authUrl: "https://APP.example:8443/",
    nextAuthUrl: "https://legacy.example",
  })

  expect(allowedOrigins(config)).toEqual(["app.example:8443"])
  expect(allowedOrigins(config)?.[0]).not.toContain("://")
  expect(allowedOrigins(config)?.[0]).not.toContain("*")
})

test("developmentのlocalhost HTTP originをServer Actionsへ追加する", async () => {
  const config = await loadNextConfig({
    nodeEnv: "development",
    authUrl: "http://localhost:3000",
  })

  expect(allowedOrigins(config)).toEqual(["localhost:3000"])
})

test("productionの不正originはNext config評価をfail closedする", async () => {
  await expect(
    loadNextConfig({
      nodeEnv: "production",
      authUrl: "https://app.example/path",
    }),
  ).rejects.toThrow("Authentication origin is not configured correctly")
})

test("/api/* に private, no-store を付け、意図的にキャッシュする公開ルートは除く", async () => {
  const config = await loadNextConfig({ nodeEnv: "production", authUrl: "https://app.example" })
  const rules = await config.headers!()
  const api = rules.find((rule) => rule.source.startsWith("/api/"))
  expect(api?.headers).toEqual([{ key: "Cache-Control", value: "private, no-store" }])

  const matches = (path: string) => new RegExp(`^${api!.source.replace(":path", "")}$`).test(path)
  expect(matches("/api/players/list")).toBe(true)
  expect(matches("/api/content/abc")).toBe(true)
  expect(matches("/api/content/sections")).toBe(false)
  expect(matches("/api/content/image")).toBe(false)
  expect(matches("/api/content/published")).toBe(false)
})
