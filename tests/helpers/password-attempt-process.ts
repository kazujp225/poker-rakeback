// Executed only by the isolated I07 test through an owned IPC child.
export type PasswordProcessEvent = {
  type: "ready" | "admission-ended" | "comparison-started" | "comparison-ended" | "result" | "barrier" | "stopped" | "harness-error"
  pid: number
  id?: number
  kind?: "reserved" | "busy" | "locked"
  counts?: { email_failures: number; ip_failures: number; email_pending: number; ip_pending: number } | null
  outcome?: "authenticated" | "invalid" | "busy" | "rate-limited" | "unexpected-error"
  identity?: { id: string; role: string } | null
}

function send(event: Omit<PasswordProcessEvent, "pid">) {
  if (process.connected && process.send) {
    try { process.send({ ...event, pid: process.pid }) } catch { /* Parent cleanup closed IPC. */ }
  }
}

async function main() {
  const connectionString = process.env.I07_TEST_DATABASE_URL
  if (!process.send || process.env.I07_PASSWORD_PROCESS_TEST !== "1" || process.env.NODE_ENV !== "test" ||
      !process.env.AUTH_SECRET || process.env.NODE_OPTIONS || !connectionString) {
    throw new Error("ISOLATED_IPC_TEST_REQUIRED")
  }
  const url = new URL(connectionString)
  if (!["postgresql:", "postgres:"].includes(url.protocol) ||
      !["127.0.0.1", "localhost"].includes(url.hostname) || url.port !== "5433" || url.username !== "poker" ||
      (url.search !== "" && url.search !== "?schema=public") || url.hash ||
      !/^poker_rakeback_i07_test_[a-z0-9_]+$/.test(url.pathname.slice(1))) {
    throw new Error("ISOLATED_LOCAL_DATABASE_REQUIRED")
  }
  const [{ authenticatePasswordAttempt }, { PrismaPg }, { PrismaClient }, { default: pg }] = await Promise.all([
    import("../../src/lib/auth/password-attempt"), import("@prisma/adapter-pg"),
    import("../../src/generated/prisma/client"), import("pg"),
  ])
  const pool = new pg.Pool({ connectionString, max: 2, connectionTimeoutMillis: 5_000 })
  const database = new PrismaClient({ adapter: new PrismaPg(pool, { disposeExternalPool: true }) })
  type AttemptDatabase = Parameters<typeof authenticatePasswordAttempt>[0]["database"]
  type AttemptTransaction = Parameters<Parameters<AttemptDatabase["$transaction"]>[0]>[0]
  const pending = new Map<number, Promise<void>>()
  const gates = new Map<number, (valid: boolean) => void>()
  const seen = new Set<number>()
  let stopping = false

  function observe(id: number): AttemptDatabase {
    return {
      async $transaction<T>(callback: (transaction: AttemptTransaction) => Promise<T>, options?: Parameters<AttemptDatabase["$transaction"]>[1]) {
        let counts: PasswordProcessEvent["counts"] = null
        const result = await database.$transaction(async (transaction) => callback({
          $queryRaw: async <Result>(strings: TemplateStringsArray, ...values: unknown[]) => {
            const rows = await transaction.$queryRaw<Result>(strings, ...values)
            if (strings.join("").includes("email_failures") && Array.isArray(rows)) {
              const row = rows[0] as NonNullable<PasswordProcessEvent["counts"]>
              counts = { email_failures: row.email_failures, ip_failures: row.ip_failures,
                email_pending: row.email_pending, ip_pending: row.ip_pending }
            }
            return rows
          },
          $executeRaw: (strings, ...values) => transaction.$executeRaw(strings, ...values),
          loginAttempt: transaction.loginAttempt,
        }), options)
        const kind = (result as { kind?: string } | null)?.kind
        if (kind === "reserved" || kind === "busy" || kind === "locked") {
          // This event is after the real transaction/COMMIT, not callback return.
          send({ type: "admission-ended", id, kind, counts })
        }
        return result
      },
    }
  }

  async function stop() {
    if (stopping) return
    stopping = true
    for (const release of gates.values()) release(false)
    gates.clear()
    await Promise.allSettled([...pending.values()])
    await database.$disconnect()
    send({ type: "stopped" })
    if (process.connected) process.disconnect()
  }
  const stopSafely = () => { void stop().catch(() => {
    send({ type: "harness-error" }); process.exitCode = 1
    if (process.connected) process.disconnect()
  }) }
  process.on("disconnect", stopSafely)
  process.on("message", (input: unknown) => {
    if (!input || typeof input !== "object") return send({ type: "harness-error" })
    const message = input as { type?: unknown; id?: unknown; email?: unknown; ip?: unknown }
    if (message.type === "stop") { stopSafely(); return }
    if (message.type === "barrier") { setImmediate(() => send({ type: "barrier" })); return }
    if (typeof message.id !== "number" || !Number.isInteger(message.id) || message.id < 0 || message.id >= 21) {
      return send({ type: "harness-error" })
    }
    const id = message.id
    if (message.type === "release") {
      const release = gates.get(id)
      if (!release) return send({ type: "harness-error" })
      gates.delete(id); release(true); return
    }
    if (message.type !== "start" || stopping || seen.has(id) ||
        message.email !== "two-process-success@example.com" || message.ip !== "203.0.113.107") {
      return send({ type: "harness-error" })
    }
    seen.add(id)
    const work = authenticatePasswordAttempt({
      database: observe(id), email: message.email, ip: message.ip, password: "test-only-password",
      rejectIdentity: () => false,
      comparePassword: async () => {
        if (stopping) return false
        try {
          return await new Promise<boolean>((resolve) => {
            gates.set(id, resolve)
            send({ type: "comparison-started", id })
          })
        } finally { send({ type: "comparison-ended", id }) }
      },
    }).then((identity) => send({ type: "result", id, outcome: identity ? "authenticated" : "invalid",
      identity: identity ? { id: identity.id, role: identity.role } : null }),
    (error: unknown) => send({ type: "result", id,
      outcome: error && typeof error === "object" && "code" in error && error.code === "login_rate_limited" ? "rate-limited"
        : error instanceof Error && error.name === "LoginBusyError" ? "busy" : "unexpected-error" }))
      .finally(() => pending.delete(id))
    pending.set(id, work)
  })
  send({ type: "ready" })
}

void main().catch(() => {
  send({ type: "harness-error" })
  process.exitCode = 1
  if (process.connected) process.disconnect()
})
