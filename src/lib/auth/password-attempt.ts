import { createCredentialVersion } from "./credential-version"
import { isIP } from "node:net"
import { CredentialsSignin } from "@auth/core/errors"
import type { Role } from "@/lib/types/role"
import { comparePassword as compareWithNativeBcrypt } from "./native-bcrypt"

const MAX_RECENT_FAILURES = 10
const MAX_LOCK_WAIT_MS = 15_000
const MAX_LOCK_RETRY_DELAY_MS = 250
const MAX_FAILURE_FINALIZE_MS = 5_000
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
      data: { email: string; ip: string | null; success: boolean; pending: boolean }
      select: { id: true }
    }): Promise<{ id: string }>
    updateMany(args: {
      where: { id: string; success: false; pending: true }
      data: { success: boolean; pending: false }
    }): Promise<{ count: number }>
    deleteMany(args: {
      where: { id: string; success: false; pending: true }
    }): Promise<{ count: number }>
  }
}

type PasswordAttemptDatabase = {
  $transaction<T>(
    callback: (transaction: QueryTransaction) => Promise<T>,
    options?: { maxWait: number; timeout: number },
  ): Promise<T>
}

type PasswordAttemptResult =
  | { kind: "reserved"; id: string; candidate: LoginIdentity | undefined; eligible: boolean }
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

type NativePermitWaiter = { grant: () => boolean }
const MAX_NATIVE_COMPARISONS = 8
const NATIVE_PERMITS = Symbol.for("poker-rakeback.password-native-permits.v1")
const globalForNativePermits = globalThis as unknown as {
  [key: symbol]: { active: number; queue: NativePermitWaiter[] } | undefined
}
const nativePermits = globalForNativePermits[NATIVE_PERMITS] ??= { active: 0, queue: [] }

function advanceNativePermits() {
  while (nativePermits.active < MAX_NATIVE_COMPARISONS && nativePermits.queue.length > 0) {
    nativePermits.queue.shift()!.grant()
  }
}

function acquireNativePermit(deadline: number): Promise<() => void> {
  return new Promise((resolve, reject) => {
    let state: "waiting" | "held" | "removed" = "waiting"
    let timer: ReturnType<typeof setTimeout> | undefined
    const release = () => {
      if (state !== "held") return
      state = "removed"
      nativePermits.active -= 1
      // Reserve queued ownership synchronously, so new arrivals cannot barge.
      advanceNativePermits()
    }
    const waiter: NativePermitWaiter = {
      grant: () => {
        if (state !== "waiting") return false
        clearTimeout(timer)
        if (performance.now() >= deadline) {
          state = "removed"
          reject(new LoginBusyError())
          return false
        }
        state = "held"
        nativePermits.active += 1
        resolve(release)
        return true
      },
    }
    const expire = () => {
      if (state !== "waiting") return
      state = "removed"
      const index = nativePermits.queue.indexOf(waiter)
      if (index >= 0) nativePermits.queue.splice(index, 1)
      clearTimeout(timer)
      reject(new LoginBusyError())
      advanceNativePermits()
    }
    // Enqueue before handing off the admission keys, but await outside them.
    nativePermits.queue.push(waiter)
    advanceNativePermits()
    if (state === "waiting") {
      const remaining = deadline - performance.now()
      if (remaining <= 0) expire()
      else timer = setTimeout(expire, remaining)
    }
  })
}

// "waiting" -> "started" (here) or "abandoned" (comparisonBeforeDeadline).
// Both transitions are synchronous check-and-set steps on one JS thread, so
// exactly one wins: an abandoned (uncounted) reservation can never be compared.
type ComparisonProgress = { state: "waiting" | "started" | "abandoned" }

async function compareWithNativePermit(
  compare: () => Promise<boolean>,
  deadline: number,
  progress: ComparisonProgress,
) {
  const release = await acquireNativePermit(deadline)
  try {
    if (progress.state !== "waiting" || performance.now() >= deadline) throw new LoginBusyError()
    progress.state = "started"
    return await compare()
  } finally {
    // The native operation is not cancellable. An outer authentication timeout
    // must not return its permit while that actual operation is still running.
    release()
  }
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

function findLoginIdentities(transaction: QueryTransaction, email: string) {
  return transaction.$queryRaw<LoginIdentity[]>`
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
}

// Split the remaining budget between pool admission and transaction execution.
// No transaction receives a fresh success deadline after queueing or comparison.
function transactionOptions(deadline: number) {
  const remaining = Math.floor(deadline - performance.now())
  if (remaining < 2) throw new LoginBusyError()
  const maxWait = Math.min(5_000, Math.floor(remaining / 2))
  return { maxWait, timeout: remaining - maxWait }
}

async function comparisonBeforeDeadline(
  comparison: Promise<boolean>,
  progress: ComparisonProgress,
  deadline: number,
) {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const result = performance.now() >= deadline
      ? { expired: true, valid: false }
      : await Promise.race([
        comparison.then((valid) => ({ expired: false, valid })),
        new Promise<{ expired: boolean; valid: boolean }>((resolve) => {
          timer = setTimeout(() => resolve({ expired: true, valid: false }), deadline - performance.now())
        }),
      ])
    // The race settles without a started comparison only on timeout or permit
    // expiry. Claim "abandoned" in this same synchronous step (see above), so a
    // permit granted in a later microtask cannot start compare() anymore.
    if (progress.state === "waiting") {
      progress.state = "abandoned"
      return { started: false, expired: true, valid: false }
    }
    return performance.now() >= deadline ? { started: true, expired: true, valid: false } : { started: true, ...result }
  } finally {
    clearTimeout(timer)
  }
}

async function finalizeFailure(database: PasswordAttemptDatabase, id: string) {
  // Failure persistence has a separate bounded cleanup budget. It cannot grant
  // a session or turn an already committed success back into counted failure.
  const deadline = performance.now() + MAX_FAILURE_FINALIZE_MS
  await database.$transaction(async (transaction) => {
    if (performance.now() >= deadline) throw new LoginBusyError()
    const result = await transaction.loginAttempt.updateMany({
      where: { id, pending: true, success: false },
      data: { pending: false, success: false },
    })
    if (result.count !== 1) throw new Error("Login failure finalization did not update one pending attempt")
  }, transactionOptions(deadline))
}

async function releaseReservation(database: PasswordAttemptDatabase, id: string) {
  // The password was never checked: drop the capacity reservation without
  // counting it, so global permit saturation cannot lock out other users.
  const deadline = performance.now() + MAX_FAILURE_FINALIZE_MS
  await database.$transaction(async (transaction) => {
    if (performance.now() >= deadline) throw new LoginBusyError()
    const result = await transaction.loginAttempt.deleteMany({
      where: { id, pending: true, success: false },
    })
    if (result.count !== 1) throw new Error("Login reservation release did not delete one pending attempt")
  }, transactionOptions(deadline))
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
  // One success deadline covers admission, comparison and committed finalization.
  const lockDeadline = performance.now() + MAX_LOCK_WAIT_MS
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
    // Pending work consumes capacity without becoming a confirmed failure.
    if (!locked && (
      Number(counts.email_failures) + Number(counts.email_pending) >= MAX_RECENT_FAILURES ||
      Number(counts.ip_failures) + Number(counts.ip_pending) >= MAX_RECENT_FAILURES
    )) return { kind: "busy" }

    const attempt = await transaction.loginAttempt.create({
      data: { email, ip: clientIp, success: false, pending: !locked },
      select: { id: true },
    })
    if (locked) return { kind: "locked" }

    const identities = await findLoginIdentities(transaction, email)
    const candidate = identities.length === 1 ? identities[0] : undefined
    const eligible = Boolean(
      candidate &&
        candidate.status === "active" &&
        !rejectIdentity(candidate),
    )
    return { kind: "reserved", id: attempt.id, candidate, eligible }
  }, transactionOptions(lockDeadline))

  const releaseLocalLocks: Array<() => void> = []
  let reserved: Extract<PasswordAttemptResult, { kind: "reserved" }> | undefined
  let comparison: Promise<boolean> | undefined
  const progress: ComparisonProgress = { state: "waiting" }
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
        reserved = result
        if (performance.now() < lockDeadline) {
          // Register in the process FIFO before releasing admission keys.
          // Permit waiting holds neither those keys nor a database connection.
          comparison = compareWithNativePermit(() => comparePassword(
            password,
            result.eligible && result.candidate ? result.candidate.passwordHash : DUMMY_BCRYPT_HASH,
          ), lockDeadline, progress).catch(() => false)
        }
        break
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

  if (!reserved) throw new Error("Login reservation was not confirmed")
  if (!comparison) {
    await releaseReservation(database, reserved.id)
    throw new LoginBusyError()
  }
  const verified = await comparisonBeforeDeadline(comparison, progress, lockDeadline)
  if (!verified.started) {
    await releaseReservation(database, reserved.id)
    throw new LoginBusyError()
  }
  if (verified.expired || !verified.valid || !reserved.eligible || !reserved.candidate) {
    await finalizeFailure(database, reserved.id)
    if (verified.expired) throw new LoginBusyError()
    return null
  }

  const candidate = reserved.candidate
  const attemptId = reserved.id
  if (performance.now() >= lockDeadline) {
    await finalizeFailure(database, attemptId)
    throw new LoginBusyError()
  }
  let finalizationOptions: ReturnType<typeof transactionOptions>
  try {
    finalizationOptions = transactionOptions(lockDeadline)
  } catch (error) {
    // No success transaction was called. A locally exhausted budget can safely
    // terminalize the known reservation, unlike an uncertain database commit.
    await finalizeFailure(database, attemptId)
    throw error
  }
  const finalized = await database.$transaction(async (transaction) => {
    if (performance.now() >= lockDeadline) return { expired: true, user: null }
    const identities = await findLoginIdentities(transaction, email)
    const current = identities.length === 1 ? identities[0] : undefined
    const valid = Boolean(current && current.status === "active" && !rejectIdentity(current) &&
      current.id === candidate.id && current.email === candidate.email &&
      current.role === candidate.role && current.scopeId === candidate.scopeId &&
      current.passwordHash === candidate.passwordHash)
    if (performance.now() >= lockDeadline) return { expired: true, user: null }
    const result = await transaction.loginAttempt.updateMany({
      where: { id: attemptId, pending: true, success: false },
      data: { pending: false, success: valid },
    })
    if (result.count !== 1) throw new Error("Login finalization did not update one pending attempt")
    return { expired: false, user: valid && current ? toSessionIdentity(current) : null }
  }, finalizationOptions)
  if (finalized.expired) {
    await finalizeFailure(database, attemptId)
    throw new LoginBusyError()
  }
  // A late or uncertain commit may already have finalized the row. Deny a late
  // session without rewriting that terminal state or creating another attempt.
  if (performance.now() >= lockDeadline) throw new LoginBusyError()
  return finalized.user
}
