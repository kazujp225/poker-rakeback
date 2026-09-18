import { PrismaPg } from "@prisma/adapter-pg"
import type { Prisma, PrismaClient } from "../src/generated/prisma/client"

import {
  QA_ENTITY_NAMES,
  QaSafetyError,
  assertNotProduction,
  assertManifestMatchesEnvironment,
  buildQaEntityIds,
  ensureManifestDestination,
  formatConnectionSummary,
  loadQaManifest,
  qaEmail,
  resolveGitWorktreeRoot,
  safeQaErrorMessage,
  validateQaEnvironment,
  validateQaIdentityEnvironment,
  type QaEntityCounts,
  type QaEntityIds,
  type QaManifest,
} from "./qa-db-guard"

export type CleanupMode = "assert-absent" | "dry-run" | "execute" | "verify"

export type CleanupQaDataOptions = {
  mode: CleanupMode
  env?: NodeJS.ProcessEnv
  repoRoot?: string
  createClient?: (databaseUrl: string) => PrismaClient
}

type IdentifiedRow = { id: string; email?: string | null }
type RunScopedRows = Record<keyof QaEntityIds, IdentifiedRow[]>
type QaReadClient = Pick<Prisma.TransactionClient, keyof QaEntityIds>

export type CleanupQaDataResult = {
  exitCode: 0 | 1
  counts: QaEntityCounts
  entities?: QaEntityIds
}

function createPrismaClient(databaseUrl: string): PrismaClient {
  const { PrismaClient: RuntimePrismaClient } = require("../src/generated/prisma/client") as typeof import("../src/generated/prisma/client")
  return new RuntimePrismaClient({ adapter: new PrismaPg(databaseUrl) })
}

function sorted(values: readonly string[]): string[] {
  return [...values].sort()
}

function sameIds(left: readonly string[], right: readonly string[]): boolean {
  const sortedLeft = sorted(left)
  const sortedRight = sorted(right)
  return sortedLeft.length === sortedRight.length && sortedLeft.every((id, index) => id === sortedRight[index])
}

function idSelector(ids: string[], prefix?: string): { in: string[] } | { startsWith: string } {
  return prefix ? { startsWith: prefix } : { in: ids }
}

async function readQaRows(db: QaReadClient, ids: QaEntityIds, prefix?: string): Promise<RunScopedRows> {
  const playerEmails = ids.player.map(qaEmail)
  const adminEmails = ids.admin.map(qaEmail)
  const staffEmails = ids.shopStaff.map(qaEmail)

  const [
    admins,
    shopStaffs,
    players,
    contentItems,
    campaigns,
    pointRules,
    promoApplications,
    shopApprovals,
    kycVerifications,
    sessions,
    sessionEvents,
    pointLedgerEntries,
    unapprovedPointAllocations,
    playerAvailabilities,
    favoritePromotions,
    exchangeMenus,
    pointExchangeRequests,
    storeProducts,
    paymentQrTokens,
    paymentCodeRateLimits,
    pointPurchases,
    playerCards,
  ] = await Promise.all([
    db.admin.findMany({
      where: { OR: [{ id: idSelector(ids.admin, prefix) }, { email: { in: adminEmails } }] },
      select: { id: true, email: true },
    }),
    db.shopStaff.findMany({
      where: { OR: [{ id: idSelector(ids.shopStaff, prefix) }, { email: { in: staffEmails } }] },
      select: { id: true, email: true },
    }),
    db.player.findMany({
      where: { OR: [{ id: idSelector(ids.player, prefix) }, { email: { in: playerEmails } }] },
      select: { id: true, email: true },
    }),
    db.contentItem.findMany({ where: { id: idSelector(ids.contentItem, prefix) }, select: { id: true } }),
    db.campaign.findMany({ where: { id: idSelector(ids.campaign, prefix) }, select: { id: true } }),
    db.pointRule.findMany({ where: { id: idSelector(ids.pointRule, prefix) }, select: { id: true } }),
    db.promoApplication.findMany({ where: { id: idSelector(ids.promoApplication, prefix) }, select: { id: true } }),
    db.shopApproval.findMany({ where: { id: idSelector(ids.shopApproval, prefix) }, select: { id: true } }),
    db.kycVerification.findMany({ where: { id: idSelector(ids.kycVerification, prefix) }, select: { id: true } }),
    db.session.findMany({ where: { id: idSelector(ids.session, prefix) }, select: { id: true } }),
    db.sessionEvent.findMany({ where: { id: idSelector(ids.sessionEvent, prefix) }, select: { id: true } }),
    db.pointLedgerEntry.findMany({ where: { id: idSelector(ids.pointLedgerEntry, prefix) }, select: { id: true } }),
    db.unapprovedPointAllocation.findMany({
      where: { id: idSelector(ids.unapprovedPointAllocation, prefix) },
      select: { id: true },
    }),
    db.playerAvailability.findMany({
      where: { id: idSelector(ids.playerAvailability, prefix) },
      select: { id: true },
    }),
    db.favoritePromotion.findMany({
      where: { id: idSelector(ids.favoritePromotion, prefix) },
      select: { id: true },
    }),
    db.exchangeMenu.findMany({ where: { id: idSelector(ids.exchangeMenu, prefix) }, select: { id: true } }),
    db.pointExchangeRequest.findMany({
      where: { id: idSelector(ids.pointExchangeRequest, prefix) },
      select: { id: true },
    }),
    db.storeProduct.findMany({ where: { id: idSelector(ids.storeProduct, prefix) }, select: { id: true } }),
    db.paymentQrToken.findMany({ where: { id: idSelector(ids.paymentQrToken, prefix) }, select: { id: true } }),
    db.paymentCodeRateLimit.findMany({
      where: { staffId: idSelector(ids.paymentCodeRateLimit, prefix) },
      select: { staffId: true },
    }),
    db.pointPurchase.findMany({ where: { id: idSelector(ids.pointPurchase, prefix) }, select: { id: true } }),
    db.playerCard.findMany({ where: { id: idSelector(ids.playerCard, prefix) }, select: { id: true } }),
  ])

  return {
    admin: admins,
    shopStaff: shopStaffs,
    player: players,
    contentItem: contentItems,
    campaign: campaigns,
    pointRule: pointRules,
    promoApplication: promoApplications,
    shopApproval: shopApprovals,
    kycVerification: kycVerifications,
    session: sessions,
    sessionEvent: sessionEvents,
    pointLedgerEntry: pointLedgerEntries,
    unapprovedPointAllocation: unapprovedPointAllocations,
    playerAvailability: playerAvailabilities,
    favoritePromotion: favoritePromotions,
    exchangeMenu: exchangeMenus,
    pointExchangeRequest: pointExchangeRequests,
    storeProduct: storeProducts,
    paymentQrToken: paymentQrTokens,
    paymentCodeRateLimit: paymentCodeRateLimits.map(({ staffId }) => ({ id: staffId })),
    pointPurchase: pointPurchases,
    playerCard: playerCards,
  }
}

export async function readRunScopedRows(db: QaReadClient, manifest: QaManifest): Promise<RunScopedRows> {
  return readQaRows(db, manifest.entities, `qa-${manifest.runId}-`)
}

export async function readExpectedQaRows(db: QaReadClient, runId: string): Promise<RunScopedRows> {
  return readQaRows(db, buildQaEntityIds(runId))
}

export function countsForRows(rows: RunScopedRows): QaEntityCounts {
  return Object.fromEntries(QA_ENTITY_NAMES.map((entity) => [entity, rows[entity].length])) as QaEntityCounts
}

export function assertManifestDatabaseMatch(manifest: QaManifest, rows: RunScopedRows): void {
  for (const entity of QA_ENTITY_NAMES) {
    const databaseIds = rows[entity].map((row) => row.id)
    if (!sameIds(databaseIds, manifest.entities[entity]) || databaseIds.length !== manifest.counts[entity]) {
      throw new QaSafetyError(`QA manifest/database mismatch for ${entity}`)
    }
  }

  for (const entity of ["admin", "shopStaff", "player"] as const) {
    if (rows[entity].some((row) => row.email !== qaEmail(row.id))) {
      throw new QaSafetyError(`QA manifest/database mismatch for ${entity} email`)
    }
  }
}

function exactIds(ids: string[], prefix: string) {
  return { AND: [{ id: { in: ids } }, { id: { startsWith: prefix } }] }
}

async function deleteExactly(
  entity: keyof QaEntityIds,
  expectedCount: number,
  operation: Promise<{ count: number }>,
): Promise<void> {
  const result = await operation
  if (result.count !== expectedCount) {
    throw new QaSafetyError(`QA delete count mismatch for ${entity}: expected ${expectedCount}, received ${result.count}`)
  }
}

export async function deleteManifestRows(db: PrismaClient, manifest: QaManifest): Promise<void> {
  const prefix = `qa-${manifest.runId}-`
  const ids = manifest.entities
  await db.$transaction(async (tx) => {
    const transactionRows = await readRunScopedRows(tx, manifest)
    assertManifestDatabaseMatch(manifest, transactionRows)

    await deleteExactly("pointLedgerEntry", ids.pointLedgerEntry.length,
      tx.pointLedgerEntry.deleteMany({ where: exactIds(ids.pointLedgerEntry, prefix) }))
    await deleteExactly("pointPurchase", ids.pointPurchase.length,
      tx.pointPurchase.deleteMany({ where: exactIds(ids.pointPurchase, prefix) }))
    await deleteExactly("paymentQrToken", ids.paymentQrToken.length,
      tx.paymentQrToken.deleteMany({ where: exactIds(ids.paymentQrToken, prefix) }))
    await deleteExactly("paymentCodeRateLimit", ids.paymentCodeRateLimit.length,
      tx.paymentCodeRateLimit.deleteMany({
        where: { AND: [{ staffId: { in: ids.paymentCodeRateLimit } }, { staffId: { startsWith: prefix } }] },
      }))
    await deleteExactly("pointExchangeRequest", ids.pointExchangeRequest.length,
      tx.pointExchangeRequest.deleteMany({ where: exactIds(ids.pointExchangeRequest, prefix) }))
    await deleteExactly("exchangeMenu", ids.exchangeMenu.length,
      tx.exchangeMenu.deleteMany({ where: exactIds(ids.exchangeMenu, prefix) }))
    await deleteExactly("playerCard", ids.playerCard.length,
      tx.playerCard.deleteMany({ where: exactIds(ids.playerCard, prefix) }))
    await deleteExactly("favoritePromotion", ids.favoritePromotion.length,
      tx.favoritePromotion.deleteMany({ where: exactIds(ids.favoritePromotion, prefix) }))
    await deleteExactly("playerAvailability", ids.playerAvailability.length,
      tx.playerAvailability.deleteMany({ where: exactIds(ids.playerAvailability, prefix) }))
    await deleteExactly("unapprovedPointAllocation", ids.unapprovedPointAllocation.length,
      tx.unapprovedPointAllocation.deleteMany({ where: exactIds(ids.unapprovedPointAllocation, prefix) }))
    await deleteExactly("sessionEvent", ids.sessionEvent.length,
      tx.sessionEvent.deleteMany({ where: exactIds(ids.sessionEvent, prefix) }))
    await deleteExactly("session", ids.session.length,
      tx.session.deleteMany({ where: exactIds(ids.session, prefix) }))
    await deleteExactly("shopApproval", ids.shopApproval.length,
      tx.shopApproval.deleteMany({ where: exactIds(ids.shopApproval, prefix) }))
    await deleteExactly("promoApplication", ids.promoApplication.length,
      tx.promoApplication.deleteMany({ where: exactIds(ids.promoApplication, prefix) }))
    await deleteExactly("kycVerification", ids.kycVerification.length,
      tx.kycVerification.deleteMany({ where: exactIds(ids.kycVerification, prefix) }))
    await deleteExactly("pointRule", ids.pointRule.length,
      tx.pointRule.deleteMany({ where: exactIds(ids.pointRule, prefix) }))
    await deleteExactly("campaign", ids.campaign.length,
      tx.campaign.deleteMany({ where: exactIds(ids.campaign, prefix) }))
    await deleteExactly("storeProduct", ids.storeProduct.length,
      tx.storeProduct.deleteMany({ where: exactIds(ids.storeProduct, prefix) }))
    await deleteExactly("contentItem", ids.contentItem.length,
      tx.contentItem.deleteMany({ where: exactIds(ids.contentItem, prefix) }))
    await deleteExactly("player", ids.player.length,
      tx.player.deleteMany({ where: exactIds(ids.player, prefix) }))
    await deleteExactly("shopStaff", ids.shopStaff.length,
      tx.shopStaff.deleteMany({ where: exactIds(ids.shopStaff, prefix) }))
    await deleteExactly("admin", ids.admin.length,
      tx.admin.deleteMany({ where: exactIds(ids.admin, prefix) }))
  }, { isolationLevel: "Serializable" })
}

export async function cleanupQaData(options: CleanupQaDataOptions): Promise<CleanupQaDataResult> {
  const env = options.env ?? process.env
  if (env.DATABASE_URL?.trim()) {
    assertNotProduction(env.DATABASE_URL, env.PRODUCTION_DB_FINGERPRINTS, env.PGPORT, env.PGHOST, env.PGHOSTADDR)
  }
  if (options.mode === "assert-absent") {
    const validated = validateQaIdentityEnvironment(env)
    const db = (options.createClient ?? createPrismaClient)(validated.databaseUrl)
    try {
      const rows = await readExpectedQaRows(db, validated.runId)
      const counts = countsForRows(rows)
      const hasCollisions = QA_ENTITY_NAMES.some((entity) => counts[entity] !== 0)
      return { exitCode: hasCollisions ? 1 : 0, counts }
    } finally {
      await db.$disconnect()
    }
  }

  const repoRoot = options.repoRoot ?? resolveGitWorktreeRoot(process.cwd())
  const validated = validateQaEnvironment(env, repoRoot)
  await ensureManifestDestination(validated.manifestPath, repoRoot)
  const manifest = await loadQaManifest(validated.manifestPath)
  assertManifestMatchesEnvironment(manifest, validated)

  const db = (options.createClient ?? createPrismaClient)(validated.databaseUrl)
  try {
    const rows = await readRunScopedRows(db, manifest)
    const counts = countsForRows(rows)
    if (options.mode === "verify") {
      const hasResidualRows = QA_ENTITY_NAMES.some((entity) => counts[entity] !== 0)
      return { exitCode: hasResidualRows ? 1 : 0, counts }
    }

    assertManifestDatabaseMatch(manifest, rows)
    if (options.mode === "execute") await deleteManifestRows(db, manifest)
    return { exitCode: 0, counts, entities: options.mode === "dry-run" ? manifest.entities : undefined }
  } finally {
    await db.$disconnect()
  }
}

export function parseCleanupMode(args: readonly string[]): CleanupMode {
  const modes = [
    args.includes("--assert-absent") ? "assert-absent" : undefined,
    args.includes("--dry-run") ? "dry-run" : undefined,
    args.includes("--execute") ? "execute" : undefined,
    args.includes("--verify") ? "verify" : undefined,
  ].filter((mode): mode is CleanupMode => mode !== undefined)
  if (
    modes.length !== 1 ||
    args.some((arg) => !["--assert-absent", "--dry-run", "--execute", "--verify"].includes(arg))
  ) {
    throw new QaSafetyError(
      "exactly one cleanup mode is required: --assert-absent, --dry-run, --execute, or --verify",
    )
  }
  return modes[0]
}

export async function runCleanupCli(
  options: CleanupQaDataOptions,
  writeOutput: (line: string) => void = console.log,
): Promise<0 | 1> {
  const result = await cleanupQaData(options)
  const env = options.env ?? process.env
  writeOutput(formatConnectionSummary(env.DATABASE_URL ?? ""))
  writeOutput(
    JSON.stringify({
      mode: options.mode,
      counts: result.counts,
      ...(result.entities ? { entities: result.entities } : {}),
    }),
  )
  return result.exitCode
}

async function main(): Promise<void> {
  const mode = parseCleanupMode(process.argv.slice(2))
  process.exitCode = await runCleanupCli({ mode })
}

if (typeof require !== "undefined" && require.main === module) {
  main().catch((error) => {
    console.error(safeQaErrorMessage(error, "QA cleanup failed without exposing connection details"))
    process.exitCode = 1
  })
}
