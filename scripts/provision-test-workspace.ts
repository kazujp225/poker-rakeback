/** Explicitly provision one test workspace, including on production. Existing rows are never updated. */
import { createHash } from "node:crypto"
import { readFile, stat } from "node:fs/promises"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { z } from "zod"
import type { PrismaClient } from "../src/generated/prisma/client"
import { hashPassword } from "../src/lib/auth/native-bcrypt"

export function databaseFingerprint(connectionString: string): string {
  const url = new URL(connectionString)
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname || !url.pathname.slice(1)) {
    throw new Error("A PostgreSQL connection is required")
  }
  // Supabase pooler hosts and database names are shared by projects; include the user identity.
  return createHash("sha256").update(JSON.stringify([
    url.hostname.toLowerCase(), url.port || "5432", decodeURIComponent(url.pathname), decodeURIComponent(url.username),
  ])).digest("hex")
}

export function workspaceIdentity(runId: string) {
  if (!/^[a-z0-9]{8,20}$/.test(runId)) throw new Error("TEST_WORKSPACE_RUN_ID must be 8-20 lowercase letters/digits")
  const prefix = `test-${runId}`
  return {
    prefix,
    roomId: `${prefix}-room`,
    admin: { id: `${prefix}-admin`, email: `admin.${runId}@qa.poker-banana.test` },
    shop_staff: { id: `${prefix}-staff`, email: `staff.${runId}@qa.poker-banana.test` },
    player: { id: `${prefix}-player`, email: `player.${runId}@qa.poker-banana.test` },
  }
}

const passwordsSchema = z.object({
  admin: z.string().min(20).max(72),
  shop_staff: z.string().min(20).max(72),
  player: z.string().min(20).max(72),
}).refine((values) => new Set(Object.values(values)).size === 3, "Use a different password for each role")

export type WorkspaceOptions = {
  runId: string
  countryId: string
  documentKey: string
  passwordHashes: { admin: string; shop_staff: string; player: string }
  now: Date
}

export function buildWorkspace(options: WorkspaceOptions) {
  const identity = workspaceIdentity(options.runId)
  const { prefix, roomId, admin, shop_staff: staff, player } = identity
  const id = (suffix: string) => `${prefix}-${suffix}`
  const shift = (minutes: number) => new Date(options.now.getTime() + minutes * 60_000)
  const date = (days: number) => shift(days * 1440).toISOString().slice(0, 10)
  const sessions = [180, 135, 240].map((minutes, index) => ({
    id: id(`session-${index + 1}`), playerId: player.id, roomId, status: "completed",
    startedAt: shift(-(3 - index) * 1440), endedAt: shift(-(3 - index) * 1440 + minutes),
    totalPlayMinutes: minutes, totalBreakMinutes: 0, endedByActorType: "player", endedByActorId: player.id,
    currentTableId: id(`table-${index % 2 + 1}`), currentRateLabel: "テスト 25/50", currentRateAmountMinor: 5000,
    currentCurrencyCode: "PHP", currentSeatNo: index + 1,
  }))
  const events = sessions.flatMap((session) => ["start", "end"].map((eventType) => ({
    id: `${session.id}-${eventType}`, sessionId: session.id, eventType,
    occurredAt: eventType === "start" ? session.startedAt : session.endedAt,
    tableId: session.currentTableId, rateLabel: session.currentRateLabel,
    rateAmountMinor: session.currentRateAmountMinor, currencyCode: "PHP", seatNo: session.currentSeatNo,
    performedByActorType: "player", performedByActorId: player.id, note: "テスト用の稼働履歴",
  })))
  return {
    identity,
    room: { id: roomId, countryId: options.countryId, name: "【テスト用】動作確認ルーム", address: "動作確認専用・実店舗ではありません", status: "active" },
    admin: { ...admin, passwordHash: options.passwordHashes.admin, name: "【テスト用】管理者", status: "active" },
    staff: { ...staff, passwordHash: options.passwordHashes.shop_staff, roomId, name: "【テスト用】店舗スタッフ", status: "active", mustChangePassword: false },
    player: { ...player, passwordHash: options.passwordHashes.player, screenName: "テストプレイヤー", realNameAlpha: "TEST PLAYER", dateOfBirth: new Date("1990-01-01T00:00:00.000Z"), status: "active", registrationStage: "tier3", onboardingAnswers: { favoriteBuyinRanges: [], frequentRegions: [], answeredAt: options.now.toISOString() } },
    rate: { id: id("rate"), roomId, label: "テスト 25/50", amountMinor: 5000, currencyCode: "PHP", status: "active" },
    tables: [1, 2].map((index) => ({ id: id(`table-${index}`), roomId, name: `テスト卓 ${index}`, seatCount: 9, sortOrder: index, status: "active", rateOptionId: id("rate"), rateOptions: { connect: [{ id: id("rate") }] } })),
    // Drafts provide admin/approval fixtures without advertising test offers on the public site.
    promotions: [1, 2].map((index) => ({ id: id(`promo-${index}`), kind: "promo", title: `【テスト用】確認用プロモーション ${index}`, summary: "動作確認用データです。実際の特典ではありません。", status: "draft", placement: "inline", sortOrder: 999, targetAllRooms: false, targetRoomIds: [roomId], createdBy: admin.id })),
    applications: [1, 2].map((index) => ({
      id: id(`application-${index}`), playerId: player.id, promotionId: id(`promo-${index}`), countryId: options.countryId,
      passportImageKey: options.documentKey, flightTicketImageKey: options.documentKey,
      visitStartDate: date(-7), visitEndDate: date(30), adminStatus: index === 1 ? "approved" : "pending",
      adminReviewedAt: index === 1 ? options.now : null, adminReviewedByAdminId: index === 1 ? admin.id : null,
    })),
    approvals: [1, 2].map((index) => ({ id: id(`approval-${index}`), promoApplicationId: id(`application-${index}`), roomId, shopStatus: index === 1 ? "approved" : "pending", shopReviewedAt: index === 1 ? options.now : null, shopReviewedByStaffId: index === 1 ? staff.id : null })),
    kyc: { id: id("kyc"), playerId: player.id, passportImageKey: null, status: "approved", reviewedAt: options.now, reviewedByAdminId: admin.id },
    sessions, events,
    ledger: [
      { id: id("points-approved"), playerId: player.id, entryType: "grant", pointsDelta: 5000, balanceAfter: 5000, status: "approved", effectiveAt: shift(-30), expiresAt: shift(90 * 1440), approvedAt: shift(-30), approvedByActorType: "admin", approvedByActorId: admin.id, createdByActorType: "admin", createdByActorId: admin.id, sourceRoomId: roomId, idempotencyKey: id("points-approved"), note: "テスト用の購入確認ポイント（実残高と区別）" },
      { id: id("points-pending"), playerId: player.id, entryType: "grant", pointsDelta: 300, balanceAfter: 5000, status: "pending", effectiveAt: shift(-10), createdByActorType: "shop_staff", createdByActorId: staff.id, sourceRoomId: roomId, relatedSessionId: sessions[2].id, idempotencyKey: id("points-pending"), note: "テスト用の承認待ちポイント" },
    ],
    products: [
      { name: "【テスト用】ドリンク", pricePoints: 100, category: "meal" },
      { name: "【テスト用】食事", pricePoints: 500, category: "meal" },
      { name: "【テスト用】グッズ", pricePoints: 1000, category: "other" },
    ].map((product, index) => ({ ...product, id: id(`product-${index + 1}`), roomId, description: "動作確認専用・実際の商品の提供はありません", stockQuantity: 20, status: "active", sortOrder: index, createdByStaffId: staff.id })),
    card: { id: id("card"), playerId: player.id, roomId, cardNumber: `TEST-${options.runId}`, registeredByActorType: "shop_staff", registeredByActorId: staff.id },
  }
}

export async function insertWorkspace(db: PrismaClient, options: WorkspaceOptions) {
  const fixture = buildWorkspace(options)
  await db.$transaction(async (tx) => {
    const [room, admin, staff, player] = await Promise.all([
      tx.pokerRoom.findUnique({ where: { id: fixture.room.id } }),
      tx.admin.findUnique({ where: { email: fixture.admin.email } }),
      tx.shopStaff.findUnique({ where: { email: fixture.staff.email } }),
      tx.player.findUnique({ where: { email: fixture.player.email } }),
    ])
    if (room || admin || staff || player) throw new Error("This workspace already exists; no rows or passwords were changed")
    await tx.pokerRoom.create({ data: fixture.room })
    await tx.admin.create({ data: fixture.admin })
    await tx.shopStaff.create({ data: fixture.staff })
    await tx.player.create({ data: fixture.player })
    await tx.kycVerification.create({ data: fixture.kyc })
    await tx.rateOption.create({ data: fixture.rate })
    for (const data of fixture.tables) await tx.pokerTable.create({ data })
    for (const data of fixture.promotions) await tx.contentItem.create({ data })
    for (const data of fixture.applications) await tx.promoApplication.create({ data })
    for (const data of fixture.approvals) await tx.shopApproval.create({ data })
    for (const data of fixture.sessions) await tx.session.create({ data })
    for (const data of fixture.events) await tx.sessionEvent.create({ data })
    for (const data of fixture.ledger) await tx.pointLedgerEntry.create({ data })
    for (const data of fixture.products) await tx.storeProduct.create({ data })
    await tx.playerCard.create({ data: fixture.card })
  }, { timeout: 30_000 })
  return fixture.identity
}

async function main() {
  const runId = process.env.TEST_WORKSPACE_RUN_ID || ""
  const identity = workspaceIdentity(runId)
  const connectionString = process.env.DATABASE_URL || ""
  const fingerprint = databaseFingerprint(connectionString)
  if (process.env.TEST_WORKSPACE_DB_FINGERPRINT !== fingerprint) throw new Error("TEST_WORKSPACE_DB_FINGERPRINT does not match the database")
  const { db } = await import("../src/lib/db")
  try {
    const country = await db.country.findUnique({ where: { code: "PH" }, select: { id: true, status: true, currencyCode: true } })
    if (!country || country.status !== "active" || country.currencyCode !== "PHP") throw new Error("An active PH/PHP country is required")
    const existing = await db.pokerRoom.findUnique({ where: { id: identity.roomId }, select: { id: true } })
    if (existing) throw new Error("This workspace already exists; no rows or passwords were changed")
    if (!process.argv.includes("--apply")) {
      console.log(JSON.stringify({ mode: "dry-run", fingerprint, identity, planned: { accounts: 3, rooms: 1, tables: 2, rates: 1, draftPromotions: 2, applications: 2, approvals: 2, kyc: 1, sessions: 3, sessionEvents: 6, ledgerEntries: 2, products: 3, cards: 1 } }))
      return
    }
    const documentKey = `test-workspaces/${runId}/document.png`
    if (process.env.TEST_WORKSPACE_DOCUMENT_KEY !== documentKey) throw new Error("Upload the run-specific test document before applying")
    const passwordFile = process.env.TEST_WORKSPACE_PASSWORD_FILE
    if (!passwordFile) throw new Error("TEST_WORKSPACE_PASSWORD_FILE is required")
    const metadata = await stat(passwordFile)
    if (!metadata.isFile() || (metadata.mode & 0o077) !== 0) throw new Error("Password file must be private (0600)")
    const passwords = passwordsSchema.parse(JSON.parse(await readFile(passwordFile, "utf8")))
    const passwordHashes = {
      admin: await hashPassword(passwords.admin, 12),
      shop_staff: await hashPassword(passwords.shop_staff, 12),
      player: await hashPassword(passwords.player, 12),
    }
    const result = await insertWorkspace(db, { runId, countryId: country.id, documentKey, passwordHashes, now: new Date() })
    console.log(JSON.stringify({ mode: "created", fingerprint, identity: result }))
  } finally { await db.$disconnect() }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => {
    console.error("Test workspace provisioning failed; no credentials are logged. Review the preflight and transaction result before retrying.")
    process.exitCode = 1
  })
}
