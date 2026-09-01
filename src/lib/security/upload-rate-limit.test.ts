import { createHmac } from "node:crypto"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

const transactionMock = vi.hoisted(() => vi.fn())
const executeRawMock = vi.hoisted(() => vi.fn())
const queryRawMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/db", () => ({
  db: {
    $transaction: transactionMock,
    $executeRaw: executeRawMock,
  },
}))

import {
  enforceUploadRateLimit,
  INVALID_UPLOAD_IP_MESSAGE,
  resolveTrustedUploadIp,
  UPLOAD_RATE_LIMIT,
  UPLOAD_RATE_LIMIT_MESSAGE,
  UPLOAD_RATE_LIMIT_UNAVAILABLE_MESSAGE,
  UPLOAD_RATE_WINDOW_MS,
} from "@/lib/security/upload-rate-limit"

type RawCall = [TemplateStringsArray, ...unknown[]]

function request(headers: HeadersInit = {}): Request {
  return new Request("https://example.test/api/upload", { headers })
}

function keyHash(scope: "actor" | "ip", value: string, secret = "test-pepper") {
  return createHmac("sha256", secret)
    .update(`upload-rate-limit:v1:${scope}:${value}`)
    .digest("hex")
}

function sqlText(call: RawCall): string {
  return call[0].join("?")
}

const DATABASE_NOW = new Date("2026-08-28T00:00:00.000Z")
const DATABASE_EXPIRES_AT = new Date(
  DATABASE_NOW.getTime() + UPLOAD_RATE_WINDOW_MS,
)

beforeEach(() => {
  transactionMock.mockReset()
  executeRawMock.mockReset()
  queryRawMock.mockReset()
  vi.stubEnv("NODE_ENV", "test")
  vi.stubEnv("AUTH_SECRET", "test-pepper")
  vi.stubEnv("NEXTAUTH_SECRET", "")
  executeRawMock.mockResolvedValue(0)
  queryRawMock.mockResolvedValue([
    {
      attemptCount: 1,
      expiresAt: DATABASE_EXPIRES_AT,
      databaseNow: DATABASE_NOW,
    },
  ])
  transactionMock.mockImplementation(async (callback) =>
    callback({ $queryRaw: queryRawMock }),
  )
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe("trusted upload client IP", () => {
  test("productionはvalid CF-Connecting-IPだけを採用しXFFを無視する", () => {
    vi.stubEnv("NODE_ENV", "production")
    const value = resolveTrustedUploadIp(
      request({
        "cf-connecting-ip": "203.0.113.10",
        "x-forwarded-for": "198.51.100.20",
      }),
    )

    expect(value).toBe("203.0.113.10")
  })

  test.each([
    {},
    { "cf-connecting-ip": "" },
    { "cf-connecting-ip": "not-an-ip" },
    { "cf-connecting-ip": "203.0.113.1, 203.0.113.2" },
  ])(
    "productionの欠落・invalid・複数CF headerはXFF末尾へフォールバックする（Cloudflare非経由の本番でアップロード不能にしない）",
    (headers) => {
      vi.stubEnv("NODE_ENV", "production")

      expect(
        resolveTrustedUploadIp(
          request({ ...(headers as Record<string, string>), "x-forwarded-for": "203.0.113.10" }),
        ),
      ).toBe("203.0.113.10")
    },
  )

  test("productionはvalid XFFだけでもアップロードを継続できる", () => {
    vi.stubEnv("NODE_ENV", "production")

    expect(
      resolveTrustedUploadIp(request({ "x-forwarded-for": "203.0.113.10" })),
    ).toBe("203.0.113.10")
  })

  test("productionのXFFはクライアント偽装分を捨て末尾のIPを採用する", () => {
    vi.stubEnv("NODE_ENV", "production")

    expect(
      resolveTrustedUploadIp(request({ "x-forwarded-for": "1.1.1.1, 203.0.113.9" })),
    ).toBe("203.0.113.9")
  })

  test("productionでプロキシ由来ヘッダが皆無なら400へ閉じる", () => {
    vi.stubEnv("NODE_ENV", "production")

    expect(() => resolveTrustedUploadIp(request({}))).toThrow(
      expect.objectContaining({ status: 400, message: INVALID_UPLOAD_IP_MESSAGE }),
    )
  })

  test.each([
    [{ "cf-connecting-ip": "2001:db8::1", "x-forwarded-for": "203.0.113.5" }, "2001:db8::1"],
    [{ "cf-connecting-ip": "bad", "x-forwarded-for": "203.0.113.5, 198.51.100.2" }, "198.51.100.2"],
    [{ "x-forwarded-for": "bad, 203.0.113.5" }, "203.0.113.5"],
    [{ "x-real-ip": "198.51.100.7" }, "198.51.100.7"],
    [{}, "127.0.0.1"],
  ] as const)("dev/testはCF→XFF末尾→x-real-ip→loopbackへfallbackする", (headers, expected) => {
    expect(resolveTrustedUploadIp(request(headers))).toBe(expected)
  })
})

describe("persistent upload rate limit", () => {
  test("actor role+idとtrusted IPをHMACしraw値をSQLへ渡さない", async () => {
    const req = request({ "cf-connecting-ip": "203.0.113.10" })

    await enforceUploadRateLimit(
      { role: "player", id: "player-raw-secret" },
      req,
    )

    expect(transactionMock).toHaveBeenCalledTimes(1)
    expect(queryRawMock).toHaveBeenCalledTimes(2)
    const calls = queryRawMock.mock.calls as RawCall[]
    const hashes = calls.map((call) => call[1] as string)
    expect(hashes).toEqual([...hashes].sort())
    expect(hashes).toEqual(
      [
        keyHash("actor", "player:player-raw-secret"),
        keyHash("ip", "203.0.113.10"),
      ].sort(),
    )
    expect(JSON.stringify(calls)).not.toContain("player-raw-secret")
    expect(JSON.stringify(calls)).not.toContain("203.0.113.10")
    expect(calls.map((call) => call[2]).sort()).toEqual(["actor", "ip"])
  })

  test("AUTH_SECRETを優先し空ならlegacy NEXTAUTH_SECRETを使う", async () => {
    vi.stubEnv("AUTH_SECRET", "")
    vi.stubEnv("NEXTAUTH_SECRET", "legacy-pepper")

    await enforceUploadRateLimit(
      { role: "admin", id: "admin-1" },
      request({ "cf-connecting-ip": "203.0.113.11" }),
    )

    const hashes = (queryRawMock.mock.calls as RawCall[]).map(
      (call) => call[1] as string,
    )
    expect(hashes).toContain(keyHash("actor", "admin:admin-1", "legacy-pepper"))
  })

  test("pepper欠落/blankはDBより前に固定500へ閉じ秘密値を出さない", async () => {
    vi.stubEnv("AUTH_SECRET", "   ")
    vi.stubEnv("NEXTAUTH_SECRET", "")

    await expect(
      enforceUploadRateLimit(
        { role: "player", id: "player-1" },
        request({ "cf-connecting-ip": "203.0.113.12" }),
      ),
    ).rejects.toMatchObject({
      status: 500,
      message: UPLOAD_RATE_LIMIT_UNAVAILABLE_MESSAGE,
    })
    expect(transactionMock).not.toHaveBeenCalled()
  })

  test("2 hashed keysを1transaction内で辞書順にatomic upsertする", async () => {
    await enforceUploadRateLimit(
      { role: "player", id: "player-1" },
      request({ "cf-connecting-ip": "203.0.113.13" }),
    )

    const calls = queryRawMock.mock.calls as RawCall[]
    expect(transactionMock).toHaveBeenCalledTimes(1)
    expect(calls).toHaveLength(2)
    for (const call of calls) {
      expect(sqlText(call)).toContain('INSERT INTO "upload_rate_limits"')
      expect(sqlText(call)).toContain('ON CONFLICT ("keyHash") DO UPDATE')
      expect(sqlText(call)).toContain('AS "databaseNow"')
      expect(sqlText(call)).toContain("CURRENT_TIMESTAMP")
      expect(sqlText(call)).toMatch(/"expiresAt"\s*<=/)
      expect(call.slice(1).some((value) => value instanceof Date)).toBe(false)
    }
  })

  test("actor/IP両方が11件目でも2結果を評価しDB clock基準の最大Retry-Afterでrollbackする", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2040-01-01T00:00:00.000Z"))
    let committed = false
    queryRawMock
      .mockResolvedValueOnce([
        {
          attemptCount: UPLOAD_RATE_LIMIT + 1,
          expiresAt: new Date(DATABASE_NOW.getTime() + 125_000),
          databaseNow: DATABASE_NOW,
        },
      ])
      .mockResolvedValueOnce([
        {
          attemptCount: UPLOAD_RATE_LIMIT + 1,
          expiresAt: new Date(DATABASE_NOW.getTime() + 300_000),
          databaseNow: DATABASE_NOW,
        },
      ])
    transactionMock.mockImplementation(async (callback) => {
      const result = await callback({ $queryRaw: queryRawMock })
      committed = true
      return result
    })

    await expect(
      enforceUploadRateLimit(
        { role: "player", id: "player-1" },
        request({ "cf-connecting-ip": "203.0.113.14" }),
      ),
    ).rejects.toMatchObject({
      status: 429,
      message: UPLOAD_RATE_LIMIT_MESSAGE,
      retryAfterSeconds: 300,
    })
    expect(queryRawMock).toHaveBeenCalledTimes(2)
    expect(transactionMock).toHaveBeenCalledTimes(1)
    expect(committed).toBe(false)
    expect(executeRawMock).not.toHaveBeenCalled()
  })

  test("P2034だけを最大2回retryして3回目の成功後にcleanupする", async () => {
    transactionMock
      .mockRejectedValueOnce({ code: "P2034" })
      .mockRejectedValueOnce({ code: "P2034" })

    await enforceUploadRateLimit(
      { role: "player", id: "player-retry" },
      request({ "cf-connecting-ip": "203.0.113.15" }),
    )

    expect(transactionMock).toHaveBeenCalledTimes(3)
    expect(executeRawMock).toHaveBeenCalledTimes(1)
  })

  test("P2034を3回受けたら固定500へ閉じcleanupしない", async () => {
    transactionMock.mockRejectedValue({ code: "P2034" })

    await expect(
      enforceUploadRateLimit(
        { role: "player", id: "player-retry-exhausted" },
        request({ "cf-connecting-ip": "203.0.113.16" }),
      ),
    ).rejects.toMatchObject({
      status: 500,
      message: UPLOAD_RATE_LIMIT_UNAVAILABLE_MESSAGE,
    })
    expect(transactionMock).toHaveBeenCalledTimes(3)
    expect(executeRawMock).not.toHaveBeenCalled()
  })

  test("P2034以外のDB errorはretryせず固定500へ閉じる", async () => {
    transactionMock.mockRejectedValueOnce({ code: "P2002" })

    await expect(
      enforceUploadRateLimit(
        { role: "player", id: "player-no-retry" },
        request({ "cf-connecting-ip": "203.0.113.17" }),
      ),
    ).rejects.toMatchObject({ status: 500 })
    expect(transactionMock).toHaveBeenCalledTimes(1)
    expect(executeRawMock).not.toHaveBeenCalled()
  })

  test("429はtransaction retryせずcleanupも行わない", async () => {
    queryRawMock
      .mockResolvedValueOnce([
        {
          attemptCount: UPLOAD_RATE_LIMIT + 1,
          expiresAt: DATABASE_EXPIRES_AT,
          databaseNow: DATABASE_NOW,
        },
      ])
      .mockResolvedValueOnce([
        {
          attemptCount: 1,
          expiresAt: DATABASE_EXPIRES_AT,
          databaseNow: DATABASE_NOW,
        },
      ])

    await expect(
      enforceUploadRateLimit(
        { role: "player", id: "player-limited" },
        request({ "cf-connecting-ip": "203.0.113.18" }),
      ),
    ).rejects.toMatchObject({ status: 429 })
    expect(transactionMock).toHaveBeenCalledTimes(1)
    expect(queryRawMock).toHaveBeenCalledTimes(2)
    expect(executeRawMock).not.toHaveBeenCalled()
  })

  test("同actor/別IPと別actor/同IPを別々のkeyで制限する", async () => {
    const firstIp = request({ "cf-connecting-ip": "203.0.113.20" })
    const secondIp = request({ "cf-connecting-ip": "203.0.113.21" })

    await enforceUploadRateLimit({ role: "player", id: "player-1" }, firstIp)
    const first = (queryRawMock.mock.calls as RawCall[]).map((call) => call[1])
    queryRawMock.mockClear()
    await enforceUploadRateLimit({ role: "player", id: "player-1" }, secondIp)
    const sameActor = (queryRawMock.mock.calls as RawCall[]).map((call) => call[1])
    queryRawMock.mockClear()
    await enforceUploadRateLimit({ role: "player", id: "player-2" }, secondIp)
    const sameIp = (queryRawMock.mock.calls as RawCall[]).map((call) => call[1])

    expect(first).toContain(keyHash("actor", "player:player-1"))
    expect(sameActor).toContain(keyHash("actor", "player:player-1"))
    expect(first).not.toContain(keyHash("ip", "203.0.113.21"))
    expect(sameActor).toContain(keyHash("ip", "203.0.113.21"))
    expect(sameIp).toContain(keyHash("ip", "203.0.113.21"))
    expect(sameIp).toContain(keyHash("actor", "player:player-2"))
  })

  test("unknown DB errorを固定500へ閉じraw actor/IPを漏らさない", async () => {
    transactionMock.mockRejectedValueOnce(
      new Error("db detail player-raw 203.0.113.30"),
    )

    const promise = enforceUploadRateLimit(
      { role: "player", id: "player-raw" },
      request({ "cf-connecting-ip": "203.0.113.30" }),
    )

    await expect(promise).rejects.toMatchObject({
      status: 500,
      message: UPLOAD_RATE_LIMIT_UNAVAILABLE_MESSAGE,
    })
  })

  test("cleanupはDB clockとFOR UPDATE SKIP LOCKEDで期限切れ行だけをbounded削除する", async () => {
    await enforceUploadRateLimit(
      { role: "player", id: "player-1" },
      request({ "cf-connecting-ip": "203.0.113.31" }),
    )

    expect(executeRawMock).toHaveBeenCalledTimes(1)
    const cleanup = executeRawMock.mock.calls[0] as RawCall
    expect(sqlText(cleanup).match(/"expiresAt" <=/g)).toHaveLength(2)
    expect(sqlText(cleanup)).toContain("WITH")
    expect(sqlText(cleanup)).toContain("FOR UPDATE SKIP LOCKED")
    expect(sqlText(cleanup)).toContain("CURRENT_TIMESTAMP")
    expect(sqlText(cleanup)).toContain('ORDER BY "expiresAt" ASC')
    expect(sqlText(cleanup)).toContain("LIMIT")
    expect(cleanup.slice(1).some((value) => value instanceof Date)).toBe(false)
  })
})

describe("upload rate-limit schema migration", () => {
  test("table/index/check/RLS/revokeを1 migrationで固定する", () => {
    const sql = readFileSync(
      resolve(
        process.cwd(),
        "prisma/migrations/20260828000000_upload_rate_limits/migration.sql",
      ),
      "utf8",
    )

    expect(sql).toContain('CREATE TABLE "upload_rate_limits"')
    expect(sql).toContain('PRIMARY KEY ("keyHash")')
    expect(sql).toMatch(/CHECK \("scope" IN \('actor', 'ip'\)\)/)
    expect(sql).toMatch(/CHECK \("attemptCount" >= 0\)/)
    expect(sql).toContain('CREATE INDEX "upload_rate_limits_expiresAt_idx"')
    expect(sql).toContain(
      'ALTER TABLE "upload_rate_limits" ENABLE ROW LEVEL SECURITY',
    )
    expect(sql).toContain(
      'REVOKE ALL PRIVILEGES ON TABLE "upload_rate_limits" FROM PUBLIC',
    )
    expect(sql).toContain("FROM anon")
    expect(sql).toContain("FROM authenticated")
  })

  test("公開定数は10件/10分契約", () => {
    expect(UPLOAD_RATE_LIMIT).toBe(10)
    expect(UPLOAD_RATE_WINDOW_MS).toBe(10 * 60 * 1000)
  })
})
