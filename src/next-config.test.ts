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
