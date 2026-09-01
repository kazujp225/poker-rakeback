import { readFileSync } from "node:fs"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

const originalAuthSecret = process.env.AUTH_SECRET
const originalNextAuthSecret = process.env.NEXTAUTH_SECRET

async function loadAuthConfig(
  authSecret?: string,
  nextAuthSecret?: string,
) {
  vi.resetModules()
  if (authSecret === undefined) delete process.env.AUTH_SECRET
  else process.env.AUTH_SECRET = authSecret
  if (nextAuthSecret === undefined) delete process.env.NEXTAUTH_SECRET
  else process.env.NEXTAUTH_SECRET = nextAuthSecret

  return (await import("@/lib/auth.config")).authConfig
}

function restoreEnv(name: "AUTH_SECRET" | "NEXTAUTH_SECRET", value?: string) {
  if (value === undefined) delete process.env[name]
  else process.env[name] = value
}

beforeEach(() => {
  delete process.env.AUTH_SECRET
  delete process.env.NEXTAUTH_SECRET
})

afterEach(() => {
  restoreEnv("AUTH_SECRET", originalAuthSecret)
  restoreEnv("NEXTAUTH_SECRET", originalNextAuthSecret)
  vi.resetModules()
})

describe.sequential("auth signing secret configuration", () => {
  test("署名secretが両方未設定なら実モジュールの読み込みを拒否する", async () => {
    await expect(loadAuthConfig()).rejects.toThrow(
      /AUTH_SECRET.*NEXTAUTH_SECRET.*設定されていません/,
    )
  })

  test.each([
    ["空文字のAUTH_SECRET", "", undefined],
    ["空白だけのAUTH_SECRET", " \t ", undefined],
    ["空白だけのNEXTAUTH_SECRET", undefined, " \t "],
    ["空白のAUTH_SECRETと有効な互換値", " ", "valid-legacy-secret"],
  ])("%sを拒否する", async (_label, authSecret, nextAuthSecret) => {
    await expect(loadAuthConfig(authSecret, nextAuthSecret)).rejects.toThrow(
      /AUTH_SECRET.*NEXTAUTH_SECRET.*設定されていません/,
    )
  })

  test("AUTH_SECRETをそのまま使用する", async () => {
    const config = await loadAuthConfig(" auth-secret-for-test ")

    expect(config.secret).toBe(" auth-secret-for-test ")
  })

  test("NEXTAUTH_SECRETだけなら互換値をそのまま使用する", async () => {
    const config = await loadAuthConfig(undefined, "nextauth-secret-for-test")

    expect(config.secret).toBe("nextauth-secret-for-test")
  })

  test("両方あればAUTH_SECRETを優先する", async () => {
    const config = await loadAuthConfig(
      "preferred-auth-secret-for-test",
      "legacy-nextauth-secret-for-test",
    )

    expect(config.secret).toBe("preferred-auth-secret-for-test")
  })

  test("hostを無条件には信頼せず7日間の有効期限を維持する", async () => {
    const config = await loadAuthConfig("auth-secret-for-test")
    const configWithOptionalTrust = config as typeof config & {
      trustHost?: boolean
    }
    const sevenDays = 7 * 24 * 60 * 60

    expect(configWithOptionalTrust.trustHost).not.toBe(true)
    expect(config.session?.maxAge).toBe(sevenDays)
    expect(config.jwt?.maxAge).toBe(sevenDays)
    expect(config.cookies?.sessionToken?.options?.maxAge).toBe(sevenDays)
  })
})

describe("deployment configuration contract", () => {
  test("env exampleは公開値ではなく明示的な変更必須placeholderを1件だけ持つ", () => {
    const envExample = readFileSync(join(process.cwd(), ".env.example"), "utf8")
    const authSecretLines = envExample
      .split("\n")
      .filter((line) => line.startsWith("AUTH_SECRET="))

    expect(authSecretLines).toEqual([
      'AUTH_SECRET="CHANGE_ME_GENERATE_32_BYTES"',
    ])
  })

  // 正規表現で複数行ブロックを走査すると、envVars が増えたときに
  // 破滅的バックトラッキングでテストが返ってこなくなる。行単位で切り出す。
  function envVarBlock(renderYaml: string, key: string): string[] {
    const lines = renderYaml.split("\n")
    const start = lines.findIndex((line) => line.trim() === `- key: ${key}`)
    if (start === -1) return []
    const block: string[] = []
    for (let index = start + 1; index < lines.length; index += 1) {
      if (/^\s*- /.test(lines[index])) break
      block.push(lines[index].trim())
    }
    return block
  }

  test("RenderはAUTH_SECRETとAUTH_URLを値なしのdashboard変数として宣言する", () => {
    const renderYaml = readFileSync(join(process.cwd(), "render.yaml"), "utf8")

    for (const key of ["AUTH_SECRET", "AUTH_URL"]) {
      const block = envVarBlock(renderYaml, key)
      expect(block, `${key} が render.yaml に宣言されていません`).not.toEqual([])
      expect(block).toContain("sync: false")
      expect(block.some((line) => line.startsWith("value:"))).toBe(false)
    }
  })
})
