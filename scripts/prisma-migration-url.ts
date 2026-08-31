import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"])
const allowedQueryKeys = new Set([
  "connect_timeout",
  "schema",
  "sslaccept",
  "sslmode",
])
const supabaseDirectHost = /^db\.[a-z0-9-]+\.supabase\.co$/i
const supabaseSessionPoolerHost = /^[a-z0-9-]+\.pooler\.supabase\.com$/i
const supabaseSessionPoolerUser = /^postgres\.[a-z0-9-]+$/i

export const supabaseMigrationCaPath = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "config",
  "certs",
  "supabase-prod-ca-2021.crt",
)

type MigrationEnvironment = {
  DATABASE_URL?: string
  DIRECT_DATABASE_URL?: string
  NODE_ENV?: string
  RENDER?: string
}

function isProduction(environment: MigrationEnvironment) {
  return environment.NODE_ENV === "production" || Boolean(environment.RENDER)
}

function parseMigrationUrl(value: string) {
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    throw new Error("Migration database URL is invalid.")
  }

  if (!new Set(["postgres:", "postgresql:"]).has(parsed.protocol)) {
    throw new Error("Migration database URL must use PostgreSQL.")
  }
  if (!parsed.hostname || !parsed.pathname || parsed.pathname === "/") {
    throw new Error("Migration database URL must include a host and database.")
  }
  if (parsed.hash) {
    throw new Error("Migration database URL must not contain a fragment.")
  }

  const seenKeys = new Set<string>()
  for (const [rawKey] of parsed.searchParams) {
    const key = rawKey.toLowerCase()
    if (rawKey !== key || !allowedQueryKeys.has(key) || seenKeys.has(key)) {
      throw new Error("Migration database URL contains an unsafe query option.")
    }
    seenKeys.add(key)
  }

  return parsed
}

function validateQueryValues(parsed: URL, production: boolean) {
  const sslMode = parsed.searchParams.get("sslmode")
  const sslAccept = parsed.searchParams.get("sslaccept")
  if (production && (sslMode !== "require" || sslAccept !== "strict")) {
    throw new Error(
      "Production migration URL must require TLS with strict certificate validation.",
    )
  }

  const schema = parsed.searchParams.get("schema")
  if (schema !== null && schema !== "public") {
    throw new Error("Migration database URL must use the public schema.")
  }

  const connectTimeout = parsed.searchParams.get("connect_timeout")
  if (connectTimeout !== null) {
    const seconds = Number(connectTimeout)
    if (
      !/^[1-9]\d*$/.test(connectTimeout) ||
      !Number.isInteger(seconds) ||
      seconds > 30
    ) {
      throw new Error("Migration database URL has an invalid connect timeout.")
    }
  }
}

export function resolveMigrationDatabaseUrl(
  environment: MigrationEnvironment = process.env,
): string | undefined {
  const directUrl = environment.DIRECT_DATABASE_URL?.trim()
  const production = isProduction(environment)

  if (production && !directUrl) {
    throw new Error("DIRECT_DATABASE_URL is required for production migrations.")
  }

  if (directUrl) {
    const parsed = parseMigrationUrl(directUrl)
    validateQueryValues(parsed, production)
    if (production) {
      if (!parsed.username || !parsed.password) {
        throw new Error(
          "DIRECT_DATABASE_URL must include explicit migration credentials.",
        )
      }
      const directEndpoint = supabaseDirectHost.test(parsed.hostname)
      const sessionPooler =
        supabaseSessionPoolerHost.test(parsed.hostname) &&
        supabaseSessionPoolerUser.test(parsed.username)
      if ((!directEndpoint && !sessionPooler) || parsed.port !== "5432") {
        throw new Error(
          "DIRECT_DATABASE_URL must use a Supabase direct or session pooler endpoint on port 5432.",
        )
      }
    } else if (!localHosts.has(parsed.hostname)) {
      throw new Error("Local migrations may only use a local database URL.")
    }
    return directUrl
  }

  const databaseUrl = environment.DATABASE_URL?.trim()
  if (!databaseUrl) return undefined

  const parsed = parseMigrationUrl(databaseUrl)
  validateQueryValues(parsed, false)
  if (!localHosts.has(parsed.hostname)) {
    throw new Error(
      "DIRECT_DATABASE_URL is required; DATABASE_URL fallback is local-only.",
    )
  }
  return databaseUrl
}

export function resolvePrismaMigrationDatabaseUrl(
  environment: MigrationEnvironment = process.env,
): string | undefined {
  const databaseUrl = resolveMigrationDatabaseUrl(environment)
  if (!databaseUrl || !isProduction(environment)) return databaseUrl

  const parsed = new URL(databaseUrl)
  parsed.searchParams.set("sslcert", supabaseMigrationCaPath)
  return parsed.toString()
}
