import { createCredentialVersion } from "./credential-version"
import { isIP } from "node:net"
import { CredentialsSignin } from "@auth/core/errors"
import type { Role } from "@/lib/types/role"
import { comparePassword as compareWithNativeBcrypt } from "./native-bcrypt"

const MAX_RECENT_FAILURES = 10
const MAX_LOCK_WAIT_MS = 15_000
const MAX_LOCK_RETRY_DELAY_MS = 250
const MAX_EMAIL_LENGTH = 320
const MAX_IP_LENGTH = 45
const DEVELOPMENT_FALLBACK_CLIENT_IP = "127.0.0.1"
const DUMMY_BCRYPT_HASH =
  "$2b$12$.0XfWKkKleTE7521DLdgru5rhApNkxRrAe3.acvgQyzdqMob8F8Ce"

type LoginIdentity = {
  id: string
  email: string
  name: string
  role: Role
  scopeId: string | null
  passwordHash: string
  status: string
}

type SessionIdentity = {
  credentialVersion: string
  id: string
  email: string
  name: string
  role: Role
  scopeId?: string
}

type QueryTransaction = {
  $queryRaw<T>(strings: TemplateStringsArray, ...values: unknown[]): Promise<T>
  $executeRaw(strings: TemplateStringsArray, ...values: unknown[]): Promise<number>
  loginAttempt: {
    create(args: {
      data: { email: string; ip: string | null; success: boolean }
      select: { id: true }
    }): Promise<{ id: string }>
    update(args: {
      where: { id: string }
      data: { success: boolean }
    }): Promise<unknown>
  }
}

type PasswordAttemptDatabase = {
  $transaction<T>(callback: (transaction: QueryTransaction) => Promise<T>): Promise<T>
}

type PasswordAttemptResult =
  | { kind: "complete"; user: SessionIdentity | null }
  | { kind: "locked" }
  | { kind: "busy" }

export class LoginRateLimitError extends CredentialsSignin {
  code = "login_rate_limited"
}

export class LoginBusyError extends Error {
  constructor() {
    super("Login verification is temporarily busy")
    this.name = "LoginBusyError"
  }
}

type LocalLockWaiter = { grant: () => boolean }
const LOCAL_LOCK_QUEUES = Symbol.for("poker-rakeback.password-lock-queues.v1")
const globalForPasswordLocks = globalThis as unknown as {
  [key: symbol]: Map<string, LocalLockWaiter[]> | undefined
}
const localLockQueues = globalForPasswordLocks[LOCAL_LOCK_QUEUES] ??= new Map<string, LocalLockWaiter[]>()

function advanceLocalLockQueue(key: string, queue: LocalLockWaiter[]) {
  // Reserve the next owner synchronously, before resolving its promise.
  while (queue.length > 0 && !queue[0].grant()) queue.shift()
  if (queue.length === 0 && localLockQueues.get(key) === queue) {
    localLockQueues.delete(key)
  }
}

function acquireLocalLock(key: string, deadline: number): Promise<() => void> {
  return new Promise((resolve, reject) => {
    const queue = localLockQueues.get(key) ?? []
    localLockQueues.set(key, queue)
    let state: "waiting" | "held" | "removed" = "waiting"
    let timer: ReturnType<typeof setTimeout> | undefined
    const remove = () => {
      const position = queue.indexOf(waiter)
      if (position < 0) return
      queue.splice(position, 1)
      if (position === 0) advanceLocalLockQueue(key, queue)
    }
    const release = () => {
      if (state !== "held") return
      state = "removed"
      remove()
    }
    const expire = () => {
      if (state !== "waiting") return
      state = "removed"
      clearTimeout(timer)
      remove()
      reject(new LoginBusyError())
    }
    const waiter: LocalLockWaiter = {
      grant: () => {
        if (state !== "waiting") return state === "held"
        clearTimeout(timer)
        if (performance.now() >= deadline) {
          state = "removed"
          reject(new LoginBusyError())
          return false
        }
        state = "held"
        resolve(release)
        return true
      },
    }
    queue.push(waiter)
    if (queue.length === 1) {
      advanceLocalLockQueue(key, queue)
    } else {
      const remainingMs = deadline - performance.now()
      if (remainingMs <= 0) expire()
      else timer = setTimeout(expire, remainingMs)
    }
  })
}

function validSingleIp(value: string | null | undefined): string | null {
  if (!value || value.length > MAX_IP_LENGTH || value.includes(",")) return null
  const normalized = value.trim().toLowerCase()
  return normalized && normalized.length <= MAX_IP_LENGTH && isIP(normalized)
    ? normalized
    : null
}

export function parseTrustedClientIp(request: Request | undefined): string {
  // Cloudflare 配下ならこのヘッダが最も確実。
  const cloudflareIp = validSingleIp(request?.headers.get("cf-connecting-ip"))
  if (cloudflareIp) return cloudflareIp

  // Cloudflare を経由しない構成（本番の Render など）では x-forwarded-for を使う。
  // クライアントが偽装した値は必ず前方に積まれ、直前の信頼できるプロキシが
  // 実際に観測したアドレスを末尾へ追記するため、末尾のエントリだけを採用する。
  // 単一値で置き換える実装のプロキシでも、末尾＝唯一の値となり同じ結果になる。
  const forwardedChain = request?.headers.get("x-forwarded-for")
  if (forwardedChain) {
    const parts = forwardedChain.split(",")
    const lastForwarded = validSingleIp(parts[parts.length - 1]?.trim())
    if (lastForwarded) return lastForwarded
  }

  const realIp = validSingleIp(request?.headers.get("x-real-ip"))
  if (realIp) return realIp

  // プロキシ由来のヘッダが1つも無い＝想定外の構成。本番では fail closed のままにする。
  if (process.env.NODE_ENV === "production") throw new CredentialsSignin()
  return DEVELOPMENT_FALLBACK_CLIENT_IP
}

function toSessionIdentity(identity: LoginIdentity): SessionIdentity {
  if (identity.role === "shop_staff") {
    return {
      id: identity.id,
      email: identity.email,
      name: identity.name,
      role: identity.role,
      scopeId: identity.scopeId ?? undefined,
      credentialVersion: createCredentialVersion(identity),
    }
  }

  return {
    id: identity.id,
    email: identity.email,
    name: identity.name,
    role: identity.role,
    credentialVersion: createCredentialVersion(identity),
  }
}

export async function authenticatePasswordAttempt({
  database,
  email,
  password,
  ip,
  rejectIdentity,
  comparePassword = compareWithNativeBcrypt,
}: {
  database: PasswordAttemptDatabase
  email: string
  password: string
  ip: string | null
  rejectIdentity: (identity: LoginIdentity) => boolean
  comparePassword?: (password: string, hash: string) => Promise<boolean>
}): Promise<SessionIdentity | null> {
  if (
    !email ||
    email.length > MAX_EMAIL_LENGTH ||
    email !== email.trim().toLowerCase()
  ) {
    throw new Error("Normalized login email is required")
  }
  const clientIp = ip
  if (!clientIp || clientIp.length > MAX_IP_LENGTH || isIP(clientIp) === 0) {
    throw new Error("Trusted login IP is invalid")
  }

  const lockDeadline = performance.now() + MAX_LOCK_WAIT_MS
  const lockKeys = [
    `login:email:${email}`,
    `login:ip:${clientIp}`,
  ].sort()
  const tryAttempt = () => database.$transaction<PasswordAttemptResult>(async (transaction) => {
    if (performance.now() >= lockDeadline) return { kind: "busy" }

    for (const lockKey of lockKeys) {
      const [lock] = await transaction.$queryRaw<Array<{ acquired: boolean }>>`
        SELECT pg_try_advisory_xact_lock(hashtextextended(${lockKey}, 0)) AS acquired
      `
      if (!lock || typeof lock.acquired !== "boolean") {
        throw new Error("Login lock query returned no boolean")
      }
      // Returning ends this transaction and releases any previously acquired key.
      if (!lock.acquired) return { kind: "busy" }
    }
    if (performance.now() >= lockDeadline) return { kind: "busy" }

    const [counts] = await transaction.$queryRaw<
      Array<{ email_failures: number; ip_failures: number; email_pending: number; ip_pending: number }>
    >`
      SELECT
        COUNT(*) FILTER (WHERE "email" = ${email} AND "success" = false AND "pending" = false)::int AS email_failures,
        COUNT(*) FILTER (WHERE "ip" = ${clientIp} AND "success" = false AND "pending" = false)::int AS ip_failures,
        COUNT(*) FILTER (WHERE "email" = ${email} AND "pending" = true)::int AS email_pending,
        COUNT(*) FILTER (WHERE "ip" = ${clientIp} AND "pending" = true)::int AS ip_pending
      FROM "login_attempts"
      WHERE ("success" = false OR "pending" = true)
        AND "createdAt" > NOW() - INTERVAL '15 minutes'
        AND (
          "email" = ${email}
          OR "ip" = ${clientIp}
        )
    `
    if (!counts) throw new Error("Login attempt count returned no row")

    const locked =
      Number(counts.email_failures) >= MAX_RECENT_FAILURES ||
      Number(counts.ip_failures) >= MAX_RECENT_FAILURES
    // Compatibility stage: pending work is capacity, not a confirmed failure.
    // This version still holds both keys through bcrypt and never creates pending rows.
    if (!locked && (
      Number(counts.email_failures) + Number(counts.email_pending) >= MAX_RECENT_FAILURES ||
      Number(counts.ip_failures) + Number(counts.ip_pending) >= MAX_RECENT_FAILURES
    )) return { kind: "busy" }

    const attempt = await transaction.loginAttempt.create({
      data: { email, ip: clientIp, success: false },
      select: { id: true },
    })
    if (locked) return { kind: "locked" }

    const identities = await transaction.$queryRaw<LoginIdentity[]>`
      SELECT "id", "email", "name", "role", "scopeId", "passwordHash", "status"
      FROM (
        SELECT
          "id",
          "email",
          "name",
          'admin'::text AS "role",
          NULL::text AS "scopeId",
          "passwordHash",
          "status"
        FROM "admins"
        WHERE "email" = ${email}
        UNION ALL
        SELECT
          "id",
          "email",
          "name",
          'shop_staff'::text AS "role",
          "roomId" AS "scopeId",
          "passwordHash",
          "status"
        FROM "shop_staffs"
        WHERE "email" = ${email}
        UNION ALL
        SELECT
          "id",
          "email",
          "screenName" AS "name",
          'player'::text AS "role",
          NULL::text AS "scopeId",
          "passwordHash",
          "status"
        FROM "players"
        WHERE "email" = ${email}
          -- 管理者作成の代行型プレイヤーはログイン不可（パスワード未設定）。
          AND "accountType" = 'self'
          AND "passwordHash" IS NOT NULL
      ) AS identities
      LIMIT 2
    `

    const candidate = identities.length === 1 ? identities[0] : undefined
    const eligible = Boolean(
      candidate &&
        candidate.status === "active" &&
        !rejectIdentity(candidate),
    )
    let valid = false
    try {
      valid = await comparePassword(
        password,
        eligible && candidate ? candidate.passwordHash : DUMMY_BCRYPT_HASH,
      )
    } catch {
      valid = false
    }

    if (!eligible || !candidate || !valid) {
      return { kind: "complete", user: null }
    }

    await transaction.loginAttempt.update({
      where: { id: attempt.id },
      data: { success: true },
    })
    return { kind: "complete", user: toSessionIdentity(candidate) }
  })

  const releaseLocalLocks: Array<() => void> = []
  try {
    for (const key of lockKeys) {
      releaseLocalLocks.push(await acquireLocalLock(key, lockDeadline))
    }
    let retryDelayMs = 25
    while (true) {
      if (performance.now() >= lockDeadline) throw new LoginBusyError()
      const result = await tryAttempt()
      if (result.kind !== "busy") {
        if (result.kind === "locked") throw new LoginRateLimitError()
        return result.user
      }

      const remainingMs = lockDeadline - performance.now()
      if (remainingMs <= 0) throw new LoginBusyError()
      // Wait without a transaction or pool connection; busy retries are not failures.
      const jitteredDelayMs = Math.ceil(retryDelayMs * (0.5 + Math.random() / 2))
      await new Promise((resolve) => setTimeout(resolve, Math.min(remainingMs, jitteredDelayMs)))
      retryDelayMs = Math.min(retryDelayMs * 2, MAX_LOCK_RETRY_DELAY_MS)
    }
  } finally {
    for (const release of releaseLocalLocks.reverse()) release()
  }
}
