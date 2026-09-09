import { PrismaPg } from "@prisma/adapter-pg"
import type { PrismaClient } from "../src/generated/prisma/client"
import { hashPassword } from "../src/lib/auth/native-bcrypt"

import {
  QA_ENTITY_NAMES,
  QaSafetyError,
  assertNotProduction,
  assertManifestMatchesEnvironment,
  buildQaManifest,
  ensureManifestDestination,
  formatConnectionSummary,
  loadQaManifest,
  manifestExists,
  qaEmail,
  resolveGitWorktreeRoot,
  safeQaErrorMessage,
  validateQaEnvironment,
  writeQaManifestAtomically,
  type QaManifest,
} from "./qa-db-guard"
import { assertManifestDatabaseMatch, deleteManifestRows, readRunScopedRows } from "./cleanup-qa-data"

export type SeedQaDataOptions = {
  env?: NodeJS.ProcessEnv
  repoRoot?: string
  createClient?: (databaseUrl: string) => PrismaClient
  hashPassword?: (password: string) => Promise<string>
  now?: Date
}

export type SeedQaDataResult = {
  idempotent: boolean
  manifest: QaManifest
}

type SeedPreflight = {
  countryId: string
  roomId: string
  rate: { label: string; amountMinor: number; currencyCode: string }
  tableAId: string
  tableBId: string
}

function createPrismaClient(databaseUrl: string): PrismaClient {
  const { PrismaClient: RuntimePrismaClient } = require("../src/generated/prisma/client") as typeof import("../src/generated/prisma/client")
  return new RuntimePrismaClient({ adapter: new PrismaPg(databaseUrl) })
}

function shiftMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000)
}

function dateOnly(date: Date, days: number): string {
  const shifted = new Date(date)
  shifted.setUTCDate(shifted.getUTCDate() + days)
  return shifted.toISOString().slice(0, 10)
}

async function runPreflight(db: PrismaClient, roomId: string): Promise<SeedPreflight> {
  const country = await db.country.findUnique({ where: { code: "PH" }, select: { id: true } })
  if (!country) throw new QaSafetyError("QA seed preflight failed: country PH was not found")

  const room = await db.pokerRoom.findUnique({
    where: { id: roomId },
    select: { id: true, countryId: true, status: true },
  })
  if (!room || room.status !== "active" || room.countryId !== country.id) {
    throw new QaSafetyError("QA seed preflight failed: the requested active PH room was not found")
  }

  const rate = await db.rateOption.findFirst({
    where: { roomId: room.id, status: "active" },
    orderBy: { sortOrder: "asc" },
    select: { label: true, amountMinor: true, currencyCode: true },
  })
  if (!rate) throw new QaSafetyError("QA seed preflight failed: the requested room has no active rate")

  const tables = await db.pokerTable.findMany({
    where: { roomId: room.id, status: "active" },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    take: 2,
    select: { id: true },
  })
  if (tables.length !== 2 || tables[0].id === tables[1].id) {
    throw new QaSafetyError("QA seed preflight failed: the requested room needs two distinct active tables")
  }

  return {
    countryId: country.id,
    roomId: room.id,
    rate,
    tableAId: tables[0].id,
    tableBId: tables[1].id,
  }
}

async function createFixtures(
  db: PrismaClient,
  manifest: QaManifest,
  preflight: SeedPreflight,
  passwordHash: string,
  now: Date,
): Promise<void> {
  const ids = manifest.entities
  const adminId = ids.admin[0]
  const staffId = ids.shopStaff[0]
  const [freshPlayerId, kycPlayerId, activePlayerId, pendingPlayerId, secondaryPlayerId] = ids.player
  const [primaryPromotionId, secondaryPromotionId] = ids.contentItem
  const campaignId = ids.campaign[0]
  const pointRuleId = ids.pointRule[0]
  const [standardSessionId, standardSession2Id, movementSessionId] = ids.session
  const [
    standardStartEventId,
    standardEndEventId,
    standard2StartEventId,
    standard2EndEventId,
    movementStartEventId,
    movementTransferEventId,
    movementEndEventId,
  ] = ids.sessionEvent
  const standardStartedAt = shiftMinutes(now, -3 * 24 * 60)
  const standardEndedAt = shiftMinutes(standardStartedAt, 200)
  const standard2StartedAt = shiftMinutes(now, -2 * 24 * 60)
  const standard2EndedAt = shiftMinutes(standard2StartedAt, 150)
  const movementStartedAt = shiftMinutes(now, -24 * 60)
  const movementTransferredAt = shiftMinutes(movementStartedAt, 90)
  const movementEndedAt = shiftMinutes(movementStartedAt, 240)

  await db.$transaction(async (tx) => {
    await tx.admin.create({
      data: { id: adminId, email: qaEmail(adminId), passwordHash, name: "QA管理者", status: "active" },
    })
    await tx.shopStaff.create({
      data: {
        id: staffId,
        email: qaEmail(staffId),
        passwordHash,
        name: "QA店舗スタッフ",
        roomId: preflight.roomId,
        mustChangePassword: false,
        status: "active",
      },
    })

    const players = [
      { id: freshPlayerId, screenName: "QAテスト太郎", realNameAlpha: "QA TARO", registrationStage: "tier1" },
      { id: kycPlayerId, screenName: "QAテスト花子", realNameAlpha: "QA HANAKO", registrationStage: "tier2_approved" },
      { id: activePlayerId, screenName: "QAテスト次郎", realNameAlpha: "QA JIRO", registrationStage: "tier3" },
      { id: pendingPlayerId, screenName: "QAテスト三郎", realNameAlpha: "QA SABURO", registrationStage: "tier2_applied" },
      { id: secondaryPlayerId, screenName: "QAテスト四郎", realNameAlpha: "QA SHIRO", registrationStage: "tier2_approved" },
    ]
    for (const player of players) {
      await tx.player.create({
        data: {
          ...player,
          email: qaEmail(player.id),
          passwordHash,
          dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
          status: "active",
        },
      })
    }

    await tx.contentItem.create({
      data: {
        id: primaryPromotionId,
        kind: "promo",
        title: "【QA】確認用プロモーション",
        summary: "QA run scoped promotion",
        body: "This promotion exists only for the current QA run.",
        placement: "inline",
        sortOrder: 998,
        status: "active",
        targetAllRooms: false,
        targetRoomIds: [preflight.roomId],
        createdBy: adminId,
      },
    })
    await tx.contentItem.create({
      data: {
        id: secondaryPromotionId,
        kind: "promo",
        title: "【QA】確認用プロモーション 2",
        summary: "QA run scoped secondary promotion",
        placement: "inline",
        sortOrder: 999,
        status: "active",
        targetAllRooms: false,
        targetRoomIds: [preflight.roomId],
        createdBy: adminId,
      },
    })
    await tx.campaign.create({
      data: {
        id: campaignId,
        promotionId: primaryPromotionId,
        name: "QA point campaign",
        description: "QA run scoped campaign",
        startDate: dateOnly(now, -7),
        endDate: dateOnly(now, 30),
        status: "active",
      },
    })
    await tx.pointRule.create({
      data: {
        id: pointRuleId,
        campaignId,
        type: "continuous",
        targetRoomId: preflight.roomId,
        targetRateLabel: preflight.rate.label,
        targetRateLabels: [preflight.rate.label],
        params: { minutesPerPoint: 1, pointsPerUnit: 10 },
        status: "active",
      },
    })

    const applicationPlayers = [kycPlayerId, pendingPlayerId, secondaryPlayerId]
    for (const [index, applicationId] of ids.promoApplication.entries()) {
      await tx.promoApplication.create({
        data: {
          id: applicationId,
          playerId: applicationPlayers[index],
          promotionId: index === 2 ? secondaryPromotionId : primaryPromotionId,
          countryId: preflight.countryId,
          passportImageKey: `${applicationId}/passport-placeholder.png`,
          flightTicketImageKey: `${applicationId}/flight-placeholder.png`,
          visitStartDate: dateOnly(now, 3 + index),
          visitEndDate: dateOnly(now, 14 + index),
          adminStatus: index === 0 ? "approved" : "pending",
          adminReviewedAt: index === 0 ? now : null,
          adminReviewedByAdminId: index === 0 ? adminId : null,
        },
      })
      await tx.shopApproval.create({
        data: {
          id: ids.shopApproval[index],
          promoApplicationId: applicationId,
          roomId: preflight.roomId,
          shopStatus: "pending",
        },
      })
    }

    await tx.kycVerification.create({
      data: {
        id: ids.kycVerification[0],
        playerId: kycPlayerId,
        passportImageKey: `${ids.kycVerification[0]}/passport-placeholder.png`,
        status: "approved",
        reviewedAt: shiftMinutes(now, -120),
        reviewedByAdminId: adminId,
      },
    })
    await tx.kycVerification.create({
      data: {
        id: ids.kycVerification[1],
        playerId: secondaryPlayerId,
        passportImageKey: `${ids.kycVerification[1]}/passport-placeholder.png`,
        status: "rejected",
        reviewedAt: shiftMinutes(now, -60),
        reviewedByAdminId: adminId,
        rejectReason: "QA rejection fixture",
      },
    })
    await tx.kycVerification.create({
      data: {
        id: ids.kycVerification[2],
        playerId: pendingPlayerId,
        passportImageKey: `${ids.kycVerification[2]}/passport-placeholder.png`,
        status: "pending",
      },
    })

    await tx.session.create({
      data: {
        id: standardSessionId,
        playerId: activePlayerId,
        roomId: preflight.roomId,
        status: "completed",
        startedAt: standardStartedAt,
        endedAt: standardEndedAt,
        totalPlayMinutes: 180,
        totalBreakMinutes: 20,
        endedByActorType: "player",
        endedByActorId: activePlayerId,
        currentTableId: preflight.tableAId,
        currentRateLabel: preflight.rate.label,
        currentRateAmountMinor: preflight.rate.amountMinor,
        currentCurrencyCode: preflight.rate.currencyCode,
        currentSeatNo: 1,
      },
    })
    await tx.session.create({
      data: {
        id: standardSession2Id,
        playerId: activePlayerId,
        roomId: preflight.roomId,
        status: "completed",
        startedAt: standard2StartedAt,
        endedAt: standard2EndedAt,
        totalPlayMinutes: 135,
        totalBreakMinutes: 15,
        endedByActorType: "player",
        endedByActorId: activePlayerId,
        currentTableId: preflight.tableAId,
        currentRateLabel: preflight.rate.label,
        currentRateAmountMinor: preflight.rate.amountMinor,
        currentCurrencyCode: preflight.rate.currencyCode,
        currentSeatNo: 4,
      },
    })
    await tx.session.create({
      data: {
        id: movementSessionId,
        playerId: activePlayerId,
        roomId: preflight.roomId,
        status: "completed",
        startedAt: movementStartedAt,
        endedAt: movementEndedAt,
        totalPlayMinutes: 240,
        totalBreakMinutes: 0,
        endedByActorType: "shop_staff",
        endedByActorId: staffId,
        currentTableId: preflight.tableBId,
        currentRateLabel: preflight.rate.label,
        currentRateAmountMinor: preflight.rate.amountMinor,
        currentCurrencyCode: preflight.rate.currencyCode,
        currentSeatNo: 2,
      },
    })

    const eventBase = {
      rateLabel: preflight.rate.label,
      rateAmountMinor: preflight.rate.amountMinor,
      currencyCode: preflight.rate.currencyCode,
      performedByActorType: "shop_staff",
      performedByActorId: staffId,
    }
    await tx.sessionEvent.create({
      data: {
        id: standardStartEventId,
        sessionId: standardSessionId,
        eventType: "start",
        occurredAt: standardStartedAt,
        tableId: preflight.tableAId,
        seatNo: 1,
        ...eventBase,
      },
    })
    await tx.sessionEvent.create({
      data: {
        id: standardEndEventId,
        sessionId: standardSessionId,
        eventType: "end",
        occurredAt: standardEndedAt,
        tableId: preflight.tableAId,
        seatNo: 1,
        ...eventBase,
      },
    })
    await tx.sessionEvent.create({
      data: {
        id: standard2StartEventId,
        sessionId: standardSession2Id,
        eventType: "start",
        occurredAt: standard2StartedAt,
        tableId: preflight.tableAId,
        seatNo: 4,
        ...eventBase,
      },
    })
    await tx.sessionEvent.create({
      data: {
        id: standard2EndEventId,
        sessionId: standardSession2Id,
        eventType: "end",
        occurredAt: standard2EndedAt,
        tableId: preflight.tableAId,
        seatNo: 4,
        ...eventBase,
      },
    })
    await tx.sessionEvent.create({
      data: {
        id: movementStartEventId,
        sessionId: movementSessionId,
        eventType: "start",
        occurredAt: movementStartedAt,
        tableId: preflight.tableAId,
        seatNo: 3,
        ...eventBase,
      },
    })
    await tx.sessionEvent.create({
      data: {
        id: movementTransferEventId,
        sessionId: movementSessionId,
        eventType: "transfer",
        occurredAt: movementTransferredAt,
        tableId: preflight.tableBId,
        seatNo: 2,
        ...eventBase,
      },
    })
    await tx.sessionEvent.create({
      data: {
        id: movementEndEventId,
        sessionId: movementSessionId,
        eventType: "end",
        occurredAt: movementEndedAt,
        tableId: preflight.tableBId,
        seatNo: 2,
        ...eventBase,
      },
    })

    await tx.exchangeMenu.create({
      data: {
        id: ids.exchangeMenu[0],
        name: "QA exchange menu",
        description: "QA run scoped exchange fixture",
        pricePoints: 500,
        category: "meal",
        status: "active",
        sortOrder: 999,
      },
    })
    await tx.pointExchangeRequest.create({
      data: {
        id: ids.pointExchangeRequest[0],
        playerId: activePlayerId,
        menuId: ids.exchangeMenu[0],
        pointsUsed: 500,
        status: "requested",
        requestedAt: shiftMinutes(now, -30),
      },
    })
    await tx.storeProduct.create({
      data: {
        id: ids.storeProduct[0],
        roomId: preflight.roomId,
        name: "QA store product",
        description: "QA run scoped purchase fixture",
        pricePoints: 300,
        category: "meal",
        stockQuantity: 9,
        status: "active",
        sortOrder: 999,
        createdByStaffId: staffId,
      },
    })
    await tx.paymentQrToken.create({
      data: {
        id: ids.paymentQrToken[0],
        playerId: activePlayerId,
        activePlayerKey: null,
        shortCode: "99000001",
        activeShortCode: null,
        expiresAt: shiftMinutes(now, 10),
        usedAt: now,
      },
    })
    await tx.pointPurchase.create({
      data: {
        id: ids.pointPurchase[0],
        playerId: activePlayerId,
        productId: ids.storeProduct[0],
        roomId: preflight.roomId,
        productName: "QA store product",
        productCategory: "meal",
        pointsUsed: 300,
        status: "completed",
        paymentNonce: ids.paymentQrToken[0],
        idempotencyKey: `${ids.pointPurchase[0]}-idempotency`,
        requestHash: `${ids.pointPurchase[0]}-request-hash`,
        processedByStaffId: staffId,
        stockConsumed: true,
        pointsExpireAt: shiftMinutes(now, 30 * 24 * 60),
        purchasedAt: now,
      },
    })

    const pointFixtures = [
      { id: ids.pointLedgerEntry[0], status: "pending", pointsDelta: 500, balanceAfter: 0, sessionId: null },
      { id: ids.pointLedgerEntry[1], status: "pending", pointsDelta: 600, balanceAfter: 0, sessionId: standardSessionId },
      { id: ids.pointLedgerEntry[2], status: "approved", pointsDelta: 700, balanceAfter: 700, sessionId: standardSessionId },
      { id: ids.pointLedgerEntry[3], status: "applied", pointsDelta: 800, balanceAfter: 1500, sessionId: movementSessionId },
      { id: ids.pointLedgerEntry[4], status: "rejected", pointsDelta: 900, balanceAfter: 1500, sessionId: null },
    ]
    for (const point of pointFixtures) {
      const confirmed = point.status === "approved" || point.status === "applied"
      await tx.pointLedgerEntry.create({
        data: {
          id: point.id,
          playerId: activePlayerId,
          entryType: "grant",
          pointsDelta: point.pointsDelta,
          balanceAfter: point.balanceAfter,
          relatedSessionId: point.sessionId,
          relatedRuleId: pointRuleId,
          relatedPurchaseId: point.status === "applied" ? ids.pointPurchase[0] : null,
          sourcePaymentTokenId: point.status === "applied" ? ids.paymentQrToken[0] : null,
          idempotencyKey: `${point.id}-idempotency`,
          status: point.status,
          approvedByActorType: confirmed ? "admin" : null,
          approvedByActorId: confirmed ? adminId : null,
          approvedAt: confirmed ? shiftMinutes(now, -10) : null,
          effectiveAt: shiftMinutes(now, -10),
          sourceRoomId: preflight.roomId,
          createdByActorType: "admin",
          createdByActorId: adminId,
          note: `QA ${point.status} fixture`,
        },
      })
    }

    await tx.unapprovedPointAllocation.create({
      data: {
        id: ids.unapprovedPointAllocation[0],
        playerId: pendingPlayerId,
        promotionId: primaryPromotionId,
        totalPoints: 1000,
        remainingPoints: 1000,
        pointsPerHour: 100,
        requiredHours: 10,
        completedHours: 0,
        status: "active",
        activatedAt: now,
      },
    })
    await tx.playerAvailability.create({
      data: {
        id: ids.playerAvailability[0],
        playerId: kycPlayerId,
        countryId: preflight.countryId,
        startDate: new Date(`${dateOnly(now, 7)}T00:00:00.000Z`),
        endDate: new Date(`${dateOnly(now, 21)}T00:00:00.000Z`),
        timeSlots: ["afternoon", "evening"],
      },
    })
    await tx.playerAvailability.create({
      data: {
        id: ids.playerAvailability[1],
        playerId: activePlayerId,
        countryId: preflight.countryId,
        startDate: new Date(`${dateOnly(now, -20)}T00:00:00.000Z`),
        endDate: new Date(`${dateOnly(now, -3)}T00:00:00.000Z`),
        timeSlots: ["night"],
      },
    })
    await tx.favoritePromotion.create({
      data: { id: ids.favoritePromotion[0], playerId: activePlayerId, promotionId: secondaryPromotionId },
    })
    await tx.playerCard.create({
      data: {
        id: ids.playerCard[0],
        playerId: activePlayerId,
        roomId: preflight.roomId,
        cardNumber: `QA-${manifest.runId}`,
        registeredByActorType: "shop_staff",
        registeredByActorId: staffId,
      },
    })
    await tx.paymentCodeRateLimit.create({
      data: { staffId, windowStartedAt: shiftMinutes(now, -5), attemptCount: 0, blockedUntil: null },
    })
  })
}

export async function seedQaData(options: SeedQaDataOptions = {}): Promise<SeedQaDataResult> {
  const env = options.env ?? process.env
  if (env.DATABASE_URL?.trim()) {
    assertNotProduction(env.DATABASE_URL, env.PRODUCTION_DB_FINGERPRINTS, env.PGPORT, env.PGHOST, env.PGHOSTADDR)
  }
  const repoRoot = options.repoRoot ?? resolveGitWorktreeRoot(process.cwd())
  const validated = validateQaEnvironment(env, repoRoot, { requireRoomId: true })
  await ensureManifestDestination(validated.manifestPath, repoRoot)

  const hasManifest = await manifestExists(validated.manifestPath)
  const existingManifest = hasManifest ? await loadQaManifest(validated.manifestPath) : undefined
  if (existingManifest) assertManifestMatchesEnvironment(existingManifest, validated)
  const manifest = existingManifest ?? buildQaManifest(validated.runId, validated.expectedFingerprint, options.now ?? new Date())
  const seedPassword = existingManifest ? undefined : env.QA_SEED_PASSWORD?.trim()
  if (!existingManifest && !seedPassword) {
    throw new QaSafetyError("QA_SEED_PASSWORD is required for a new seed run")
  }

  const db = (options.createClient ?? createPrismaClient)(validated.databaseUrl)
  try {
    const preflight = await runPreflight(db, validated.roomId!)
    const existingRows = await readRunScopedRows(db, manifest)
    if (existingManifest) {
      assertManifestDatabaseMatch(manifest, existingRows)
      return { idempotent: true, manifest }
    }
    if (QA_ENTITY_NAMES.some((entity) => existingRows[entity].length !== 0)) {
      throw new QaSafetyError("QA manifest/database mismatch: run-scoped rows exist without the exact manifest")
    }

    const passwordHash = await (options.hashPassword ?? ((password) => hashPassword(password, 12)))(seedPassword!)
    try {
      await createFixtures(db, manifest, preflight, passwordHash, options.now ?? new Date())
    } catch {
      throw new QaSafetyError("QA seed transaction failed; all transaction writes were rolled back")
    }

    try {
      await writeQaManifestAtomically(validated.manifestPath, manifest)
    } catch {
      try {
        await deleteManifestRows(db, manifest)
      } catch {
        throw new QaSafetyError("QA manifest write failed; compensating cleanup also failed")
      }
      throw new QaSafetyError("QA manifest write failed; compensating cleanup completed")
    }

    return { idempotent: false, manifest }
  } finally {
    await db.$disconnect()
  }
}

export async function runSeedCli(
  options: SeedQaDataOptions = {},
  writeOutput: (line: string) => void = console.log,
): Promise<void> {
  const result = await seedQaData(options)
  const env = options.env ?? process.env
  writeOutput(formatConnectionSummary(env.DATABASE_URL ?? ""))
  writeOutput(JSON.stringify({ idempotent: result.idempotent, counts: result.manifest.counts }))
}

if (typeof require !== "undefined" && require.main === module) {
  runSeedCli().catch((error) => {
    console.error(safeQaErrorMessage(error, "QA seed failed without exposing connection details"))
    process.exitCode = 1
  })
}
