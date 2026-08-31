import { createHash, randomUUID } from "node:crypto"
import { execFileSync } from "node:child_process"
import { constants as fsConstants } from "node:fs"
import { access, chmod, link, lstat, open, readFile, realpath, unlink } from "node:fs/promises"
import path from "node:path"
import { domainToASCII } from "node:url"

export const QA_MANIFEST_VERSION = 1 as const
export const QA_EMAIL_DOMAIN = "qa.poker-banana.test"
export const QA_RUN_ID_PATTERN = /^[a-z0-9]{8,20}$/

export const QA_ENTITY_NAMES = [
  "admin",
  "shopStaff",
  "player",
  "contentItem",
  "campaign",
  "pointRule",
  "promoApplication",
  "shopApproval",
  "kycVerification",
  "session",
  "sessionEvent",
  "pointLedgerEntry",
  "unapprovedPointAllocation",
  "playerAvailability",
  "favoritePromotion",
  "exchangeMenu",
  "pointExchangeRequest",
  "storeProduct",
  "paymentQrToken",
  "paymentCodeRateLimit",
  "pointPurchase",
  "playerCard",
] as const

export type QaEntityName = (typeof QA_ENTITY_NAMES)[number]
export type QaEntityIds = Record<QaEntityName, string[]>
export type QaEntityCounts = Record<QaEntityName, number>

export type QaManifest = {
  version: typeof QA_MANIFEST_VERSION
  runId: string
  databaseFingerprint: string
  createdAt: string
  entities: QaEntityIds
  counts: QaEntityCounts
}

export type DatabaseIdentity = {
  hostname: string
  port: string
  databaseName: string
  normalized: string
  fingerprint: string
}

export type ValidatedQaEnvironment = {
  databaseUrl: string
  runId: string
  expectedFingerprint: string
  manifestPath: string
  roomId?: string
  database: DatabaseIdentity
}

export type ValidatedQaIdentityEnvironment = Pick<
  ValidatedQaEnvironment,
  "databaseUrl" | "runId" | "expectedFingerprint" | "database"
>

export class QaSafetyError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "QaSafetyError"
  }
}

function requireEnvironmentValue(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]?.trim()
  if (!value) throw new QaSafetyError(`${name} is required`)
  return value
}

export function parseDatabaseIdentity(databaseUrl: string): DatabaseIdentity {
  let parsed: URL
  try {
    parsed = new URL(databaseUrl)
  } catch {
    throw new QaSafetyError("DATABASE_URL is not a valid PostgreSQL URL")
  }

  if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") {
    throw new QaSafetyError("DATABASE_URL must use the PostgreSQL protocol")
  }
  if (parsed.searchParams.has("host") || parsed.searchParams.has("hostaddr") || parsed.searchParams.has("port")) {
    throw new QaSafetyError("DATABASE_URL endpoint query overrides are not allowed")
  }

  let hostname: string
  try {
    hostname = domainToASCII(decodeURIComponent(parsed.hostname)).toLowerCase().replace(/\.+$/, "")
  } catch {
    throw new QaSafetyError("DATABASE_URL contains an invalid hostname")
  }
  if (!hostname) throw new QaSafetyError("DATABASE_URL must include a hostname")

  const port = parsed.port || "5432"

  let databaseName: string
  try {
    databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ""))
  } catch {
    throw new QaSafetyError("DATABASE_URL contains an invalid database name")
  }
  if (!databaseName) throw new QaSafetyError("DATABASE_URL must include a database name")

  const normalized = `${hostname}:${port}/${databaseName}`
  const fingerprint = createHash("sha256").update(normalized).digest("hex")
  return { hostname, port, databaseName, normalized, fingerprint }
}

export function computeDatabaseFingerprint(databaseUrl: string): string {
  return parseDatabaseIdentity(databaseUrl).fingerprint
}

export function assertNotProduction(
  databaseUrl: string,
  productionDbFingerprints = process.env.PRODUCTION_DB_FINGERPRINTS,
  runtimePgPort = process.env.PGPORT,
  runtimePgHost = process.env.PGHOST,
  runtimePgHostAddr = process.env.PGHOSTADDR,
): void {
  const database = parseDatabaseIdentity(databaseUrl)
  if (runtimePgHost !== undefined || runtimePgHostAddr !== undefined) {
    throw new QaSafetyError("ambient PostgreSQL host overrides are not allowed")
  }
  if (!new URL(databaseUrl).port && runtimePgPort?.trim()) {
    throw new QaSafetyError("ambient PostgreSQL port overrides are not allowed")
  }
  if (database.hostname.includes("pooler.supabase.com") || database.hostname.includes("supabase.co")) {
    throw new QaSafetyError("production database access is denied")
  }

  const fingerprints = productionDbFingerprints?.trim()
  if (!fingerprints) return

  const entries = fingerprints.split(/[\s,]+/).filter(Boolean)
  if (entries.length === 0 || entries.some((entry) => !/^[a-f0-9]{64}$/.test(entry))) {
    throw new QaSafetyError("PRODUCTION_DB_FINGERPRINTS must contain lowercase SHA-256 fingerprints")
  }
  if (entries.includes(database.fingerprint)) {
    throw new QaSafetyError("production database access is denied")
  }
}

export function formatConnectionSummary(databaseUrl: string): string {
  const identity = parseDatabaseIdentity(databaseUrl)
  return [
    `hostname=${identity.hostname}`,
    `port=${identity.port}`,
    `database=${identity.databaseName}`,
    `sha256=${identity.fingerprint}`,
  ].join(" ")
}

export function validateManifestPath(manifestPath: string, repositoryRoot: string): string {
  if (!path.isAbsolute(manifestPath)) throw new QaSafetyError("QA_MANIFEST_PATH must be absolute")
  const normalizedManifestPath = path.resolve(manifestPath)
  const normalizedRepositoryRoot = path.resolve(repositoryRoot)
  if (
    normalizedManifestPath === normalizedRepositoryRoot ||
    normalizedManifestPath.startsWith(`${normalizedRepositoryRoot}${path.sep}`)
  ) {
    throw new QaSafetyError("QA_MANIFEST_PATH must be outside the repository/worktree")
  }
  return normalizedManifestPath
}

export function resolveGitWorktreeRoot(startDirectory = process.cwd()): string {
  let output: string
  try {
    output = execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd: startDirectory,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim()
  } catch {
    throw new QaSafetyError("the Git worktree root could not be resolved safely")
  }
  if (!output || !path.isAbsolute(output)) {
    throw new QaSafetyError("the Git worktree root could not be resolved safely")
  }
  return path.resolve(output)
}

export function validateQaEnvironment(
  env: NodeJS.ProcessEnv,
  repositoryRoot: string,
  options: { requireRoomId?: boolean } = {},
): ValidatedQaEnvironment {
  const databaseUrl = requireEnvironmentValue(env, "DATABASE_URL")
  assertNotProduction(databaseUrl, env.PRODUCTION_DB_FINGERPRINTS, env.PGPORT, env.PGHOST, env.PGHOSTADDR)
  const runId = requireEnvironmentValue(env, "QA_RUN_ID")
  const expectedFingerprint = requireEnvironmentValue(env, "QA_DB_FINGERPRINT").toLowerCase()
  const manifestPath = validateManifestPath(requireEnvironmentValue(env, "QA_MANIFEST_PATH"), repositoryRoot)
  const roomId = options.requireRoomId ? requireEnvironmentValue(env, "QA_ROOM_ID") : env.QA_ROOM_ID?.trim()

  if (!QA_RUN_ID_PATTERN.test(runId)) {
    throw new QaSafetyError("QA_RUN_ID must match ^[a-z0-9]{8,20}$")
  }
  if (!/^[a-f0-9]{64}$/.test(expectedFingerprint)) {
    throw new QaSafetyError("QA_DB_FINGERPRINT must be a lowercase SHA-256 fingerprint")
  }

  const database = parseDatabaseIdentity(databaseUrl)
  if (database.fingerprint !== expectedFingerprint) {
    throw new QaSafetyError("QA_DB_FINGERPRINT does not match the normalized database fingerprint")
  }

  return { databaseUrl, runId, expectedFingerprint, manifestPath, roomId, database }
}

export function validateQaIdentityEnvironment(env: NodeJS.ProcessEnv): ValidatedQaIdentityEnvironment {
  const databaseUrl = requireEnvironmentValue(env, "DATABASE_URL")
  assertNotProduction(databaseUrl, env.PRODUCTION_DB_FINGERPRINTS, env.PGPORT, env.PGHOST, env.PGHOSTADDR)
  const runId = requireEnvironmentValue(env, "QA_RUN_ID")
  const expectedFingerprint = requireEnvironmentValue(env, "QA_DB_FINGERPRINT").toLowerCase()

  if (!QA_RUN_ID_PATTERN.test(runId)) {
    throw new QaSafetyError("QA_RUN_ID must match ^[a-z0-9]{8,20}$")
  }
  if (!/^[a-f0-9]{64}$/.test(expectedFingerprint)) {
    throw new QaSafetyError("QA_DB_FINGERPRINT must be a lowercase SHA-256 fingerprint")
  }

  const database = parseDatabaseIdentity(databaseUrl)
  if (database.fingerprint !== expectedFingerprint) {
    throw new QaSafetyError("QA_DB_FINGERPRINT does not match the normalized database fingerprint")
  }

  return { databaseUrl, runId, expectedFingerprint, database }
}

function prefixed(runId: string, suffix: string): string {
  return `qa-${runId}-${suffix}`
}

export function buildQaEntityIds(runId: string): QaEntityIds {
  if (!QA_RUN_ID_PATTERN.test(runId)) throw new QaSafetyError("QA_RUN_ID must match ^[a-z0-9]{8,20}$")
  const staffId = prefixed(runId, "shop-staff")
  return {
    admin: [prefixed(runId, "admin")],
    shopStaff: [staffId],
    player: ["fresh", "kyc", "active", "pending", "secondary"].map((suffix) => prefixed(runId, `player-${suffix}`)),
    contentItem: [prefixed(runId, "promo-primary"), prefixed(runId, "promo-secondary")],
    campaign: [prefixed(runId, "campaign")],
    pointRule: [prefixed(runId, "point-rule")],
    promoApplication: [1, 2, 3].map((number) => prefixed(runId, `promo-application-${number}`)),
    shopApproval: [1, 2, 3].map((number) => prefixed(runId, `shop-approval-${number}`)),
    kycVerification: ["approved", "rejected", "pending"].map((suffix) => prefixed(runId, `kyc-${suffix}`)),
    session: [
      prefixed(runId, "session-standard"),
      prefixed(runId, "session-standard-2"),
      prefixed(runId, "session-movement"),
    ],
    sessionEvent: [
      prefixed(runId, "event-standard-start"),
      prefixed(runId, "event-standard-end"),
      prefixed(runId, "event-standard-2-start"),
      prefixed(runId, "event-standard-2-end"),
      prefixed(runId, "event-movement-start"),
      prefixed(runId, "event-movement-transfer"),
      prefixed(runId, "event-movement-end"),
    ],
    pointLedgerEntry: [
      prefixed(runId, "point-pending-1"),
      prefixed(runId, "point-pending-2"),
      prefixed(runId, "point-approved"),
      prefixed(runId, "point-applied"),
      prefixed(runId, "point-rejected"),
    ],
    unapprovedPointAllocation: [prefixed(runId, "allocation")],
    playerAvailability: [prefixed(runId, "availability-future"), prefixed(runId, "availability-expired")],
    favoritePromotion: [prefixed(runId, "favorite")],
    exchangeMenu: [prefixed(runId, "exchange-menu")],
    pointExchangeRequest: [prefixed(runId, "exchange-request")],
    storeProduct: [prefixed(runId, "store-product")],
    paymentQrToken: [prefixed(runId, "payment-token")],
    paymentCodeRateLimit: [staffId],
    pointPurchase: [prefixed(runId, "point-purchase")],
    playerCard: [prefixed(runId, "player-card")],
  }
}

export function buildQaManifest(runId: string, databaseFingerprint: string, createdAt = new Date()): QaManifest {
  if (!/^[a-f0-9]{64}$/.test(databaseFingerprint)) {
    throw new QaSafetyError("database fingerprint must be a lowercase SHA-256 fingerprint")
  }
  const entities = buildQaEntityIds(runId)
  const counts = Object.fromEntries(QA_ENTITY_NAMES.map((entity) => [entity, entities[entity].length])) as QaEntityCounts
  return {
    version: QA_MANIFEST_VERSION,
    runId,
    databaseFingerprint,
    createdAt: createdAt.toISOString(),
    entities,
    counts,
  }
}

function arraysEqual(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index])
}

export function validateQaManifest(value: unknown): QaManifest {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new QaSafetyError("QA manifest is malformed")
  }
  const candidate = value as Partial<QaManifest>
  if (
    candidate.version !== QA_MANIFEST_VERSION ||
    typeof candidate.runId !== "string" ||
    !QA_RUN_ID_PATTERN.test(candidate.runId) ||
    typeof candidate.databaseFingerprint !== "string" ||
    !/^[a-f0-9]{64}$/.test(candidate.databaseFingerprint) ||
    typeof candidate.createdAt !== "string" ||
    Number.isNaN(Date.parse(candidate.createdAt)) ||
    !candidate.entities ||
    typeof candidate.entities !== "object" ||
    !candidate.counts ||
    typeof candidate.counts !== "object"
  ) {
    throw new QaSafetyError("QA manifest is malformed")
  }

  const entityKeys = Object.keys(candidate.entities).sort()
  const countKeys = Object.keys(candidate.counts).sort()
  const expectedKeys = [...QA_ENTITY_NAMES].sort()
  if (!arraysEqual(entityKeys, expectedKeys) || !arraysEqual(countKeys, expectedKeys)) {
    throw new QaSafetyError("QA manifest is malformed")
  }

  for (const entity of QA_ENTITY_NAMES) {
    const ids = candidate.entities[entity]
    const count = candidate.counts[entity]
    if (
      !Array.isArray(ids) ||
      ids.some((id) => typeof id !== "string") ||
      new Set(ids).size !== ids.length ||
      !Number.isInteger(count) ||
      count !== ids.length
    ) {
      throw new QaSafetyError("QA manifest is malformed")
    }
  }

  return candidate as QaManifest
}

export async function loadQaManifest(manifestPath: string): Promise<QaManifest> {
  let raw: string
  try {
    raw = await readFile(manifestPath, "utf8")
  } catch {
    throw new QaSafetyError("QA manifest could not be read")
  }
  try {
    return validateQaManifest(JSON.parse(raw))
  } catch (error) {
    if (error instanceof QaSafetyError) throw error
    throw new QaSafetyError("QA manifest is malformed")
  }
}

export function assertManifestMatchesEnvironment(manifest: QaManifest, env: ValidatedQaEnvironment): void {
  if (manifest.runId !== env.runId || manifest.databaseFingerprint !== env.expectedFingerprint) {
    throw new QaSafetyError("QA manifest does not match the requested run or database fingerprint")
  }
  const prefix = `qa-${env.runId}-`
  const expected = buildQaEntityIds(env.runId)
  for (const entity of QA_ENTITY_NAMES) {
    if (manifest.entities[entity].some((id) => !id.startsWith(prefix))) {
      throw new QaSafetyError("QA manifest contains a foreign entity ID")
    }
    if (!arraysEqual(manifest.entities[entity], expected[entity])) {
      throw new QaSafetyError("QA manifest entity IDs do not match the deterministic run set")
    }
  }
}

async function resolvedExistingPath(candidate: string): Promise<string> {
  try {
    return await realpath(candidate)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw new QaSafetyError("QA manifest path could not be resolved safely")
    }
    return path.resolve(candidate)
  }
}

export async function ensureManifestDestination(manifestPath: string, repositoryRoot: string): Promise<void> {
  const parent = path.dirname(manifestPath)
  let parentInfo: Awaited<ReturnType<typeof lstat>>
  try {
    parentInfo = await lstat(parent)
  } catch {
    throw new QaSafetyError("QA manifest directory must already exist")
  }
  if (!parentInfo.isDirectory() || parentInfo.isSymbolicLink()) {
    throw new QaSafetyError("QA manifest directory must be a regular directory")
  }
  const [resolvedParent, resolvedRepository] = await Promise.all([
    resolvedExistingPath(parent),
    resolvedExistingPath(repositoryRoot),
  ])
  if (resolvedParent === resolvedRepository || resolvedParent.startsWith(`${resolvedRepository}${path.sep}`)) {
    throw new QaSafetyError("QA_MANIFEST_PATH must be outside the repository/worktree")
  }

  let existing: Awaited<ReturnType<typeof lstat>> | undefined
  try {
    existing = await lstat(manifestPath)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw new QaSafetyError("QA manifest path could not be inspected safely")
    }
  }
  if (existing) {
    if (!existing.isFile() || existing.isSymbolicLink()) {
      throw new QaSafetyError("QA_MANIFEST_PATH must identify a regular file")
    }
    try {
      await access(manifestPath, fsConstants.R_OK | fsConstants.W_OK)
    } catch {
      throw new QaSafetyError("QA manifest is not readable and writable")
    }
  }
  try {
    await access(parent, fsConstants.W_OK)
  } catch {
    throw new QaSafetyError("QA manifest directory is not writable")
  }
}

export async function manifestExists(manifestPath: string): Promise<boolean> {
  try {
    const info = await lstat(manifestPath)
    if (!info.isFile() || info.isSymbolicLink()) throw new QaSafetyError("QA_MANIFEST_PATH must identify a regular file")
    return true
  } catch (error) {
    if (error instanceof QaSafetyError) throw error
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false
    throw new QaSafetyError("QA manifest path could not be inspected safely")
  }
}

export async function writeQaManifestAtomically(manifestPath: string, manifest: QaManifest): Promise<void> {
  const temporaryPath = `${manifestPath}.${randomUUID()}.tmp`
  let handle: Awaited<ReturnType<typeof open>> | undefined
  let published = false
  try {
    handle = await open(temporaryPath, "wx", 0o600)
    await handle.writeFile(`${JSON.stringify(manifest, null, 2)}\n`, "utf8")
    await handle.sync()
    await handle.close()
    handle = undefined
    await link(temporaryPath, manifestPath)
    published = true
    await unlink(temporaryPath)
    await chmod(manifestPath, 0o600)
  } catch {
    await handle?.close().catch(() => undefined)
    await unlink(temporaryPath).catch(() => undefined)
    if (published) await unlink(manifestPath).catch(() => undefined)
    throw new QaSafetyError("QA manifest could not be written atomically")
  }
}

export function qaEmail(id: string): string {
  return `${id}@${QA_EMAIL_DOMAIN}`
}

export function safeQaErrorMessage(error: unknown, fallback: string): string {
  return error instanceof QaSafetyError ? error.message : fallback
}
