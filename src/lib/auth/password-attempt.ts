import { isIP } from "node:net"
import { CredentialsSignin } from "@auth/core/errors"
import type { Role } from "@/lib/types/role"
import { comparePassword as compareWithNativeBcrypt } from "./native-bcrypt"

const MAX_RECENT_FAILURES = 10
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

export class LoginRateLimitError extends CredentialsSignin {
  code = "login_rate_limited"
}

function validSingleIp(value: string | null | undefined): string | null {
  if (!value || value.length > MAX_IP_LENGTH || value.includes(",")) return null
  const normalized = value.trim().toLowerCase()
  return normalized && normalized.length <= MAX_IP_LENGTH && isIP(normalized)
    ? normalized
    : null
}

export function parseTrustedClientIp(request: Request | undefined): string {
  const cloudflareIp = validSingleIp(
    request?.headers.get("cf-connecting-ip"),
  )
  if (process.env.NODE_ENV === "production") {
    if (!cloudflareIp) throw new CredentialsSignin()
    return cloudflareIp
  }

  if (cloudflareIp) return cloudflareIp
  const firstForwarded = request?.headers
    .get("x-forwarded-for")
    ?.split(",", 1)[0]
  return validSingleIp(firstForwarded) ?? DEVELOPMENT_FALLBACK_CLIENT_IP
}

function toSessionIdentity(identity: LoginIdentity): SessionIdentity {
  if (identity.role === "shop_staff") {
    return {
      id: identity.id,
      email: identity.email,
      name: identity.name,
      role: identity.role,
      scopeId: identity.scopeId ?? undefined,
    }
  }

  return {
    id: identity.id,
    email: identity.email,
    name: identity.name,
    role: identity.role,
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

  const result = await database.$transaction<PasswordAttemptResult>(async (transaction) => {
    const lockKeys = [
      `login:email:${email}`,
      `login:ip:${clientIp}`,
    ].sort()

    for (const lockKey of lockKeys) {
      await transaction.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))
      `
    }

    const [counts] = await transaction.$queryRaw<
      Array<{ email_failures: number; ip_failures: number }>
    >`
      SELECT
        COUNT(*) FILTER (WHERE "email" = ${email})::int AS email_failures,
        COUNT(*) FILTER (WHERE "ip" = ${clientIp})::int AS ip_failures
      FROM "login_attempts"
      WHERE "success" = false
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

  if (result.kind === "locked") throw new LoginRateLimitError()
  return result.user
}
