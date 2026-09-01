import { createHmac } from "node:crypto"
import { isIP } from "node:net"
import { db } from "@/lib/db"

export const UPLOAD_RATE_LIMIT = 10
export const UPLOAD_RATE_WINDOW_MS = 10 * 60 * 1000
export const INVALID_UPLOAD_IP_MESSAGE = "接続元を確認できません"
export const UPLOAD_RATE_LIMIT_MESSAGE =
  "アップロード回数が多すぎます。しばらくしてからお試しください"
export const UPLOAD_RATE_LIMIT_UNAVAILABLE_MESSAGE =
  "アップロードを処理できません"

const CLEANUP_LIMIT = 100
const MAX_TRANSACTION_ATTEMPTS = 3

type UploadActor = {
  role: string
  id: string
}

type RateLimitKey = {
  keyHash: string
  scope: "actor" | "ip"
}

type RateLimitRow = {
  attemptCount: number
  expiresAt: Date
  databaseNow: Date
}

export class UploadRateLimitError extends Error {
  constructor(
    readonly status: 400 | 429 | 500,
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message)
    this.name = "UploadRateLimitError"
  }
}

function getPepper(): string {
  const value = process.env.AUTH_SECRET?.trim() || process.env.NEXTAUTH_SECRET?.trim()
  if (!value) {
    throw new UploadRateLimitError(
      500,
      UPLOAD_RATE_LIMIT_UNAVAILABLE_MESSAGE,
    )
  }
  return value
}

function hashKey(
  pepper: string,
  scope: RateLimitKey["scope"],
  value: string,
): string {
  return createHmac("sha256", pepper)
    .update(`upload-rate-limit:v1:${scope}:${value}`)
    .digest("hex")
}

function validSingleIp(value: string | null): string | null {
  if (!value || value.includes(",")) return null
  const normalized = value.trim()
  return isIP(normalized) ? normalized : null
}

export function resolveTrustedUploadIp(request: Request): string {
  // Cloudflare 配下ならこのヘッダが最も確実。
  const cloudflareIp = validSingleIp(request.headers.get("cf-connecting-ip"))
  if (cloudflareIp) return cloudflareIp

  // Cloudflare を経由しない構成（本番の Render など）では x-forwarded-for を使う。
  // クライアントが偽装した値は必ず前方に積まれ、直前の信頼できるプロキシが
  // 実際に観測したアドレスを末尾へ追記するため、末尾のエントリだけを採用する。
  // src/lib/auth/password-attempt.ts の parseTrustedClientIp と同じ判定にそろえる。
  const forwardedChain = request.headers.get("x-forwarded-for")
  if (forwardedChain) {
    const parts = forwardedChain.split(",")
    const lastForwarded = validSingleIp(parts[parts.length - 1]?.trim())
    if (lastForwarded) return lastForwarded
  }

  const realIp = validSingleIp(request.headers.get("x-real-ip"))
  if (realIp) return realIp

  // プロキシ由来のヘッダが1つも無い＝想定外の構成。本番では fail closed のままにする。
  if (process.env.NODE_ENV === "production") {
    throw new UploadRateLimitError(400, INVALID_UPLOAD_IP_MESSAGE)
  }
  return "127.0.0.1"
}

function retryAfterSeconds(expiresAt: Date, now: Date): number {
  const seconds = Math.ceil((expiresAt.getTime() - now.getTime()) / 1000)
  return Math.max(1, Math.min(UPLOAD_RATE_WINDOW_MS / 1000, seconds))
}

async function cleanupExpiredRows(): Promise<void> {
  try {
    await db.$executeRaw`
      WITH expired AS (
        SELECT "keyHash"
        FROM "upload_rate_limits"
        WHERE "expiresAt" <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
        ORDER BY "expiresAt" ASC
        LIMIT ${CLEANUP_LIMIT}
        FOR UPDATE SKIP LOCKED
      )
      DELETE FROM "upload_rate_limits" AS limits
      USING expired
      WHERE limits."keyHash" = expired."keyHash"
        AND limits."expiresAt" <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
    `
  } catch {
    console.warn("Upload rate-limit cleanup failed")
  }
}

function isRetryableTransactionError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2034"
  )
}

async function consumeRateLimitKeys(keys: RateLimitKey[]): Promise<void> {
  await db.$transaction(async (tx) => {
    const results: RateLimitRow[] = []
    for (const key of keys) {
      const rows = await tx.$queryRaw<RateLimitRow[]>`
        INSERT INTO "upload_rate_limits" (
          "keyHash",
          "scope",
          "windowStartedAt",
          "attemptCount",
          "expiresAt",
          "updatedAt"
        )
        VALUES (
          ${key.keyHash},
          ${key.scope},
          (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'),
          1,
          (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
            + (${UPLOAD_RATE_WINDOW_MS} * INTERVAL '1 millisecond'),
          (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
        )
        ON CONFLICT ("keyHash") DO UPDATE SET
          "scope" = EXCLUDED."scope",
          "windowStartedAt" = CASE
            WHEN "upload_rate_limits"."expiresAt"
              <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
              THEN EXCLUDED."windowStartedAt"
            ELSE "upload_rate_limits"."windowStartedAt"
          END,
          "attemptCount" = CASE
            WHEN "upload_rate_limits"."expiresAt"
              <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') THEN 1
            ELSE "upload_rate_limits"."attemptCount" + 1
          END,
          "expiresAt" = CASE
            WHEN "upload_rate_limits"."expiresAt"
              <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
              THEN EXCLUDED."expiresAt"
            ELSE "upload_rate_limits"."expiresAt"
          END,
          "updatedAt" = EXCLUDED."updatedAt"
        RETURNING
          "attemptCount",
          "expiresAt",
          (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') AS "databaseNow"
      `
      const row = rows[0]
      if (!row) throw new Error("Upload rate-limit row was not returned")
      results.push(row)
    }

    const limitedRows = results.filter(
      (row) => row.attemptCount > UPLOAD_RATE_LIMIT,
    )
    if (limitedRows.length > 0) {
      const latestExpiry = limitedRows.reduce(
        (latest, row) => row.expiresAt > latest ? row.expiresAt : latest,
        limitedRows[0].expiresAt,
      )
      const databaseNow = limitedRows[0].databaseNow
      throw new UploadRateLimitError(
        429,
        UPLOAD_RATE_LIMIT_MESSAGE,
        retryAfterSeconds(latestExpiry, databaseNow),
      )
    }
  })
}

export async function enforceUploadRateLimit(
  actor: UploadActor,
  request: Request,
): Promise<void> {
  const pepper = getPepper()
  const ip = resolveTrustedUploadIp(request)
  const keys: RateLimitKey[] = [
    {
      keyHash: hashKey(pepper, "actor", `${actor.role}:${actor.id}`),
      scope: "actor",
    },
    { keyHash: hashKey(pepper, "ip", ip), scope: "ip" },
  ]
  keys.sort((left, right) =>
    left.keyHash < right.keyHash ? -1 : left.keyHash > right.keyHash ? 1 : 0,
  )

  for (let attempt = 1; attempt <= MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
    try {
      await consumeRateLimitKeys(keys)
      await cleanupExpiredRows()
      return
    } catch (error) {
      if (error instanceof UploadRateLimitError) throw error
      if (isRetryableTransactionError(error) && attempt < MAX_TRANSACTION_ATTEMPTS) {
        continue
      }
      throw new UploadRateLimitError(
        500,
        UPLOAD_RATE_LIMIT_UNAVAILABLE_MESSAGE,
      )
    }
  }
}
