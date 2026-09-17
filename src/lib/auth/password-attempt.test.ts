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
  failAt?: "transaction" | "lock" | "count" | "store" | "finalize" | "admissionCommit" | "finalizeCommit"
  casMiss?: boolean
  onIdentityQuery?: () => void
  beforeCommit?: (state: { createdId?: string; finalized: boolean }) => Promise<void> | void
}) {
  const queryLog: Array<{ sql: string; values: unknown[] }> = []
  const heldLocks = new Set<string>()
  const transactionEnd = vi.fn()
  const attempts = new Map<string, { email: string; ip: string | null; success: boolean; pending: boolean }>()
  const create = vi.fn(async (args: Parameters<PasswordAttemptTransaction["loginAttempt"]["create"]>[0]) => {
    if (options?.failAt === "store") throw new Error("attempt store unavailable")
    const id = `attempt-${attempts.size + 1}`
    attempts.set(id, { ...args.data })
    return { id }
  })
  const update = vi.fn(async (args: Parameters<PasswordAttemptTransaction["loginAttempt"]["updateMany"]>[0]) => {
    if (options?.failAt === "finalize") throw new Error("finalize unavailable")
    const row = attempts.get(args.where.id)
    if (options?.casMiss || !row || !row.pending || row.success) return { count: 0 }
    attempts.set(args.where.id, { ...row, ...args.data })
    return { count: 1 }
  })
  const remove = vi.fn(async (args: Parameters<PasswordAttemptTransaction["loginAttempt"]["deleteMany"]>[0]) => {
    const row = attempts.get(args.where.id)
    if (!row || !row.pending || row.success) return { count: 0 }
    attempts.delete(args.where.id)
    return { count: 1 }
  })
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
      if (sql.includes("UNION ALL")) {
        options?.onIdentityQuery?.()
        return options?.identities ?? []
      }
      throw new Error(`Unexpected query: ${sql}`)
    },
  )
  const executeRaw = vi.fn(async () => {
    throw new Error("Unexpected executeRaw statement")
  })
  const transaction = vi.fn()
  const database: PasswordAttemptDatabase = {
    async $transaction<T>(
      callback: (transaction: PasswordAttemptTransaction) => Promise<T>,
      transactionOptions?: { maxWait: number; timeout: number },
    ) {
      transaction(transactionOptions)
      if (options?.failAt === "transaction") throw new Error("transaction unavailable")
      const ownedKeys = new Set<string>()
      let createdId: string | undefined
      let finalized = false
      const transactionClient = {
        $queryRaw: async <Result>(strings: TemplateStringsArray, ...values: unknown[]) => {
          const result = await queryRaw(strings, ...values)
          if (strings.join("").includes("pg_try_advisory_xact_lock") && heldLocks.has(String(values[0]))) {
            ownedKeys.add(String(values[0]))
          }
          return result as unknown as Result
        },
        $executeRaw: executeRaw,
        loginAttempt: {
          create: async (args: Parameters<typeof create>[0]) => {
            const result = await create(args)
            createdId = result.id
            return result
          },
          updateMany: async (args: Parameters<typeof update>[0]) => {
            const result = await update(args)
            finalized = true
            return result
          },
          deleteMany: remove,
        },
      }
      try {
        const result = await callback(transactionClient)
        await options?.beforeCommit?.({ createdId, finalized })
        if (createdId && options?.failAt === "admissionCommit") throw new Error("admission commit uncertain")
        if (finalized && options?.failAt === "finalizeCommit") throw new Error("finalize commit uncertain")
        return result
      } finally {
        for (const key of ownedKeys) heldLocks.delete(key)
        transactionEnd()
      }
    },
  }

  return {
    database,
    create,
    update,
    remove,
    queryLog,
    transaction,
    transactionEnd,
    heldLocks,
    attempts,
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
        pending: true,
      },
      select: { id: true },
    })
    expect(update).toHaveBeenCalledOnce()
    expect(update).toHaveBeenCalledWith({
      where: { id: "attempt-1", pending: true, success: false },
      data: { pending: false, success: false },
    })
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
      data: { email: activeAdmin.email, ip: "203.0.113.7", success: false, pending: true },
      select: { id: true },
    })
    expect(update).toHaveBeenCalledOnce()
    expect(update).toHaveBeenCalledWith({
      where: { id: "attempt-1", pending: true, success: false }, data: { success: true, pending: false },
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
    expect(transaction).toHaveBeenCalledTimes(3)
    expect(transactionEnd).toHaveBeenCalledTimes(3)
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

describe("process-local admission FIFO", () => {
  afterEach(() => {
    const queues = (globalThis as unknown as {
      [key: symbol]: Map<string, unknown[]> | undefined
    })[Symbol.for("poker-rakeback.password-lock-queues.v1")]
    expect(queues?.size).toBe(0)
  })

  test("予約commitを待つownerの後へ新着を並べ比較開始順を保持する", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] })
    const firstGate = deferredComparison()
    const secondGate = deferredComparison()
    const { database, transaction, create, update } = createDatabase({
      identities: [activeAdmin],
      beforeCommit: ({ createdId }) => createdId === "attempt-1" ? firstGate.promise :
        createdId === "attempt-2" ? secondGate.promise : undefined,
    })
    const starts: string[] = []
    const start = (name: string) => authenticate(database, vi.fn(async () => { starts.push(name); return true }))
    const first = start("A")
    const outcomes: Array<Promise<unknown[]>> = [Promise.allSettled([first])]
    try {
      await vi.advanceTimersByTimeAsync(0)
      outcomes.push(Promise.allSettled([start("B"), start("C")]))
      await vi.advanceTimersByTimeAsync(0)
      expect(starts).toEqual([])
      expect(transaction).toHaveBeenCalledOnce()
      outcomes.push(Promise.allSettled([first.then(() => start("D"))]))
      firstGate.release()
      await vi.advanceTimersByTimeAsync(0)
      expect(starts).toEqual(["A"])
      expect(create).toHaveBeenCalledTimes(2)
      secondGate.release()
      await vi.advanceTimersByTimeAsync(0)
      const results = (await Promise.all(outcomes)).flat()
      expect(results).toHaveLength(4)
      for (const result of results) expect(result).toMatchObject({ status: "fulfilled", value: { id: activeAdmin.id } })
      expect(starts).toEqual(["A", "B", "C", "D"])
      expect(create).toHaveBeenCalledTimes(4)
      expect(update).toHaveBeenCalledTimes(4)
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      firstGate.release(); secondGate.release()
      await vi.advanceTimersByTimeAsync(0)
      await Promise.all(outcomes)
    }
  })

  test("第2key待ちの期限切れは第1keyを解放し別IPの予約を妨げない", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] })
    const gate = deferredComparison()
    const { database, transaction, create } = createDatabase({
      identities: [activeAdmin], beforeCommit: ({ createdId }) => createdId === "attempt-1" ? gate.promise : undefined,
    })
    const owner = Promise.allSettled([authenticate(database, vi.fn(async () => true), { email: "owner@example.com" })])
    const pending: Array<Promise<unknown>> = [owner]
    const compare = vi.fn(async () => true)
    try {
      await vi.advanceTimersByTimeAsync(0)
      const waiting = Promise.allSettled([authenticate(database, compare)])
      pending.push(waiting)
      await vi.advanceTimersByTimeAsync(15_000)
      expect(await waiting).toEqual([{ status: "rejected", reason: expect.any(LoginBusyError) }])
      expect(compare).not.toHaveBeenCalled()
      expect(transaction).toHaveBeenCalledOnce()
      expect(create).toHaveBeenCalledOnce()
      await expect(authenticate(database, vi.fn(async () => true), { ip: "203.0.113.8" }))
        .resolves.toMatchObject({ id: activeAdmin.id })
      expect(create).toHaveBeenCalledTimes(2)
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      gate.release()
      await vi.advanceTimersByTimeAsync(0)
      await Promise.all(pending)
    }
  })

  test("期限切れの中間waiterを除去して後続予約を順に進める", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] })
    const gate = deferredComparison()
    const { database, transaction, create } = createDatabase({
      identities: [activeAdmin], beforeCommit: ({ createdId }) => createdId === "attempt-1" ? gate.promise : undefined,
    })
    const pending: Array<Promise<unknown>> = [Promise.allSettled([authenticate(database, vi.fn(async () => true))])]
    const expiredCompare = vi.fn(async () => true)
    const laterCompare = vi.fn(async () => true)
    try {
      await vi.advanceTimersByTimeAsync(0)
      const expired = Promise.allSettled([authenticate(database, expiredCompare)])
      pending.push(expired)
      await vi.advanceTimersByTimeAsync(1_000)
      const later = Promise.allSettled([authenticate(database, laterCompare)])
      pending.push(later)
      await vi.advanceTimersByTimeAsync(14_000)
      expect(await expired).toEqual([{ status: "rejected", reason: expect.any(LoginBusyError) }])
      expect(expiredCompare).not.toHaveBeenCalled()
      expect(laterCompare).not.toHaveBeenCalled()
      expect(transaction).toHaveBeenCalledOnce()
      gate.release()
      await vi.advanceTimersByTimeAsync(0)
      expect(await later).toMatchObject([{ status: "fulfilled", value: { id: activeAdmin.id } }])
      expect(laterCompare).toHaveBeenCalledOnce()
      expect(create).toHaveBeenCalledTimes(2)
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      gate.release()
      await vi.advanceTimersByTimeAsync(0)
      await Promise.all(pending)
    }
  })

  test("DB例外でownerを解放し同じkeysの次の認証を妨げない", async () => {
    const unavailable = createDatabase({ identities: [activeAdmin], failAt: "count" })
    await expect(authenticate(unavailable.database)).rejects.toThrow("count unavailable")
    const recovered = createDatabase({ identities: [activeAdmin] })
    await expect(authenticate(recovered.database, vi.fn(async () => true))).resolves.toMatchObject({ id: activeAdmin.id })
    expect(unavailable.transaction).toHaveBeenCalledOnce()
    expect(unavailable.create).not.toHaveBeenCalled()
    expect(recovered.transaction).toHaveBeenCalledTimes(2)
    expect(recovered.create).toHaveBeenCalledOnce()
    expect(recovered.update).toHaveBeenCalledOnce()
  })

  test("module再読込後も予約待ちのFIFO queueを共有する", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] })
    const gate = deferredComparison()
    const { database, transaction } = createDatabase({
      identities: [activeAdmin], beforeCommit: ({ createdId }) => createdId === "attempt-1" ? gate.promise : undefined,
    })
    const pending: Array<Promise<unknown>> = [Promise.allSettled([authenticate(database, vi.fn(async () => true))])]
    const compare = vi.fn(async () => true)
    try {
      await vi.advanceTimersByTimeAsync(0)
      vi.resetModules()
      const reloaded = await import("./password-attempt")
      const next = Promise.allSettled([reloaded.authenticatePasswordAttempt({
        database, email: activeAdmin.email, password: "password", ip: "203.0.113.7", comparePassword: compare, rejectIdentity: () => false,
      })])
      pending.push(next)
      await vi.advanceTimersByTimeAsync(0)
      expect(transaction).toHaveBeenCalledOnce()
      expect(compare).not.toHaveBeenCalled()
      gate.release()
      await vi.advanceTimersByTimeAsync(0)
      expect(await next).toMatchObject([{ status: "fulfilled", value: { id: activeAdmin.id } }])
      expect(transaction).toHaveBeenCalledTimes(4)
      expect(compare).toHaveBeenCalledOnce()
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
      where: { id: "attempt-1", pending: true, success: false },
      data: { success: true, pending: false },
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

    expect(update).toHaveBeenCalledOnce()
    expect(update).toHaveBeenCalledWith({
      where: { id: "attempt-1", pending: true, success: false },
      data: { pending: false, success: false },
    })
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

describe("reservation, deadline and terminal CAS", () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] }))
  afterEach(() => {
    const queues = (globalThis as unknown as {
      [key: symbol]: Map<string, unknown[]> | undefined
    })[Symbol.for("poker-rakeback.password-lock-queues.v1")]
    expect(queues?.size).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  test("confirmed reservation releases its transaction and keys before another same-key comparison", async () => {
    const gate = deferredComparison()
    const { database, transactionEnd, heldLocks, attempts, create, update } = createDatabase({ identities: [activeAdmin] })
    const firstCompare = vi.fn(async () => { await gate.promise; return true })
    const first = Promise.allSettled([authenticate(database, firstCompare)])
    try {
      await vi.advanceTimersByTimeAsync(0)
      expect(firstCompare).toHaveBeenCalledOnce()
      expect(transactionEnd).toHaveBeenCalledOnce()
      expect(heldLocks.size).toBe(0)
      expect(attempts.get("attempt-1")).toMatchObject({ pending: true, success: false })
      const secondCompare = vi.fn(async () => true)
      await expect(authenticate(database, secondCompare)).resolves.toMatchObject({ id: activeAdmin.id })
      expect(secondCompare).toHaveBeenCalledOnce()
      expect(attempts.get("attempt-1")).toMatchObject({ pending: true, success: false })
      expect(attempts.get("attempt-2")).toMatchObject({ pending: false, success: true })
      gate.release()
      await vi.advanceTimersByTimeAsync(0)
      expect(await first).toMatchObject([{ status: "fulfilled", value: { id: activeAdmin.id } }])
      expect(create).toHaveBeenCalledTimes(2)
      expect(update).toHaveBeenCalledTimes(2)
      expect(attempts.get("attempt-1")).toMatchObject({ pending: false, success: true })
    } finally {
      gate.release()
      await vi.advanceTimersByTimeAsync(0)
      await first
    }
  })

  test("uncertain reservation commit denies without comparing or creating a replacement", async () => {
    const { database, create, update, transaction, attempts } = createDatabase({ identities: [activeAdmin], failAt: "admissionCommit" })
    const compare = vi.fn(async () => true)
    await expect(authenticate(database, compare)).rejects.toThrow("admission commit uncertain")
    expect(transaction).toHaveBeenCalledOnce()
    expect(create).toHaveBeenCalledOnce()
    expect(compare).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
    expect(attempts.get("attempt-1")).toMatchObject({ pending: true, success: false })
  })

  test("uncertain successful commit denies without reverting success or reserving again", async () => {
    const { database, create, update, transaction, attempts } = createDatabase({ identities: [activeAdmin], failAt: "finalizeCommit" })
    const compare = vi.fn(async () => true)
    await expect(authenticate(database, compare)).rejects.toThrow("finalize commit uncertain")
    expect(compare).toHaveBeenCalledOnce()
    expect(create).toHaveBeenCalledOnce()
    expect(transaction).toHaveBeenCalledTimes(2)
    expect(update).toHaveBeenCalledOnce()
    expect(attempts.get("attempt-1")).toMatchObject({ pending: false, success: true })
  })

  test.each([true, false])("DB finalization error after comparison=%s leaves pending without retry", async (valid) => {
    const { database, create, update, transaction, attempts } = createDatabase({ identities: [activeAdmin], failAt: "finalize" })
    const compare = vi.fn(async () => valid)
    await expect(authenticate(database, compare)).rejects.toThrow("finalize unavailable")
    expect(compare).toHaveBeenCalledOnce()
    expect(create).toHaveBeenCalledOnce()
    expect(transaction).toHaveBeenCalledTimes(2)
    expect(update).toHaveBeenCalledOnce()
    expect(attempts.get("attempt-1")).toMatchObject({ pending: true, success: false })
  })

  test.each([true, false])("missing terminal CAS after comparison=%s cannot authorize or retry", async (valid) => {
    const { database, create, update, transaction, attempts } = createDatabase({ identities: [activeAdmin], casMiss: true })
    await expect(authenticate(database, vi.fn(async () => valid))).rejects.toThrow(/finalization did not update one pending attempt/)
    expect(transaction).toHaveBeenCalledTimes(2)
    expect(create).toHaveBeenCalledOnce()
    expect(update).toHaveBeenCalledOnce()
    expect(attempts.get("attempt-1")).toMatchObject({ pending: true, success: false })
  })

  test("comparator rejection becomes one terminal failure", async () => {
    const { database, create, update, attempts } = createDatabase({ identities: [activeAdmin] })
    const compare = vi.fn(async () => { throw new Error("native comparison failed") })
    await expect(authenticate(database, compare)).resolves.toBeNull()
    expect(compare).toHaveBeenCalledOnce()
    expect(create).toHaveBeenCalledOnce()
    expect(update).toHaveBeenCalledOnce()
    expect(attempts.get("attempt-1")).toMatchObject({ pending: false, success: false })
  })

  test("late native true cannot resurrect the deadline failure", async () => {
    const gate = deferredComparison()
    const { database, create, update, attempts } = createDatabase({ identities: [activeAdmin] })
    const compare = vi.fn(async () => { await gate.promise; return true })
    const outcome = Promise.allSettled([authenticate(database, compare)])
    try {
      await vi.advanceTimersByTimeAsync(15_000)
      expect(await outcome).toEqual([{ status: "rejected", reason: expect.any(LoginBusyError) }])
      expect(attempts.get("attempt-1")).toMatchObject({ pending: false, success: false })
      expect(compare).toHaveBeenCalledOnce()
      expect(create).toHaveBeenCalledOnce()
      expect(update).toHaveBeenCalledOnce()
      gate.release()
      await vi.advanceTimersByTimeAsync(0)
      expect(update).toHaveBeenCalledOnce()
      expect(attempts.get("attempt-1")).toMatchObject({ pending: false, success: false })
    } finally {
      gate.release()
      await vi.advanceTimersByTimeAsync(0)
      await outcome
    }
  })

  test.each([1, 1.9])("only%sms remaining before success TX terminalizes failure without calling that TX", async (remaining) => {
    const clock = vi.spyOn(performance, "now").mockReturnValue(0)
    const { database, create, update, transaction, queryLog, attempts } = createDatabase({ identities: [activeAdmin] })
    const compare = vi.fn(async () => { clock.mockReturnValue(15_000 - remaining); return true })
    await expect(authenticate(database, compare)).rejects.toBeInstanceOf(LoginBusyError)
    expect(compare).toHaveBeenCalledOnce()
    expect(create).toHaveBeenCalledOnce()
    expect(update).toHaveBeenCalledOnce()
    expect(transaction).toHaveBeenCalledTimes(2)
    expect(queryLog.filter(({ sql }) => sql.includes("UNION ALL"))).toHaveLength(1)
    expect(attempts.get("attempt-1")).toMatchObject({ pending: false, success: false })
  })

  test("late confirmed admission does not begin native comparison and releases the reservation uncounted", async () => {
    const clock = vi.spyOn(performance, "now").mockReturnValue(0)
    const { database, create, update, remove, attempts } = createDatabase({
      identities: [activeAdmin], beforeCommit: ({ createdId }) => { if (createdId) clock.mockReturnValue(15_000) },
    })
    const compare = vi.fn(async () => true)
    await expect(authenticate(database, compare)).rejects.toBeInstanceOf(LoginBusyError)
    expect(compare).not.toHaveBeenCalled()
    expect(create).toHaveBeenCalledOnce()
    expect(update).not.toHaveBeenCalled()
    expect(remove).toHaveBeenCalledOnce()
    expect(attempts.has("attempt-1")).toBe(false)
  })

  test("deadline reached during identity recheck rolls back that decision and finalizes failure", async () => {
    const clock = vi.spyOn(performance, "now").mockReturnValue(0)
    let lookups = 0
    const { database, create, update, transaction, attempts } = createDatabase({
      identities: [activeAdmin], onIdentityQuery: () => { if (++lookups === 2) clock.mockReturnValue(15_000) },
    })
    await expect(authenticate(database, vi.fn(async () => true))).rejects.toBeInstanceOf(LoginBusyError)
    expect(create).toHaveBeenCalledOnce()
    expect(update).toHaveBeenCalledOnce()
    expect(transaction).toHaveBeenCalledTimes(3)
    expect(attempts.get("attempt-1")).toMatchObject({ pending: false, success: false })
  })

  test("admission time consumes the same15second native verification deadline", async () => {
    const gate = deferredComparison()
    const { database, transaction, attempts } = createDatabase({
      identities: [activeAdmin], beforeCommit: ({ createdId }) => { if (createdId) vi.advanceTimersByTime(5_000) },
    })
    let settled = false
    const outcome = authenticate(database, vi.fn(async () => { await gate.promise; return true })).catch((error: unknown) => {
      settled = true
      return error
    })
    try {
      await vi.advanceTimersByTimeAsync(0)
      expect(performance.now()).toBe(5_000)
      await vi.advanceTimersByTimeAsync(9_999)
      expect(settled).toBe(false)
      await vi.advanceTimersByTimeAsync(1)
      expect(await outcome).toBeInstanceOf(LoginBusyError)
      expect(attempts.get("attempt-1")).toMatchObject({ pending: false, success: false })
      const budgets = transaction.mock.calls.map(([options]) => options.maxWait + options.timeout)
      expect(budgets).toEqual([15_000, 5_000])
    } finally {
      gate.release()
      await vi.advanceTimersByTimeAsync(0)
      await outcome
    }
  })

  test("late successful commit ACK cannot return a session or restore counted failure", async () => {
    const clock = vi.spyOn(performance, "now").mockReturnValue(0)
    const { database, create, update, attempts } = createDatabase({
      identities: [activeAdmin], beforeCommit: ({ finalized }) => { if (finalized) clock.mockReturnValue(15_000) },
    })
    await expect(authenticate(database, vi.fn(async () => true))).rejects.toBeInstanceOf(LoginBusyError)
    expect(create).toHaveBeenCalledOnce()
    expect(update).toHaveBeenCalledOnce()
    expect(attempts.get("attempt-1")).toMatchObject({ pending: false, success: true })
  })

  test.each([
    ["deleted", []],
    ["duplicate", [activeAdmin, { ...activeAdmin, id: "another" }]],
    ["identity", [{ ...activeAdmin, id: "replaced" }]],
    ["hash", [{ ...activeAdmin, passwordHash: "changed-hash" }]],
    ["status", [{ ...activeAdmin, status: "suspended" }]],
    ["scope", [{ ...activeAdmin, scopeId: "another-room" }]],
    ["role", [{ ...activeAdmin, role: "player" as const }]],
  ])("%s changed during native comparison is a terminal failure", async (_name, current) => {
    const options = { identities: [activeAdmin] as IdentityRow[] }
    const { database, update, attempts } = createDatabase(options)
    const compare = vi.fn(async () => { options.identities = current; return true })
    await expect(authenticate(database, compare)).resolves.toBeNull()
    expect(compare).toHaveBeenCalledOnce()
    expect(update).toHaveBeenCalledOnce()
    expect(attempts.get("attempt-1")).toMatchObject({ pending: false, success: false })
  })

  test("confirmed limit audit row remains nonpending and never starts comparison", async () => {
    const { database, create, update, attempts } = createDatabase({ ipFailures: 10, emailPending: 10 })
    const compare = vi.fn(async () => true)
    await expect(authenticate(database, compare)).rejects.toBeInstanceOf(LoginRateLimitError)
    expect(compare).not.toHaveBeenCalled()
    expect(create).toHaveBeenCalledOnce()
    expect(update).not.toHaveBeenCalled()
    expect(attempts.get("attempt-1")).toMatchObject({ pending: false, success: false })
  })
})

describe("process-wide native comparison permits", () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] }))
  const permits = () => (globalThis as unknown as {
    [key: symbol]: { active: number; queue: unknown[] }
  })[Symbol.for("poker-rakeback.password-native-permits.v1")]
  afterEach(() => {
    expect(permits()).toEqual({ active: 0, queue: [] })
    expect(vi.getTimerCount()).toBe(0)
  })

  function workload(size: number) {
    const gates = Array.from({ length: size }, () => deferredComparison())
    const fixtures = Array.from({ length: size }, (_, id) => createDatabase({
      identities: [{ ...activeAdmin, email: `native-${id}@example.com` }],
    }))
    const starts: number[] = []
    const outcomes: Array<Promise<unknown[]>> = []
    let active = 0
    let maximum = 0
    const start = (id: number, authenticateAttempt = authenticatePasswordAttempt) => {
      const result = Promise.allSettled([authenticateAttempt({
        database: fixtures[id].database, email: `native-${id}@example.com`,
        ip: `203.0.113.${id + 1}`, password: "test-password", rejectIdentity: () => false,
        comparePassword: async () => {
          starts.push(id)
          active += 1
          maximum = Math.max(maximum, active)
          try { await gates[id].promise; return true }
          finally { active -= 1 }
        },
      })])
      outcomes.push(result)
      return result
    }
    const cleanup = async () => {
      for (const gate of gates) gate.release()
      await vi.advanceTimersByTimeAsync(0)
      await Promise.all(outcomes)
    }
    return { gates, fixtures, starts, outcomes, start, cleanup, maximum: () => maximum }
  }

  test("eight distinct-key native owners share a FIFO across module reloads and do not admit barging arrivals", async () => {
    const work = workload(11)
    try {
      for (let id = 0; id < 8; id += 1) work.start(id)
      await vi.advanceTimersByTimeAsync(0)
      expect(work.starts).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
      vi.resetModules()
      const reloaded = await import("./password-attempt")
      work.start(8, reloaded.authenticatePasswordAttempt)
      work.start(9)
      await vi.advanceTimersByTimeAsync(0)
      expect(permits().active).toBe(8)
      expect(permits().queue).toHaveLength(2)
      for (const id of [8, 9]) {
        expect(work.fixtures[id].transactionEnd).toHaveBeenCalledOnce()
        expect(work.fixtures[id].heldLocks.size).toBe(0)
        expect(work.fixtures[id].attempts.get("attempt-1")).toMatchObject({ pending: true, success: false })
      }
      work.gates[0].release()
      await work.outcomes[0]
      work.start(10) // This request arrives after the first owner has completed.
      await vi.advanceTimersByTimeAsync(0)
      expect(work.starts).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
      expect(permits().queue).toHaveLength(2)
      work.gates[8].release()
      await vi.advanceTimersByTimeAsync(0)
      expect(work.starts.at(-1)).toBe(9)
      work.gates[9].release()
      await vi.advanceTimersByTimeAsync(0)
      expect(work.starts.at(-1)).toBe(10)
      await work.cleanup()
      expect(work.maximum()).toBe(8)
      for (const outcome of work.outcomes) {
        expect(await outcome).toMatchObject([{ status: "fulfilled", value: { id: activeAdmin.id } }])
      }
      for (const fixture of work.fixtures) {
        expect(fixture.create).toHaveBeenCalledOnce()
        expect(fixture.update).toHaveBeenCalledOnce()
        expect(fixture.attempts.get("attempt-1")).toMatchObject({ pending: false, success: true })
      }
    } finally { await work.cleanup() }
  })

  test("expired unstarted work is released uncounted while timed-out native owners retain permits until actual settlement", async () => {
    const work = workload(10)
    try {
      for (let id = 0; id < 9; id += 1) work.start(id)
      await vi.advanceTimersByTimeAsync(0)
      expect(work.starts).toHaveLength(8)
      await vi.advanceTimersByTimeAsync(1_000)
      work.start(9)
      await vi.advanceTimersByTimeAsync(0)
      expect(permits().queue).toHaveLength(2)
      await vi.advanceTimersByTimeAsync(14_000)
      for (const outcome of work.outcomes.slice(0, 9)) {
        expect(await outcome).toMatchObject([{ status: "rejected", reason: { name: "LoginBusyError" } }])
      }
      expect(work.starts).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
      expect(permits().active).toBe(8)
      expect(permits().queue).toHaveLength(1)
      expect(work.fixtures[8].update).not.toHaveBeenCalled()
      expect(work.fixtures[8].remove).toHaveBeenCalledOnce()
      expect(work.fixtures[8].attempts.has("attempt-1")).toBe(false)
      work.gates[0].release()
      await vi.advanceTimersByTimeAsync(0)
      expect(work.starts).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 9])
      expect(permits().active).toBe(8)
      work.gates[9].release()
      await vi.advanceTimersByTimeAsync(0)
      expect(await work.outcomes[9]).toMatchObject([{ status: "fulfilled", value: { id: activeAdmin.id } }])
      await work.cleanup()
      expect(work.maximum()).toBe(8)
      // Started-but-late comparisons were really checked, so they stay counted.
      for (const fixture of work.fixtures.slice(0, 8)) {
        expect(fixture.create).toHaveBeenCalledOnce()
        expect(fixture.update).toHaveBeenCalledOnce()
        expect(fixture.remove).not.toHaveBeenCalled()
        expect(fixture.attempts.get("attempt-1")).toMatchObject({ pending: false, success: false })
      }
      expect(work.fixtures[8].attempts.has("attempt-1")).toBe(false)
    } finally { await work.cleanup() }
  })

  test("saturated permits never turn another user's permit timeouts into counted failures or a lockout", async () => {
    const work = workload(8)
    const state = { emailFailures: 0, ipFailures: 0, identities: [activeAdmin] }
    const victim = createDatabase(state)
    const compare = vi.fn(async () => true)
    try {
      for (let id = 0; id < 8; id += 1) work.start(id)
      await vi.advanceTimersByTimeAsync(0)
      expect(permits().active).toBe(8)
      for (let round = 0; round < 12; round += 1) {
        const outcome = Promise.allSettled([authenticate(victim.database, compare)])
        await vi.advanceTimersByTimeAsync(15_000)
        expect(await outcome).toEqual([{ status: "rejected", reason: expect.any(LoginBusyError) }])
        const counted = [...victim.attempts.values()].filter((row) => !row.pending && !row.success).length
        state.emailFailures = counted
        state.ipFailures = counted
        expect(counted).toBe(0)
      }
      expect(compare).not.toHaveBeenCalled()
      expect(victim.create).toHaveBeenCalledTimes(12)
      expect(victim.remove).toHaveBeenCalledTimes(12)
      expect(victim.update).not.toHaveBeenCalled()
      expect(victim.attempts.size).toBe(0)
      expect(permits().active).toBe(8)
      await work.cleanup()
      // Capacity is free again and the same email/IP still authenticates.
      await expect(authenticate(victim.database, compare)).resolves.toMatchObject({ id: activeAdmin.id })
    } finally { await work.cleanup() }
  })

  test("a granted permit rechecks the deadline before calling the native function", async () => {
    let now = 0
    vi.spyOn(performance, "now").mockImplementation(() => {
      if (permits().active > 0) now = 15_000
      return now
    })
    const fixture = createDatabase({ identities: [activeAdmin] })
    const compare = vi.fn(async () => true)
    await expect(authenticate(fixture.database, compare)).rejects.toBeInstanceOf(LoginBusyError)
    expect(compare).not.toHaveBeenCalled()
    expect(fixture.create).toHaveBeenCalledOnce()
    expect(fixture.update).not.toHaveBeenCalled()
    expect(fixture.remove).toHaveBeenCalledOnce()
    expect(fixture.attempts.has("attempt-1")).toBe(false)
  })

  test.each(["synchronous", "asynchronous"])("%s native rejection releases its permit and terminalizes exactly once", async (kind) => {
    const fixture = createDatabase({ identities: [activeAdmin] })
    const compare = vi.fn((): Promise<boolean> => {
      if (kind === "synchronous") throw new Error("native failure")
      return Promise.reject(new Error("native failure"))
    })
    await expect(authenticate(fixture.database, compare)).resolves.toBeNull()
    expect(compare).toHaveBeenCalledOnce()
    expect(fixture.create).toHaveBeenCalledOnce()
    expect(fixture.update).toHaveBeenCalledOnce()
    expect(fixture.attempts.get("attempt-1")).toMatchObject({ pending: false, success: false })
    expect(permits()).toEqual({ active: 0, queue: [] })
  })
})
