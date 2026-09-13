import { CredentialsSignin } from "@auth/core/errors"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import {
  LoginBusyError,
  LoginRateLimitError,
  authenticatePasswordAttempt,
  parseTrustedClientIp,
} from "./password-attempt"

beforeEach(() => vi.stubEnv("AUTH_SECRET", "test-password-attempt-secret-32-bytes"))

type PasswordAttemptDatabase = Parameters<
  typeof authenticatePasswordAttempt
>[0]["database"]
type PasswordAttemptTransaction = Parameters<
  Parameters<PasswordAttemptDatabase["$transaction"]>[0]
>[0]

type IdentityRow = {
  id: string
  email: string
  name: string
  role: "admin" | "shop_staff" | "player"
  scopeId: string | null
  passwordHash: string
  status: string
}

function createDatabase(options?: {
  emailFailures?: number
  ipFailures?: number
  emailPending?: number
  ipPending?: number
  identities?: IdentityRow[]
  tryLock?: (key: string) => boolean
  failAt?: "transaction" | "lock" | "count" | "store"
}) {
  const queryLog: Array<{ sql: string; values: unknown[] }> = []
  const heldLocks = new Set<string>()
  const transactionEnd = vi.fn()
  const create = vi.fn(async () => {
    if (options?.failAt === "store") throw new Error("attempt store unavailable")
    return { id: "attempt-1" }
  })
  const update = vi.fn(async () => ({ id: "attempt-1" }))
  const queryRaw = vi.fn(
    async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const sql = strings.join("?")
      queryLog.push({ sql, values })
      if (sql.includes("pg_try_advisory_xact_lock")) {
        if (options?.failAt === "lock") throw new Error("lock unavailable")
        const key = String(values[0])
        const acquired = options?.tryLock?.(key) ?? true
        if (acquired) heldLocks.add(key)
        return [{ acquired }]
      }
      if (sql.includes("email_failures")) {
        if (options?.failAt === "count") throw new Error("count unavailable")
        return [
          {
            email_failures: options?.emailFailures ?? 0,
            ip_failures: options?.ipFailures ?? 0,
            email_pending: options?.emailPending ?? 0,
            ip_pending: options?.ipPending ?? 0,
          },
        ]
      }
      if (sql.includes("UNION ALL")) return options?.identities ?? []
      throw new Error(`Unexpected query: ${sql}`)
    },
  )
  const executeRaw = vi.fn(async () => {
    throw new Error("Unexpected executeRaw statement")
  })
  const transactionClient = {
    $queryRaw: queryRaw,
    $executeRaw: executeRaw,
    loginAttempt: { create, update },
  }
  const transaction = vi.fn()
  const database: PasswordAttemptDatabase = {
    async $transaction<T>(
      callback: (transaction: PasswordAttemptTransaction) => Promise<T>,
    ) {
      transaction()
      if (options?.failAt === "transaction") {
        throw new Error("transaction unavailable")
      }
      try {
        return await callback(transactionClient as unknown as PasswordAttemptTransaction)
      } finally {
        heldLocks.clear()
        transactionEnd()
      }
    },
  }

  return {
    database,
    create,
    update,
    queryLog,
    transaction,
    transactionEnd,
    heldLocks,
  }
}

const activeAdmin: IdentityRow = {
  id: "admin-1",
  email: "person@example.com",
  name: "Person Admin",
  role: "admin",
  scopeId: null,
  passwordHash: "$2b$12$stored-admin-hash",
  status: "active",
}

function authenticate(
  database: ReturnType<typeof createDatabase>["database"],
  comparePassword = vi.fn(async (_password: string, _hash: string) => false),
  overrides?: { email?: string; ip?: string | null },
) {
  return authenticatePasswordAttempt({
    database,
    email: overrides?.email ?? "person@example.com",
    password: "password",
    ip: overrides?.ip === undefined ? "203.0.113.7" : overrides.ip,
    comparePassword,
    rejectIdentity: () => false,
  })
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe("trusted login client IP", () => {
  test("productionはvalid単一CF-Connecting-IPを採用しXFFを無視する", () => {
    vi.stubEnv("NODE_ENV", "production")

    expect(
      parseTrustedClientIp(
        new Request("https://example.com", {
          headers: {
            "cf-connecting-ip": "2001:DB8::1",
            "x-forwarded-for": "198.51.100.20",
          },
        }),
      ),
    ).toBe("2001:db8::1")
  })

  test.each([
    ["欠落", {}],
    ["空", { "cf-connecting-ip": "" }],
    ["invalid", { "cf-connecting-ip": "not-an-ip" }],
    ["複数", { "cf-connecting-ip": "203.0.113.1, 203.0.113.2" }],
  ])(
    "productionの%s CFはXFF末尾へフォールバックする（Cloudflare非経由の本番でログイン不能にしない）",
    (_case, headers) => {
      vi.stubEnv("NODE_ENV", "production")

      expect(
        parseTrustedClientIp(
          new Request("https://example.com", {
            headers: {
              ...headers,
              "x-forwarded-for": "198.51.100.20",
            },
          }),
        ),
      ).toBe("198.51.100.20")
    },
  )

  test("productionのXFFはクライアント偽装分を捨て、プロキシが追記した末尾を採用する", () => {
    vi.stubEnv("NODE_ENV", "production")

    expect(
      parseTrustedClientIp(
        new Request("https://example.com", {
          headers: { "x-forwarded-for": "1.1.1.1, 203.0.113.9" },
        }),
      ),
    ).toBe("203.0.113.9")
  })

  test("productionでプロキシ由来のヘッダが皆無ならfail closedのままにする", () => {
    vi.stubEnv("NODE_ENV", "production")

    expect(() =>
      parseTrustedClientIp(new Request("https://example.com")),
    ).toThrow(CredentialsSignin)
  })

  test.each([
    [
      { "cf-connecting-ip": "2001:DB8::1", "x-forwarded-for": "203.0.113.5" },
      "2001:db8::1",
    ],
    [
      { "cf-connecting-ip": "bad", "x-forwarded-for": "203.0.113.5, 198.51.100.2" },
      "198.51.100.2",
    ],
    [{ "x-forwarded-for": "bad, 203.0.113.5" }, "203.0.113.5"],
    [{ "x-real-ip": "198.51.100.7" }, "198.51.100.7"],
    [{}, "127.0.0.1"],
  ] as const)("dev/testはCF→XFF末尾→x-real-ip→loopbackへfallbackする", (headers, expected) => {
    vi.stubEnv("NODE_ENV", "test")
    expect(
      parseTrustedClientIp(new Request("https://example.com", { headers })),
    ).toBe(expected)
  })
})

describe("password attempt serialization and lockout", () => {
  test("10回目の失敗は一度だけ比較してfalseで記録する", async () => {
    const { database, create, update, queryLog } = createDatabase({
      emailFailures: 9,
      ipFailures: 9,
      identities: [activeAdmin],
    })
    const comparePassword = vi.fn(async (_password: string, _hash: string) => false)

    await expect(authenticate(database, comparePassword)).resolves.toBeNull()

    expect(comparePassword).toHaveBeenCalledOnce()
    expect(comparePassword).toHaveBeenCalledWith("password", activeAdmin.passwordHash)
    expect(create).toHaveBeenCalledWith({
      data: {
        email: "person@example.com",
        ip: "203.0.113.7",
        success: false,
      },
      select: { id: true },
    })
    expect(update).not.toHaveBeenCalled()
    expect(queryLog.filter(({ sql }) => sql.includes("UNION ALL"))).toHaveLength(1)
  })

  test("emailの11回目はfalse記録後にidentity lookupと比較を行わず専用errorにする", async () => {
    const { database, create, queryLog } = createDatabase({
      emailFailures: 10,
    })
    const comparePassword = vi.fn(async (_password: string, _hash: string) => false)

    await expect(authenticate(database, comparePassword)).rejects.toBeInstanceOf(
      LoginRateLimitError,
    )

    expect(create).toHaveBeenCalledOnce()
    expect(comparePassword).not.toHaveBeenCalled()
    expect(queryLog.some(({ sql }) => sql.includes("UNION ALL"))).toBe(false)
  })

  test("同じIPから異なるemailを使った11回目も比較前にロックする", async () => {
    const { database, create } = createDatabase({ ipFailures: 10 })
    const comparePassword = vi.fn(async (_password: string, _hash: string) => false)

    await expect(
      authenticate(database, comparePassword, {
        email: "eleventh@example.com",
      }),
    ).rejects.toBeInstanceOf(LoginRateLimitError)

    expect(create).toHaveBeenCalledOnce()
    expect(comparePassword).not.toHaveBeenCalled()
  })

  test("emailとIPのadvisory lock keyを決定的な辞書順で取得する", async () => {
    const { database, queryLog } = createDatabase({ identities: [activeAdmin] })

    await authenticate(database)

    const lockKeys = queryLog
      .filter(({ sql }) => sql.includes("pg_try_advisory_xact_lock"))
      .map(({ values }) => values[0])
    expect(lockKeys).toEqual([
      "login:email:person@example.com",
      "login:ip:203.0.113.7",
    ])
  })

  test("identityは実テーブル3つのparameterized UNION ALL一回で最大2行に絞る", async () => {
    const { database, queryLog } = createDatabase({ identities: [activeAdmin] })

    await authenticate(database)

    const identityQueries = queryLog.filter(({ sql }) => sql.includes("UNION ALL"))
    expect(identityQueries).toHaveLength(1)
    expect(identityQueries[0]?.sql).toContain('FROM "admins"')
    expect(identityQueries[0]?.sql).toContain('FROM "shop_staffs"')
    expect(identityQueries[0]?.sql).toContain('FROM "players"')
    expect(identityQueries[0]?.sql).toContain("LIMIT 2")
    expect(identityQueries[0]?.values).toEqual([
      "person@example.com",
      "person@example.com",
      "person@example.com",
    ])
  })

  test("IP欠落はtransactionと比較より前にfail-closeする", async () => {
    const { database, transaction } = createDatabase({ ipFailures: 10 })
    const comparePassword = vi.fn(async () => false)

    await expect(
      authenticate(database, comparePassword, {
        email: "rotated-eleventh@example.com",
        ip: null,
      }),
    ).rejects.toThrow("Trusted login IP is invalid")

    expect(transaction).not.toHaveBeenCalled()
    expect(comparePassword).not.toHaveBeenCalled()
  })

  test("confirmed failureとpendingを同一snapshotの対象email/IP・15分窓で集計する", async () => {
    const { database, queryLog } = createDatabase({ identities: [activeAdmin] })

    await authenticate(database)

    const countQuery = queryLog.find(({ sql }) => sql.includes("email_failures"))
    expect(countQuery).toBeDefined()
    const whereClause = countQuery?.sql.split('FROM "login_attempts"')[1] ?? ""
    expect(whereClause).toMatch(
      /WHERE\s+\("success" = false OR "pending" = true\)\s+AND\s+"createdAt" > NOW\(\) - INTERVAL '15 minutes'\s+AND\s+\(\s*"email" = \?\s+OR\s+"ip" = \?\s*\)/,
    )
    expect(countQuery?.sql).toContain('WHERE "email" = ? AND "success" = false AND "pending" = false')
    expect(countQuery?.sql).toContain('WHERE "ip" = ? AND "success" = false AND "pending" = false')
    expect(countQuery?.sql).toContain('WHERE "email" = ? AND "pending" = true')
    expect(countQuery?.sql).toContain('WHERE "ip" = ? AND "pending" = true')
    expect(countQuery?.values).toEqual([
      "person@example.com",
      "203.0.113.7",
      "person@example.com",
      "203.0.113.7",
      "person@example.com",
      "203.0.113.7",
    ])
  })
})

describe("pending-aware serial compatibility", () => {
  test.each(["email", "ip"] as const)("%sの9失敗+1pendingはTX外で待ち、成功確定後だけ1回比較する", async (scope) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] })
    const counts = {
      emailFailures: 9,
      ipFailures: 9,
      emailPending: scope === "email" ? 1 : 0,
      ipPending: scope === "ip" ? 1 : 0,
      identities: [activeAdmin],
    }
    const { database, create, update, queryLog, transactionEnd, heldLocks } = createDatabase(counts)
    const comparePassword = vi.fn(async (_password: string, _hash: string) => true)
    const result = authenticate(database, comparePassword)
    await vi.advanceTimersByTimeAsync(0)

    expect(transactionEnd).toHaveBeenCalledOnce()
    expect(heldLocks.size).toBe(0)
    expect(create).not.toHaveBeenCalled()
    expect(comparePassword).not.toHaveBeenCalled()
    expect(queryLog.some(({ sql }) => sql.includes("UNION ALL"))).toBe(false)
    counts.emailPending = 0
    counts.ipPending = 0
    await vi.advanceTimersByTimeAsync(250)

    await expect(result).resolves.toMatchObject({ id: activeAdmin.id })
    expect(comparePassword).toHaveBeenCalledOnce()
    expect(create).toHaveBeenCalledOnce()
    expect(create).toHaveBeenCalledWith({
      data: { email: activeAdmin.email, ip: "203.0.113.7", success: false },
      select: { id: true },
    })
    expect(update).toHaveBeenCalledOnce()
    expect(update).toHaveBeenCalledWith({
      where: { id: "attempt-1" }, data: { success: true },
    })
    expect(heldLocks.size).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  test("確定失敗10件はpendingがあっても待機にせず従来の拒否行を残す", async () => {
    const { database, create, transactionEnd } = createDatabase({
      emailFailures: 10, ipPending: 10,
    })
    const comparePassword = vi.fn(async () => true)
    await expect(authenticate(database, comparePassword)).rejects.toBeInstanceOf(LoginRateLimitError)
    expect(create).toHaveBeenCalledOnce()
    expect(transactionEnd).toHaveBeenCalledOnce()
    expect(comparePassword).not.toHaveBeenCalled()
  })

  test("pendingだけで満杯のまま15秒経過しても拒否行や比較を作らない", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] })
    const { database, create, update, queryLog, transaction, transactionEnd, heldLocks } =
      createDatabase({ emailPending: 10, ipPending: 10, identities: [activeAdmin] })
    const comparePassword = vi.fn(async () => true)
    let settled = false
    const outcome = authenticate(database, comparePassword).catch((error: unknown) => {
      settled = true
      return error
    })
    await vi.advanceTimersByTimeAsync(14_999)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    const error = await outcome
    expect(error).toBeInstanceOf(LoginBusyError)
    expect(error).not.toBeInstanceOf(LoginRateLimitError)
    expect(transaction.mock.calls.length).toBeGreaterThan(1)
    expect(transactionEnd).toHaveBeenCalledTimes(transaction.mock.calls.length)
    expect(heldLocks.size).toBe(0)
    expect(create).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
    expect(comparePassword).not.toHaveBeenCalled()
    expect(queryLog.some(({ sql }) => sql.includes("UNION ALL"))).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe("password attempt lock contention", () => {
  test("部分取得後のbusyはTXを終えてロックを解放し、待機後に一度だけ認証する", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] })
    const tryLock = vi.fn<(key: string) => boolean>()
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(false)
      .mockReturnValue(true)
    const { database, create, update, queryLog, transaction, transactionEnd, heldLocks } =
      createDatabase({ identities: [activeAdmin], tryLock })
    const comparePassword = vi.fn(async (_password: string, _hash: string) => true)
    const result = authenticate(database, comparePassword)

    await vi.advanceTimersByTimeAsync(0)
    expect(transaction).toHaveBeenCalledOnce()
    expect(transactionEnd).toHaveBeenCalledOnce()
    expect(heldLocks.size).toBe(0)
    expect(vi.getTimerCount()).toBe(1)
    expect(create).not.toHaveBeenCalled()
    expect(comparePassword).not.toHaveBeenCalled()
    expect(queryLog.some(({ sql }) => sql.includes("email_failures"))).toBe(false)

    await vi.advanceTimersByTimeAsync(250)
    await expect(result).resolves.toMatchObject({ id: activeAdmin.id })
    expect(transaction).toHaveBeenCalledTimes(2)
    expect(transactionEnd).toHaveBeenCalledTimes(2)
    expect(heldLocks.size).toBe(0)
    expect(create).toHaveBeenCalledOnce()
    expect(update).toHaveBeenCalledOnce()
    expect(comparePassword).toHaveBeenCalledOnce()
    expect(tryLock.mock.calls.map(([key]) => key)).toEqual([
      "login:email:person@example.com",
      "login:ip:203.0.113.7",
      "login:email:person@example.com",
      "login:ip:203.0.113.7",
    ])
  })

  test("busy待機は15秒で別errorになり、失敗行と回数制限を作らない", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] })
    vi.spyOn(Math, "random").mockReturnValue(0)
    const sleep = vi.spyOn(globalThis, "setTimeout")
    const { database, create, update, queryLog, transaction, transactionEnd, heldLocks } =
      createDatabase({ identities: [activeAdmin], tryLock: () => false })
    const comparePassword = vi.fn(async (_password: string, _hash: string) => true)
    let settled = false
    const outcome = authenticate(database, comparePassword).then(
      (value) => { settled = true; return value },
      (error: unknown) => { settled = true; return error },
    )

    await vi.advanceTimersByTimeAsync(14_999)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    const error = await outcome
    expect(error).toBeInstanceOf(LoginBusyError)
    expect(error).not.toBeInstanceOf(LoginRateLimitError)
    expect(transaction.mock.calls.length).toBeGreaterThan(1)
    expect(transactionEnd).toHaveBeenCalledTimes(transaction.mock.calls.length)
    expect(heldLocks.size).toBe(0)
    expect(create).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
    expect(comparePassword).not.toHaveBeenCalled()
    expect(queryLog.every(({ sql }) => sql.includes("pg_try_advisory_xact_lock"))).toBe(true)
    expect(sleep.mock.calls.every(([, delay]) => Number(delay) > 0 && Number(delay) <= 250)).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  test("両ロック取得中に待機期限を過ぎても比較も失敗行も開始しない", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] })
    const { database, create, queryLog, transaction, transactionEnd, heldLocks } = createDatabase({
      identities: [activeAdmin],
      tryLock: (key) => {
        if (key.startsWith("login:ip:")) vi.advanceTimersByTime(15_000)
        return true
      },
    })
    const comparePassword = vi.fn(async (_password: string, _hash: string) => true)

    await expect(authenticate(database, comparePassword)).rejects.toBeInstanceOf(LoginBusyError)
    expect(transaction).toHaveBeenCalledOnce()
    expect(transactionEnd).toHaveBeenCalledOnce()
    expect(heldLocks.size).toBe(0)
    expect(create).not.toHaveBeenCalled()
    expect(comparePassword).not.toHaveBeenCalled()
    expect(queryLog.some(({ sql }) => sql.includes("email_failures"))).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })
})

function deferredComparison() {
  let release!: () => void
  const promise = new Promise<void>((resolve) => { release = resolve })
  return { promise, release }
}

describe("process-local password lock FIFO", () => {
  afterEach(() => {
    const queues = (globalThis as unknown as {
      [key: symbol]: Map<string, unknown[]> | undefined
    })[Symbol.for("poker-rakeback.password-lock-queues.v1")]
    expect(queues?.size).toBe(0)
  })

  test("待機中はTXを開始せず、owner解放時の新着も既存waiterを追い越さない", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] })
    const { database, transaction, create, update } = createDatabase({ identities: [activeAdmin] })
    const firstGate = deferredComparison()
    const secondGate = deferredComparison()
    const starts: string[] = []
    const start = (name: string, gate?: ReturnType<typeof deferredComparison>) =>
      authenticate(database, vi.fn(async () => {
        starts.push(name)
        await gate?.promise
        return true
      }))
    const first = start("A", firstGate)
    const outcomes: Array<Promise<unknown[]>> = [Promise.allSettled([first])]
    try {
      await vi.advanceTimersByTimeAsync(0)
      outcomes.push(Promise.allSettled([start("B", secondGate), start("C")]))
      await vi.advanceTimersByTimeAsync(0)
      expect(starts).toEqual(["A"])
      expect(transaction).toHaveBeenCalledOnce()

      outcomes.push(Promise.allSettled([first.then(() => start("D"))]))
      firstGate.release()
      await vi.advanceTimersByTimeAsync(0)
      expect(starts).toEqual(["A", "B"])
      expect(transaction).toHaveBeenCalledTimes(2)
      secondGate.release()
      await vi.advanceTimersByTimeAsync(0)
      const results = (await Promise.all(outcomes)).flat()
      expect(results).toHaveLength(4)
      for (const result of results) {
        expect(result).toMatchObject({ status: "fulfilled", value: { id: activeAdmin.id } })
      }
      expect(starts).toEqual(["A", "B", "C", "D"])
      expect(create).toHaveBeenCalledTimes(4)
      expect(update).toHaveBeenCalledTimes(4)
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      firstGate.release()
      secondGate.release()
      await vi.advanceTimersByTimeAsync(0)
      await Promise.all(outcomes)
    }
  })

  test("第2key待ちの期限切れは第1keyを解放し、別IPの要求が進む", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] })
    const { database, transaction, create, update } = createDatabase({ identities: [activeAdmin] })
    const gate = deferredComparison()
    const owner = authenticate(database, vi.fn(async () => {
      await gate.promise
      return true
    }), { email: "owner@example.com" })
    const ownerOutcome = Promise.allSettled([owner])
    const waitingCompare = vi.fn(async () => true)
    let waitingOutcome: ReturnType<typeof Promise.allSettled> | undefined
    try {
      await vi.advanceTimersByTimeAsync(0)
      waitingOutcome = Promise.allSettled([authenticate(database, waitingCompare)])
      await vi.advanceTimersByTimeAsync(15_000)
      expect(await waitingOutcome).toEqual([
        { status: "rejected", reason: expect.any(LoginBusyError) },
      ])
      expect(waitingCompare).not.toHaveBeenCalled()
      expect(transaction).toHaveBeenCalledOnce()
      expect(create).toHaveBeenCalledOnce()

      await expect(authenticate(database, vi.fn(async () => true), { ip: "203.0.113.8" }))
        .resolves.toMatchObject({ id: activeAdmin.id })
      expect(transaction).toHaveBeenCalledTimes(2)
      expect(create).toHaveBeenCalledTimes(2)
      expect(update).toHaveBeenCalledOnce()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      gate.release()
      await vi.advanceTimersByTimeAsync(0)
      await ownerOutcome
      await waitingOutcome
    }
  })

  test("期限切れの中間waiterを除去してもownerを解放せず、残る後続は順に進む", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] })
    const { database, transaction, create } = createDatabase({ identities: [activeAdmin] })
    const gate = deferredComparison()
    const owner = authenticate(database, vi.fn(async () => {
      await gate.promise
      return true
    }))
    const ownerOutcome = Promise.allSettled([owner])
    const expiredCompare = vi.fn(async () => true)
    const laterCompare = vi.fn(async () => true)
    const pending: Array<Promise<unknown>> = [ownerOutcome]
    try {
      await vi.advanceTimersByTimeAsync(0)
      const expiredOutcome = Promise.allSettled([authenticate(database, expiredCompare)])
      pending.push(expiredOutcome)
      await vi.advanceTimersByTimeAsync(1_000)
      const laterOutcome = Promise.allSettled([authenticate(database, laterCompare)])
      pending.push(laterOutcome)
      await vi.advanceTimersByTimeAsync(14_000)
      expect(await expiredOutcome).toEqual([
        { status: "rejected", reason: expect.any(LoginBusyError) },
      ])
      expect(expiredCompare).not.toHaveBeenCalled()
      expect(laterCompare).not.toHaveBeenCalled()
      expect(transaction).toHaveBeenCalledOnce()
      expect(create).toHaveBeenCalledOnce()

      gate.release()
      await vi.advanceTimersByTimeAsync(0)
      expect(await laterOutcome).toMatchObject([
        { status: "fulfilled", value: { id: activeAdmin.id } },
      ])
      expect(laterCompare).toHaveBeenCalledOnce()
      expect(create).toHaveBeenCalledTimes(2)
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      gate.release()
      await vi.advanceTimersByTimeAsync(0)
      await Promise.all(pending)
    }
  })

  test("DB例外でownerを解放し、同じkeysの次の認証を妨げない", async () => {
    const unavailable = createDatabase({ identities: [activeAdmin], failAt: "count" })
    await expect(authenticate(unavailable.database)).rejects.toThrow("count unavailable")
    const recovered = createDatabase({ identities: [activeAdmin] })

    await expect(authenticate(recovered.database, vi.fn(async () => true)))
      .resolves.toMatchObject({ id: activeAdmin.id })
    expect(unavailable.transaction).toHaveBeenCalledOnce()
    expect(unavailable.create).not.toHaveBeenCalled()
    expect(recovered.transaction).toHaveBeenCalledOnce()
    expect(recovered.create).toHaveBeenCalledOnce()
    expect(recovered.update).toHaveBeenCalledOnce()
  })

  test("module再読込後も同じプロセスのFIFO queueを共有する", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] })
    const { database, transaction } = createDatabase({ identities: [activeAdmin] })
    const gate = deferredComparison()
    const owner = authenticate(database, vi.fn(async () => {
      await gate.promise
      return true
    }))
    const pending: Array<Promise<unknown>> = [Promise.allSettled([owner])]
    const reloadedCompare = vi.fn(async () => true)
    try {
      await vi.advanceTimersByTimeAsync(0)
      vi.resetModules()
      const reloaded = await import("./password-attempt")
      const reloadedOutcome = Promise.allSettled([
        reloaded.authenticatePasswordAttempt({
          database,
          email: activeAdmin.email,
          password: "password",
          ip: "203.0.113.7",
          comparePassword: reloadedCompare,
          rejectIdentity: () => false,
        }),
      ])
      pending.push(reloadedOutcome)
      await vi.advanceTimersByTimeAsync(0)
      expect(transaction).toHaveBeenCalledOnce()
      expect(reloadedCompare).not.toHaveBeenCalled()

      gate.release()
      await vi.advanceTimersByTimeAsync(0)
      expect(await reloadedOutcome).toMatchObject([
        { status: "fulfilled", value: { id: activeAdmin.id } },
      ])
      expect(transaction).toHaveBeenCalledTimes(2)
      expect(reloadedCompare).toHaveBeenCalledOnce()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      gate.release()
      await vi.advanceTimersByTimeAsync(0)
      await Promise.all(pending)
    }
  })
})

describe("bounded password verification", () => {
  test.each([
    ["unknown", []],
    ["suspended", [{ ...activeAdmin, status: "suspended" }]],
    [
      "cross-role duplicate",
      [
        activeAdmin,
        {
          ...activeAdmin,
          id: "player-1",
          name: "Person Player",
          role: "player" as const,
          passwordHash: "$2b$12$stored-player-hash",
        },
      ],
    ],
  ])("%sは固定dummy hashを一度比較して拒否する", async (_case, identities) => {
    const { database } = createDatabase({ identities })
    const comparePassword = vi.fn(async (_password: string, _hash: string) => true)

    await expect(authenticate(database, comparePassword)).resolves.toBeNull()

    expect(comparePassword).toHaveBeenCalledOnce()
    const comparedHash = comparePassword.mock.calls[0]?.[1]
    expect(comparedHash).not.toBe(activeAdmin.passwordHash)
    expect(comparedHash).toMatch(/^\$2[ab]\$12\$.{53}$/)
  })

  test.each([
    [
      activeAdmin,
      {
        id: "admin-1",
        email: "person@example.com",
        name: "Person Admin",
        role: "admin",
      },
    ],
    [
      {
        ...activeAdmin,
        id: "staff-1",
        name: "Person Staff",
        role: "shop_staff" as const,
        scopeId: "room-1",
        passwordHash: "$2b$12$stored-staff-hash",
      },
      {
        id: "staff-1",
        email: "person@example.com",
        name: "Person Staff",
        role: "shop_staff",
        scopeId: "room-1",
      },
    ],
    [
      {
        ...activeAdmin,
        id: "player-1",
        name: "Person Player",
        role: "player" as const,
        passwordHash: "$2b$12$stored-player-hash",
      },
      {
        id: "player-1",
        email: "person@example.com",
        name: "Person Player",
        role: "player",
      },
    ],
  ])("active $roleはstored hashを一度比較してexact session userを返す", async (row, expected) => {
    const { passwordHash } = row
    const { database, update } = createDatabase({ identities: [row] })
    const comparePassword = vi.fn(async (_password: string, _hash: string) => true)

    await expect(authenticate(database, comparePassword)).resolves.toEqual({ ...expected, credentialVersion: expect.stringMatching(/^[a-f0-9]{64}$/) })

    expect(comparePassword).toHaveBeenCalledOnce()
    expect(comparePassword).toHaveBeenCalledWith("password", passwordHash)
    expect(update).toHaveBeenCalledWith({
      where: { id: "attempt-1" },
      data: { success: true },
    })
  })

  test("固定demo IDはstored hash一致でもdummy比較して拒否する", async () => {
    const { database } = createDatabase({ identities: [activeAdmin] })
    const comparePassword = vi.fn(async (_password: string, _hash: string) => true)

    await expect(
      authenticatePasswordAttempt({
        database,
        email: activeAdmin.email,
        password: "password",
        ip: "203.0.113.7",
        comparePassword,
        rejectIdentity: (identity) => identity.id === activeAdmin.id,
      }),
    ).resolves.toBeNull()

    expect(comparePassword).toHaveBeenCalledOnce()
    expect(comparePassword.mock.calls[0]?.[1]).not.toBe(activeAdmin.passwordHash)
  })

  test("invalid passwordは事前作成したfalse記録をtrueへ更新しない", async () => {
    const { database, update } = createDatabase({ identities: [activeAdmin] })
    const comparePassword = vi.fn(async (_password: string, _hash: string) => false)

    await expect(authenticate(database, comparePassword)).resolves.toBeNull()

    expect(update).not.toHaveBeenCalled()
  })

  test.each(["transaction", "lock", "count", "store"] as const)(
    "%s failureはfail-closeし比較を開始しない",
    async (failAt) => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] })
      const { database, transaction } = createDatabase({ identities: [activeAdmin], failAt })
      const comparePassword = vi.fn(async (_password: string, _hash: string) => true)

      await expect(authenticate(database, comparePassword)).rejects.toThrow(`${failAt === "store" ? "attempt store" : failAt} unavailable`)

      expect(transaction).toHaveBeenCalledOnce()
      expect(vi.getTimerCount()).toBe(0)
      expect(comparePassword).not.toHaveBeenCalled()
    },
  )
})
