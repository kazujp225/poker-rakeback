"use server"

import { z } from "zod"
import { db } from "@/lib/db"
import type { Prisma } from "@/generated/prisma/client"
import { requireAdmin, requireAuth, requireRole, requireShopStaff, requireShopContext } from "@/lib/auth/require-role"
import { zSeatNo } from "@/lib/validations/common"
import { isRealIsoDate } from "@/lib/validations/date-range"
import type { ActionResult } from "./types"
import { calculatePlayerBalance, lockPlayerBalance } from "@/lib/points/balance"
import { assertPointBalanceRange } from "@/lib/points/balance-limits"
import {
  calculateRatePlaySegments,
  minutesAtRates,
  reconcileRatePlaySegments,
  selectRateScopedRule,
} from "@/lib/points/rate-segments"
import { getPointRuleTargetRateLabels } from "@/lib/points/rule-rates"
import {
  calculateSessionMinutes,
  type SessionTimelineEvent,
} from "@/lib/sessions/session-minutes"
import { addDays, dateKey, zonedMidnightUtc, FALLBACK_TIMEZONE } from "@/lib/time/zoned-date"
import { withSerializableRetry } from "@/lib/db/serializable-retry"
import {
  MAX_SESSION_MINUTES,
  validateSessionSpan,
} from "@/lib/sessions/session-span"
import { lockRoomSeating } from "@/lib/sessions/seating-lock"
import { lockActiveCountry } from "@/lib/countries/active-country"
import { AppError, userFacingMessage } from "@/lib/errors"
import { PLAYER_BACKDATE_LIMIT_MINUTES, sessionUsedSeatSince } from "@/lib/sessions/start-backdate"

import { achievementIdempotencyKey, ledgerMarker, appendLedgerAuditNote, parseAchievementProvenanceHeader, eligibleSessionPromotions, applySessionPoints } from "@/lib/sessions/settlement"
import { sessionLocalDays, visitOverlapsSession } from "@/lib/promo/visit-overlap"
import { sessionVisibleOnApplication } from "@/lib/sessions/selected-promo"
import { classifySessionGrant, planPromoRowRemoval } from "@/lib/sessions/promo-row-removal"
import { SCHEDULED_END_EVENT, scheduledEnd, boundedEndTime, validateScheduledEnd } from "@/lib/sessions/scheduled-end"

import { finishDueSession } from "@/lib/sessions/auto-end"

import { isTimedCash } from "@/lib/sessions/timed-cash"
import { PROMO_APPLICATION_APPROVED_STATUSES } from "@/lib/promo/application-period"

type SessionActor = Awaited<ReturnType<typeof requireAuth>>

async function rejectForSessionRecalculation(
  tx: any,
  entries: Array<{ id: string; note: string | null; entryType: string }>,
  sessionId: string,
  user: SessionActor,
  now: Date,
) {
  const auditLine = `${ledgerMarker("system-recalc", sessionId)} ${ledgerMarker("actor", `${user.role}:${user.id}`)}`
  for (const entry of entries) {
    const rejected = await tx.pointLedgerEntry.updateMany({
      where: {
        id: entry.id,
        status: "pending",
        entryType: { in: ["grant", "grant_bonus"] },
      },
      data: {
        status: "rejected",
        approvedByActorType: user.role,
        approvedByActorId: user.id,
        approvedAt: now,
        note: appendLedgerAuditNote(entry.note, auditLine),
      },
    })
    if (rejected.count !== 1) {
      throw new AppError("再計算対象ポイントの却下が競合しました")
    }
  }
}

async function appendSessionCreditAdjustment(
  tx: any,
  original: { id: string; playerId: string; pointsDelta: number },
  sessionId: string,
  user: SessionActor,
  now: Date,
  balanceAfter: number,
) {
  if (!Number.isSafeInteger(balanceAfter) || balanceAfter < 0) {
    throw new AppError("セッション調整の残高が不正です")
  }
  const idempotencyKey = `sys:session-recalc:${sessionId}:original:${original.id}`
  const pointsDelta = -original.pointsDelta
  const originalMarker = ledgerMarker("original-entry", original.id)
  const note =
    `${ledgerMarker("system-recalc", sessionId)} ${originalMarker} ` +
    `${ledgerMarker("actor", `${user.role}:${user.id}`)} ` +
    ledgerMarker("balance-after", String(balanceAfter))

  await tx.pointLedgerEntry.createMany({
    data: [{
      playerId: original.playerId,
      entryType: "adjust",
      pointsDelta,
      balanceAfter,
      relatedSessionId: sessionId,
      idempotencyKey,
      status: "applied",
      approvedByActorType: user.role,
      approvedByActorId: user.id,
      approvedAt: now,
      createdByActorType: user.role,
      createdByActorId: user.id,
      effectiveAt: now,
      note,
    }],
    skipDuplicates: true,
  })

  const adjustment = await tx.pointLedgerEntry.findUnique({
    where: { idempotencyKey },
    select: {
      playerId: true,
      entryType: true,
      pointsDelta: true,
      relatedSessionId: true,
      idempotencyKey: true,
      status: true,
      balanceAfter: true,
      approvedByActorType: true,
      approvedByActorId: true,
      approvedAt: true,
      createdByActorType: true,
      createdByActorId: true,
      effectiveAt: true,
      note: true,
    },
  })
  assertSessionCreditAdjustment(adjustment, original, sessionId)
}

function assertSessionCreditAdjustment(
  adjustment: any,
  original: { id: string; playerId: string; pointsDelta: number },
  sessionId: string,
) {
  const idempotencyKey = `sys:session-recalc:${sessionId}:original:${original.id}`
  const originalMarker = ledgerMarker("original-entry", original.id)
  const approvedAt = adjustment?.approvedAt
  const effectiveAt = adjustment?.effectiveAt
  const actorType = adjustment?.approvedByActorType
  const actorId = adjustment?.approvedByActorId
  const expectedNote =
    typeof actorType === "string" &&
    typeof actorId === "string" &&
    Number.isSafeInteger(adjustment?.balanceAfter) &&
    adjustment.balanceAfter >= 0
      ? `${ledgerMarker("system-recalc", sessionId)} ${originalMarker} ` +
        `${ledgerMarker("actor", `${actorType}:${actorId}`)} ` +
        ledgerMarker("balance-after", String(adjustment.balanceAfter))
      : null
  if (
    !adjustment ||
    adjustment.playerId !== original.playerId ||
    adjustment.entryType !== "adjust" ||
    adjustment.pointsDelta !== -original.pointsDelta ||
    adjustment.relatedSessionId !== sessionId ||
    adjustment.idempotencyKey !== idempotencyKey ||
    adjustment.status !== "applied" ||
    !Number.isSafeInteger(adjustment.balanceAfter) ||
    adjustment.balanceAfter < 0 ||
    !expectedNote ||
    adjustment.note !== expectedNote ||
    adjustment.createdByActorType !== actorType ||
    adjustment.createdByActorId !== actorId ||
    !(approvedAt instanceof Date) ||
    !(effectiveAt instanceof Date) ||
    approvedAt.getTime() !== effectiveAt.getTime()
  ) {
    throw new AppError("セッション調整の重複識別が既存台帳と一致しません")
  }
}

async function assertSessionAccess(
  client: any,
  user: SessionActor,
  session: { playerId: string; roomId: string },
) {
  if (user.role === "admin") {
    const admin = await client.admin.findFirst({
      where: { id: user.id, status: "active" },
      select: { id: true },
    })
    if (!admin) throw new AppError("管理者アカウントが無効です")
    return
  }
  if (user.role === "player") {
    if (session.playerId !== user.id) {
      throw new AppError("他のプレイヤーのセッションは操作できません")
    }
    const player = await client.player.findFirst({
      where: { id: user.id, status: "active" },
      select: { id: true },
    })
    if (!player) throw new AppError("プレイヤーアカウントが無効です")
    return
  }
  if (user.role === "shop_staff" && user.scopeId === session.roomId) {
    const staff = await client.shopStaff.findFirst({
      where: {
        id: user.id,
        roomId: session.roomId,
        status: "active",
      },
      select: { id: true },
    })
    if (staff) return
  }
  throw new AppError("このセッションを操作する権限がありません")
}


// ---------------------------------------------------------------------------
// Start Session
// ---------------------------------------------------------------------------

// 稼働で既存ポイントの有効期限を延長するために必要な最低稼働分数。
// 支払金額の集計で1回に読むセッションの上限。
const SHOP_BILLING_SESSION_LIMIT = 5000


// 管理者が業務上さかのぼって稼働を登録できる上限。
const ADMIN_BACKDATE_LIMIT_MINUTES = 90

const startSessionSchema = z.object({
  roomId: z.string().min(1),
  tableId: z.string().min(1),
  seatNo: zSeatNo,
  startedAt: z.string().datetime(),
  // プレイヤーは端末時計を使わず「何分前に開始したか」だけを申告する。
  startedMinutesAgo: z.number().int().min(0).max(PLAYER_BACKDATE_LIMIT_MINUTES).optional(),
  playerId: z.string().min(1).optional(),
  // 複数レートのテーブルで選んだレート。未指定ならテーブルの既定レートを使う。
  rateOptionId: z.string().min(1).max(191).optional(),
  promoApplicationId: z.string().min(1).max(191).optional(),
  scheduledEndAt: z.string().datetime().optional(),
})

export async function startSession(
  input: z.infer<typeof startSessionSchema>,
): Promise<ActionResult<{ sessionId: string }>> {
  const user = await requireAuth()
  if (user.role !== "player" && user.role !== "admin") {
    return { success: false, error: "プレイヤーまたは管理者のみセッションを開始できます" }
  }

  const parsed = startSessionSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: "入力内容を確認してください" }
  }

  const { roomId, tableId, seatNo, startedAt, startedMinutesAgo, playerId: inputPlayerId, rateOptionId } = parsed.data

  let playerId: string
  const requestedStartedAt = new Date(startedAt)
  if (Number.isNaN(requestedStartedAt.getTime())) {
    return { success: false, error: "入力内容を確認してください" }
  }

  // プレイヤーが送る開始時刻（端末時計）は信用しない。遡りはサーバー時刻から
  // PLAYER_BACKDATE_LIMIT_MINUTES 分以内の申告だけを認め、ポイント水増しの幅を抑える。
  // 業務上のより長いバックデートは管理者のみ、過去 ADMIN_BACKDATE_LIMIT_MINUTES 以内に限る。
  const serverNow = new Date()
  let effectiveStartedAt = serverNow
  const playerBackdateMinutes = user.role === "player" ? (startedMinutesAgo ?? 0) : 0
  if (playerBackdateMinutes > 0) {
    effectiveStartedAt = new Date(serverNow.getTime() - playerBackdateMinutes * 60 * 1000)
  }
  if (user.role === "admin") {
    const minAllowedMs = serverNow.getTime() - ADMIN_BACKDATE_LIMIT_MINUTES * 60 * 1000
    if (
      requestedStartedAt.getTime() > serverNow.getTime() ||
      requestedStartedAt.getTime() < minAllowedMs
    ) {
      return {
        success: false,
        error: `開始時刻は現在時刻から${ADMIN_BACKDATE_LIMIT_MINUTES}分前までの過去のみ指定できます`,
      }
    }
    effectiveStartedAt = requestedStartedAt
  }

  let scheduledEndAt: Date | null = null

  if (user.role === "player") {
    playerId = user.id
  } else {
    if (!inputPlayerId) {
      return { success: false, error: "管理者はplayerIdを指定してください" }
    }
    playerId = inputPlayerId
  }

  try {
    const session = await db.$transaction(async (tx) => {
      let selectedPromoApplicationId: string | null = null
      await lockRoomSeating(tx, roomId)
      const [activePlayer, activeAdmin] = await Promise.all([
        tx.player.findFirst({
          where: { id: playerId, status: "active" },
          select: { id: true },
        }),
        user.role === "admin"
          ? tx.admin.findFirst({
              where: { id: user.id, status: "active" },
              select: { id: true },
            })
          : Promise.resolve({ id: user.id }),
      ])
      if (!activePlayer) throw new AppError("プレイヤーアカウントが無効です")
      if (!activeAdmin) throw new AppError("管理者アカウントが無効です")

      // Check no active session
      const existing = await tx.session.findFirst({
        where: {
          playerId,
          status: { in: ["active", "on_break"] },
        },
      })
      if (existing) {
        throw new AppError("既にアクティブなセッションがあります")
      }

      // active の一意制約は終了済みセッションとの時間帯重複を防げないため、
      // 開始時刻より後に終了した稼働があれば拒否する。
      const overlapping = await tx.session.findFirst({
        where: {
          playerId,
          status: { not: "voided" },
          endedAt: { gt: effectiveStartedAt },
        },
        select: { id: true },
      })
      if (overlapping) {
        throw new AppError("既存の稼働時間と重複する開始時刻です")
      }

      const table = await tx.pokerTable.findFirst({
        where: {
          id: tableId,
          roomId,
          status: "active",
          room: { status: "active" },
        },
        include: {
          room: { select: { countryId: true, country: { select: { timezone: true } } } },
          rateOption: true,
          rateOptions: { where: { status: "active" } },
        },
      })
      if (!table) {
        throw new AppError("選択したテーブルが見つかりません")
      }
      await lockActiveCountry(tx, table.room.countryId)
      // 選んだレートは、このテーブルに割り当て済みの有効なレートに限る。
      // 既定レートで代用すると、バイインや稼働のポイントが別レートの設定で計算される。
      const tableRates = [...table.rateOptions, ...(table.rateOption ? [table.rateOption] : [])]
      const rateOption = rateOptionId
        ? tableRates.find((rate) => rate.id === rateOptionId)
        : table.rateOption
      if (rateOptionId && !rateOption) {
        throw new AppError("選択したレートはこのテーブルで使えません。レートを選び直してください")
      }
      if (!rateOption || rateOption.status !== "active") {
        throw new AppError("このテーブルの固定レートが未設定です。店舗スタッフへ確認してください")
      }
      const rateLabel = rateOption.label
      const rateAmountMinor = rateOption.amountMinor
      const currencyCode = rateOption.currencyCode
      if (user.role === "player") {
        const roomTimezone = table.room.country?.timezone ?? FALLBACK_TIMEZONE
        const sessionDate = dateKey(effectiveStartedAt.getTime(), roomTimezone)
        const today = dateKey(serverNow.getTime(), roomTimezone)
        const approvals = await tx.promoApplication.findMany({
          where: {
            playerId,
            adminStatus: "approved",
            ...(parsed.data.promoApplicationId ? { id: parsed.data.promoApplicationId } : {}),
            visitStartDate: { lte: sessionDate },
            visitEndDate: { gte: today },
            // 非公開にした特典では稼働を始められないようにする。
            promotion: {
              status: "active",
              AND: [
                { OR: [{ displayStart: null }, { displayStart: { lte: new Date(`${sessionDate}T00:00:00.000Z`) } }] },
                { OR: [{ displayEnd: null }, { displayEnd: { gte: new Date(`${today}T00:00:00.000Z`) } }] },
              ],
            },
          },
          include: {
            promotion: {
              select: {
                targetAllRooms: true,
                targetRoomIds: true,
                pointCampaign: { select: {
                  status: true, startDate: true, endDate: true,
                  rules: { where: { type: "per_buyin", status: "active" } },
                } },
              },
            },
          },
        })
        // 店舗一覧と同じく「全店舗」は申込国に限定し、残存する個別IDへはfallbackしない。
        const approvedForThisRoom = approvals.some(
          (approval) =>
            approval.promotion?.targetAllRooms
              ? approval.countryId === table.room.countryId
              : approval.promotion?.targetRoomIds.includes(roomId),
        )
        if (!approvedForThisRoom) {
          throw new AppError("この店舗で管理者承認済みの特典申込がありません。特典申込を送信し承認を受けてください。")
        }
        if (parsed.data.promoApplicationId) {
          const chosen = approvals.find((approval) =>
            approval.promotion?.targetAllRooms
              ? approval.countryId === table.room.countryId
              : approval.promotion?.targetRoomIds.includes(roomId),
          )
          if (!chosen) {
            throw new AppError("この店舗で管理者承認済みの特典申込がありません。特典申込を送信し承認を受けてください。")
          }
          selectedPromoApplicationId = chosen.id
        }
        const timed = approvals.some(approval => {
          const applies = approval.promotion?.targetAllRooms
            ? approval.countryId === table.room.countryId
            : approval.promotion?.targetRoomIds.includes(roomId)
          // Time-limit configuration is the currently offered mode, matching the
          // confirmation UI even when the player backdates across midnight.
          return applies && isTimedCash(approval.promotion?.pointCampaign, roomId, rateLabel, today)
        })
        if (timed) {
          if (!parsed.data.scheduledEndAt) throw new AppError("終了予定時刻を入力してください")
          scheduledEndAt = new Date(parsed.data.scheduledEndAt)
          const error = validateScheduledEnd(scheduledEndAt, effectiveStartedAt, serverNow)
          if (error) throw new AppError(error)
        }
      }
      if (user.role === "admin" && parsed.data.promoApplicationId) {
        const applications = await tx.promoApplication.findMany({
          where: {
            id: parsed.data.promoApplicationId,
            playerId,
            adminStatus: { in: PROMO_APPLICATION_APPROVED_STATUSES },
          },
          include: {
            promotion: { select: { status: true, targetAllRooms: true, targetRoomIds: true } },
          },
        })
        const chosen = applications.find((approval) =>
          approval.promotion?.status === "active" &&
          (approval.promotion.targetAllRooms
            ? approval.countryId === table.room.countryId
            : approval.promotion.targetRoomIds.includes(roomId)),
        )
        if (!chosen) throw new AppError("選択した特典ではこの店舗の稼働を開始できません")
        selectedPromoApplicationId = chosen.id
      }
      if (seatNo > table.seatCount) {
        throw new AppError("選択した席番号がテーブルの席数を超えています")
      }

      // DB の部分ユニークインデックスだけに依存せず、分かりやすい重複エラーを返す。
      // 同時実行時の最終防衛は one_player_per_seat インデックスが担う。
      const occupied = await tx.session.findFirst({
        where: {
          currentTableId: tableId,
          currentSeatNo: seatNo,
          status: { in: ["active", "on_break"] },
        },
      })
      if (occupied) {
        throw new AppError("この席は別のプレイヤーが使用中です。席をタップして押し忘れ報告を送ってください")
      }

      if (effectiveStartedAt < serverNow) {
        // 遡った時間帯に同じ席を別のプレイヤーが使っていたら、二重の稼働になるため拒否する。
        // 席移動で離れた席も対象にするため、このテーブルに着席したことのある稼働の履歴から判定する。
        const seatCandidates = await tx.session.findMany({
          where: {
            // テーブルはルームに属するので、ルームで絞って既存の索引を使う。
            roomId,
            playerId: { not: playerId },
            status: { not: "voided" },
            OR: [{ endedAt: null }, { endedAt: { gt: effectiveStartedAt } }],
            events: { some: { tableId } },
          },
          select: {
            endedAt: true,
            events: {
              select: { eventType: true, occurredAt: true, tableId: true, seatNo: true },
              orderBy: { occurredAt: "asc" },
            },
          },
        })
        const usedMeanwhile = seatCandidates.some((candidate) =>
          sessionUsedSeatSince(candidate.events, candidate.endedAt, { tableId, seatNo }, effectiveStartedAt),
        )
        if (usedMeanwhile) {
          throw new AppError("指定した開始時刻以降に、この席は別のプレイヤーが使用していました。開始時刻を見直してください")
        }
      }

      const newSession = await tx.session.create({
        data: {
          playerId,
          roomId,
          status: "active",
          startedAt: effectiveStartedAt,
          currentTableId: tableId,
          currentRateLabel: rateLabel,
          currentRateAmountMinor: rateAmountMinor,
          currentCurrencyCode: currencyCode,
          currentSeatNo: seatNo,
          promoApplicationId: selectedPromoApplicationId,
        },
      })

      await tx.sessionEvent.create({
        data: {
          sessionId: newSession.id,
          eventType: "start",
          occurredAt: effectiveStartedAt,
          tableId,
          rateLabel,
          rateAmountMinor,
          currencyCode,
          seatNo,
          performedByActorType: user.role === "admin" ? "admin" : "player",
          performedByActorId: user.id,
          ...(playerBackdateMinutes > 0
            ? { note: `プレイヤーが開始時刻を申告（開始操作の${playerBackdateMinutes}分前）` }
            : {}),
        },
      })

      if (scheduledEndAt) {
        // Future schedule is a durable event; timeline calculators ignore this event type.
        if (scheduledEndAt <= new Date()) throw new AppError("終了予定時刻を過ぎました。入力し直してください")
        await tx.sessionEvent.create({ data: {
          sessionId: newSession.id, eventType: SCHEDULED_END_EVENT, occurredAt: scheduledEndAt,
          performedByActorType: user.role, performedByActorId: user.id,
          note: "プレイヤー指定の自動終了予定",
        } })
      }

      // 稼働開始は1回目のバイイン。バイインでポイントが付く特典の対象なら、その分の申請を自動で作る。
      // 対象外の稼働（稼働時間で付与する特典など）では、承認しても0ptの申請を増やさない。
      let startsWithBuyin: boolean
      try {
        const grants = await buyinGrants(tx, {
          playerId,
          rateLabel,
          session: {
            startedAt: effectiveStartedAt,
            roomId,
            room: table.room,
            promoApplicationId: selectedPromoApplicationId,
          },
        })
        startsWithBuyin = grants.length > 0
      } catch {
        // 付与ポイントの設定不備は承認画面で気づけるよう、申請は作って稼働開始は止めない。
        startsWithBuyin = true
      }
      if (startsWithBuyin) {
        await tx.sessionBuyin.create({
          data: {
            sessionId: newSession.id,
            playerId,
            occurredAt: effectiveStartedAt,
            rateLabel,
            rateAmountMinor,
            currencyCode,
            status: "pending",
          },
        })
      }

      return newSession
    })

    return { success: true, data: { sessionId: session.id } }
  } catch (e) {
    console.error("[sessions.startSession]", {
      actorId: user.id,
      playerId,
      tableId,
      code: (e as { code?: string })?.code,
      message: e instanceof Error ? e.message : String(e),
    })
    return { success: false, error: userFacingMessage(e, "セッション開始に失敗しました") }
  }
}

// ---------------------------------------------------------------------------
// Pause (Break)
// ---------------------------------------------------------------------------

export async function pauseSession(sessionId: string): Promise<ActionResult> {
  const user = await requireAuth()

  try {
    await db.$transaction(async (tx) => {
      const session = await tx.session.findUnique({ where: { id: sessionId } })
      if (!session) throw new AppError("セッションが見つかりません")
      await assertSessionAccess(tx, user, session)
      if (session.status !== "active") throw new AppError("アクティブなセッションのみ休憩できます")

      const updated = await tx.session.updateMany({
        where: { id: sessionId, status: "active", events: { none: { eventType: SCHEDULED_END_EVENT, occurredAt: { lte: new Date() } } } },
        data: { status: "on_break" },
      })
      if (updated.count !== 1) throw new AppError("セッション状態が変更されました")

      await tx.sessionEvent.create({
        data: {
          sessionId,
          eventType: "break",
          occurredAt: new Date(),
          performedByActorType: user.role,
          performedByActorId: user.id,
        },
      })
    })

    return { success: true, data: undefined }
  } catch (e) {
    console.error("[sessions.pauseSession]", {
      actorId: user.id,
      sessionId,
      code: (e as { code?: string })?.code,
      message: e instanceof Error ? e.message : String(e),
    })
    return { success: false, error: userFacingMessage(e, "休憩の開始に失敗しました") }
  }
}

// ---------------------------------------------------------------------------
// Resume
// ---------------------------------------------------------------------------

export async function resumeSession(sessionId: string): Promise<ActionResult> {
  const user = await requireAuth()

  try {
    await db.$transaction(async (tx) => {
      const session = await tx.session.findUnique({ where: { id: sessionId } })
      if (!session) throw new AppError("セッションが見つかりません")
      await assertSessionAccess(tx, user, session)
      if (session.status !== "on_break") throw new AppError("休憩中のセッションのみ再開できます")

      const updated = await tx.session.updateMany({
        where: { id: sessionId, status: "on_break", events: { none: { eventType: SCHEDULED_END_EVENT, occurredAt: { lte: new Date() } } } },
        data: { status: "active" },
      })
      if (updated.count !== 1) throw new AppError("セッション状態が変更されました")

      await tx.sessionEvent.create({
        data: {
          sessionId,
          eventType: "resume",
          occurredAt: new Date(),
          performedByActorType: user.role,
          performedByActorId: user.id,
        },
      })
    })

    return { success: true, data: undefined }
  } catch (e) {
    console.error("[sessions.resumeSession]", {
      actorId: user.id,
      sessionId,
      code: (e as { code?: string })?.code,
      message: e instanceof Error ? e.message : String(e),
    })
    return { success: false, error: userFacingMessage(e, "セッション再開に失敗しました") }
  }
}

// ---------------------------------------------------------------------------
// End Session
// ---------------------------------------------------------------------------

// 稼働終了時とバイイン承認時で、申込・訪問期間・店舗の適用条件を共有する。
export async function endSession(sessionId: string): Promise<ActionResult> {
  const user = await requireAuth()

  try {
    await withSerializableRetry(() => db.$transaction(async (tx) => {
      const snapshot = await tx.session.findUnique({ where: { id: sessionId } })
      if (!snapshot) throw new AppError("セッションが見つかりません")
      await assertSessionAccess(tx, user, snapshot)

      // ロック順は players → sessions。待機前の履歴を時間計算に使わない。
      // sessions の行ロックは休憩・再開・席移動の更新とも競合するため、
      // 履歴再取得から終了イベント保存まで状態遷移が割り込まない。
      await lockPlayerBalance(tx, snapshot.playerId)
      await tx.$queryRaw`SELECT "id" FROM "sessions" WHERE "id" = ${sessionId} FOR UPDATE`
      const session = await tx.session.findUnique({
        where: { id: sessionId },
        include: { events: { orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }, { id: "asc" }] } },
      })
      if (!session || session.playerId !== snapshot.playerId || session.roomId !== snapshot.roomId) {
        throw new AppError("セッションの最新状態を確認できません")
      }
      if (session.status !== "active" && session.status !== "on_break") {
        throw new AppError("アクティブまたは休憩中のセッションのみ終了できます")
      }

      const now = boundedEndTime(session.events, new Date())
      const { totalPlayMinutes, totalBreakMinutes } = calculateSessionMinutes(
        session.events.filter(event => event.occurredAt <= now),
        now,
      )

      const closed = await tx.session.updateMany({
        where: {
          id: sessionId,
          status: { in: ["active", "on_break"] },
        },
        data: {
          status: "completed",
          endedAt: now,
          totalPlayMinutes,
          totalBreakMinutes,
          endedByActorType: user.role,
          endedByActorId: user.id,
        },
      })
      if (closed.count !== 1) {
        throw new AppError("セッションはすでに終了処理されています")
      }

      await tx.sessionEvent.create({
        data: {
          sessionId,
          eventType: "end",
          occurredAt: now,
          performedByActorType: user.role,
          performedByActorId: user.id,
        },
      })

      // Update player last active
      await tx.player.update({
        where: { id: session.playerId },
        data: { lastActiveAt: now },
      })

      // ポイント自動計算・適用
      if (totalPlayMinutes && totalPlayMinutes > 0) {
        await applySessionPoints(tx, session.playerId, sessionId, totalPlayMinutes, now)
      }
    }))

    return { success: true, data: undefined }
  } catch (e) {
    console.error("[sessions.endSession]", {
      actorId: user.id,
      sessionId,
      code: (e as { code?: string })?.code,
      message: e instanceof Error ? e.message : String(e),
    })
    return { success: false, error: userFacingMessage(e, "セッション終了に失敗しました") }
  }
}

// ---------------------------------------------------------------------------
// Player session-time correction request
// ---------------------------------------------------------------------------

const SESSION_CORRECTION_NOTE_PREFIX = "session_correction_v1:"

const sessionCorrectionNoteSchema = z.object({
  startedAt: z.string().datetime(),
  totalBreakMinutes: z.number().int().nonnegative(),
  reason: z.string().max(500).optional(),
  originalStartedAt: z.string().datetime().optional(),
  originalEndedAt: z.string().datetime().nullable().optional(),
  originalPlayMinutes: z.number().int().nonnegative().optional(),
  originalBreakMinutes: z.number().int().nonnegative().optional(),
})

function decodeSessionCorrectionNote(note: string | null | undefined) {
  if (!note?.startsWith(SESSION_CORRECTION_NOTE_PREFIX)) return null
  try {
    return sessionCorrectionNoteSchema.parse(
      JSON.parse(note.slice(SESSION_CORRECTION_NOTE_PREFIX.length)),
    )
  } catch {
    return null
  }
}

function encodeSessionCorrectionNote(input: z.infer<typeof sessionCorrectionNoteSchema>) {
  return `${SESSION_CORRECTION_NOTE_PREFIX}${JSON.stringify(input)}`
}

const sessionCorrectionRequestSchema = z.object({
  sessionId: z.string().min(1),
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime(),
  totalBreakMinutes: z.number().int().nonnegative(),
  reason: z.string().trim().max(500).optional(),
})

// プレイヤーが終了済みの稼働の開始・休憩・終了時刻の修正を申請する。
// 時刻とポイントは管理者の「稼働時間修正」で承認した時に書き換わる。
export async function requestSessionCorrection(
  input: z.infer<typeof sessionCorrectionRequestSchema>,
): Promise<ActionResult> {
  const user = await requireAuth()
  if (user.role !== "player") {
    return { success: false, error: "プレイヤーのみ申請できます" }
  }
  const parsed = sessionCorrectionRequestSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: "開始・休憩・終了時刻を確認してください" }
  }

  const startedAt = new Date(parsed.data.startedAt)
  const endedAt = new Date(parsed.data.endedAt)
  if (endedAt > new Date()) {
    return { success: false, error: "終了時刻は現在時刻以前にしてください" }
  }
  if (startedAt > endedAt) {
    return { success: false, error: "開始時刻は終了時刻以前にしてください" }
  }
  const totalPlayMinutes =
    Math.floor((endedAt.getTime() - startedAt.getTime()) / 60_000) - parsed.data.totalBreakMinutes
  if (totalPlayMinutes < 0) {
    return { success: false, error: "休憩時間は開始から終了までの時間以内にしてください" }
  }
  const spanError = validateSessionSpan({
    startedAt,
    endedAt,
    totalPlayMinutes,
    totalBreakMinutes: parsed.data.totalBreakMinutes,
  })
  if (spanError) return { success: false, error: spanError }

  try {
    await db.$transaction(async (tx) => {
      const session = await tx.session.findUnique({
        where: { id: parsed.data.sessionId },
        include: { events: { where: { eventType: "end_request" }, select: { id: true } } },
      })
      if (!session || session.playerId !== user.id) throw new Error("稼働が見つかりません")
      if (!["completed", "force_closed"].includes(session.status)) {
        throw new Error("終了した稼働だけ修正を申請できます")
      }
      if (session.events.length > 0) {
        throw new Error("この稼働の修正はすでに申請中です")
      }

      await tx.sessionEvent.create({
        data: {
          sessionId: session.id,
          eventType: "end_request",
          occurredAt: endedAt,
          performedByActorType: "player",
          performedByActorId: user.id,
          note: encodeSessionCorrectionNote({
            startedAt: startedAt.toISOString(),
            totalBreakMinutes: parsed.data.totalBreakMinutes,
            reason: parsed.data.reason || "開始・休憩・終了時刻の修正依頼",
            originalStartedAt: session.startedAt.toISOString(),
            originalEndedAt: session.endedAt?.toISOString() ?? null,
            originalPlayMinutes: session.totalPlayMinutes ?? 0,
            originalBreakMinutes: session.totalBreakMinutes ?? 0,
          }),
        },
      })
    })
    return { success: true, data: undefined }
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : "修正申請に失敗しました" }
  }
}

// ---------------------------------------------------------------------------
// Force End (admin/shop_staff)
// ---------------------------------------------------------------------------

export async function forceEndSession(sessionId: string, note?: string): Promise<ActionResult> {
  const user = await requireAuth()
  if (user.role === "player") {
    return { success: false, error: "管理者またはスタッフのみ強制終了できます" }
  }

  try {
    await withSerializableRetry(() => db.$transaction(async (tx) => {
      const snapshot = await tx.session.findUnique({ where: { id: sessionId } })
      if (!snapshot) throw new AppError("セッションが見つかりません")
      await assertSessionAccess(tx, user, snapshot)

      // ロック順は players → sessions。待機前の履歴を時間計算に使わない。
      // sessions の行ロックは休憩・再開・席移動の更新とも競合するため、
      // 履歴再取得から終了イベント保存まで状態遷移が割り込まない。
      await lockPlayerBalance(tx, snapshot.playerId)
      await tx.$queryRaw`SELECT "id" FROM "sessions" WHERE "id" = ${sessionId} FOR UPDATE`
      const session = await tx.session.findUnique({
        where: { id: sessionId },
        include: { events: { orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }, { id: "asc" }] } },
      })
      if (!session || session.playerId !== snapshot.playerId || session.roomId !== snapshot.roomId) {
        throw new AppError("セッションの最新状態を確認できません")
      }
      if (session.status !== "active" && session.status !== "on_break") {
        throw new AppError("アクティブまたは休憩中のセッションのみ強制終了できます")
      }

      const now = boundedEndTime(session.events, new Date())
      const { totalPlayMinutes, totalBreakMinutes } = calculateSessionMinutes(
        session.events.filter(event => event.occurredAt <= now),
        now,
      )

      const closed = await tx.session.updateMany({
        where: {
          id: sessionId,
          status: { in: ["active", "on_break"] },
        },
        data: {
          status: "force_closed",
          endedAt: now,
          totalPlayMinutes,
          totalBreakMinutes,
          endedByActorType: user.role,
          endedByActorId: user.id,
        },
      })
      if (closed.count !== 1) {
        throw new AppError("セッションはすでに終了処理されています")
      }

      await tx.sessionEvent.create({
        data: {
          sessionId,
          eventType: "force_end",
          occurredAt: now,
          performedByActorType: user.role,
          performedByActorId: user.id,
          note,
        },
      })

      await tx.player.update({
        where: { id: session.playerId },
        data: { lastActiveAt: now },
      })

      // ポイント自動計算・適用
      if (totalPlayMinutes && totalPlayMinutes > 0) {
        await applySessionPoints(tx, session.playerId, sessionId, totalPlayMinutes, now)
      }
    }))

    return { success: true, data: undefined }
  } catch (e) {
    console.error("[sessions.forceEndSession]", {
      actorId: user.id,
      sessionId,
      code: (e as { code?: string })?.code,
      message: e instanceof Error ? e.message : String(e),
    })
    return { success: false, error: userFacingMessage(e, "強制終了に失敗しました") }
  }
}

// ---------------------------------------------------------------------------
// Seat Change
// ---------------------------------------------------------------------------

const seatChangeSchema = z.object({
  sessionId: z.string().min(1),
  tableId: z.string().min(1),
  seatNo: zSeatNo,
  // レートの中身はこの後 DB の登録内容と完全一致で照合する。ここで金額0や通貨表記を弾くと、
  // 開始はできた（開始は DB のレートをそのまま使う）レートへ戻す・移る変更だけが
  // 「入力内容を確認してください」で止まるため、形だけを確かめる。
  rateLabel: z.string().min(1).max(100).optional(),
  rateAmountMinor: z.number().int().nonnegative().optional(),
  currencyCode: z.string().min(1).max(10).optional(),
}).refine(
  (value) => {
    const supplied = [
      value.rateLabel,
      value.rateAmountMinor,
      value.currencyCode,
    ].filter((item) => item !== undefined).length
    return supplied === 0 || supplied === 3
  },
  { message: "レート情報はすべて指定してください" },
)

export async function changeSeat(
  input: z.infer<typeof seatChangeSchema>,
): Promise<ActionResult> {
  const user = await requireAuth()
  const parsed = seatChangeSchema.safeParse(input)
  if (!parsed.success) {
    // どの項目で止まったかをログに残す（値そのものは出さない）。
    console.error("[sessions.changeSeat] invalid input", {
      actorId: user.id,
      issues: parsed.error.issues.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.code}`),
    })
    return { success: false, error: "入力内容を確認してください" }
  }

  const { sessionId, tableId, seatNo, rateLabel, rateAmountMinor, currencyCode } = parsed.data

  try {
    await db.$transaction(async (tx) => {
      let session = await tx.session.findUnique({ where: { id: sessionId } })
      if (!session) throw new AppError("セッションが見つかりません")
      await assertSessionAccess(tx, user, session)
      await lockRoomSeating(tx, session.roomId)
      session = await tx.session.findUnique({ where: { id: sessionId } })
      if (!session) throw new AppError("セッションが見つかりません")
      // staffTransferSeat は on_break も許可しているため、共有関数側で条件を揃える。
      // 占有チェックと one_player_per_seat 制約は on_break も対象なので安全。
      if (!["active", "on_break"].includes(session.status)) {
        throw new AppError("終了済みのセッションです")
      }

      const table = await tx.pokerTable.findFirst({
        where: {
          id: tableId,
          roomId: session.roomId,
          status: "active",
          room: { status: "active" },
        },
        include: { rateOption: true, rateOptions: { where: { status: "active" } } },
      })
      if (!table) throw new AppError("選択したテーブルが見つかりません")
      if (seatNo > table.seatCount) {
        throw new AppError("選択した席番号がテーブルの席数を超えています")
      }
      // プレイヤー自身の変更では、移動先テーブルに割り当て済みのレートしか選べない。
      // レートでポイントが変わるため、店舗のどのレートでも名乗れる状態にはしない。
      if (user.role === "player") {
        const nextRateLabel = rateLabel ?? session.currentRateLabel
        const nextRateAmount = rateAmountMinor ?? session.currentRateAmountMinor
        const tableRates = [...table.rateOptions, ...(table.rateOption?.status === "active" ? [table.rateOption] : [])]
        if (!tableRates.some((rate) => rate.label === nextRateLabel && rate.amountMinor === nextRateAmount)) {
          throw new AppError("選択したレートはこのテーブルで使えません。レートを選び直してください")
        }
      }
      const occupied = await tx.session.findFirst({
        where: {
          id: { not: session.id },
          currentTableId: tableId,
          currentSeatNo: seatNo,
          status: { in: ["active", "on_break"] },
        },
        select: { id: true },
      })
      if (occupied) throw new AppError("この席は別のプレイヤーが使用中です")

      if (
        rateLabel !== undefined &&
        rateAmountMinor !== undefined &&
        currencyCode !== undefined
      ) {
        const rate = await tx.rateOption.findFirst({
          where: {
            roomId: session.roomId,
            label: rateLabel,
            amountMinor: rateAmountMinor,
            currencyCode,
            status: "active",
          },
          select: { id: true },
        })
        if (!rate) {
          throw new AppError("選択したレートが見つからないか、内容が変更されています")
        }
      }

      const isTransfer = tableId !== session.currentTableId
      const eventType = isTransfer ? "transfer" : "seat_change"

      const updated = await tx.session.updateMany({
        where: { id: sessionId, status: { in: ["active", "on_break"] }, events: { none: { eventType: SCHEDULED_END_EVENT, occurredAt: { lte: new Date() } } } },
        data: {
          currentTableId: tableId,
          currentSeatNo: seatNo,
          ...(rateLabel !== undefined && { currentRateLabel: rateLabel }),
          ...(rateAmountMinor !== undefined && { currentRateAmountMinor: rateAmountMinor }),
          ...(currencyCode !== undefined && { currentCurrencyCode: currencyCode }),
        },
      })

      if (updated.count !== 1) throw new AppError("終了済みのセッションです")

      await tx.sessionEvent.create({
        data: {
          sessionId,
          eventType,
          occurredAt: new Date(),
          tableId,
          seatNo,
          rateLabel: rateLabel ?? session.currentRateLabel,
          rateAmountMinor: rateAmountMinor ?? session.currentRateAmountMinor,
          currencyCode: currencyCode ?? session.currentCurrencyCode,
          performedByActorType: user.role,
          performedByActorId: user.id,
        },
      })
    })

    return { success: true, data: undefined }
  } catch (e) {
    console.error("[sessions.changeSeat]", {
      actorId: user.id,
      sessionId,
      code: (e as { code?: string })?.code,
      message: e instanceof Error ? e.message : String(e),
    })
    return { success: false, error: userFacingMessage(e, "席変更に失敗しました") }
  }
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export async function getActiveSession(playerId: string) {
  const user = await requireAuth()
  if (user.role === "player" && user.id !== playerId) {
    throw new Error("他のプレイヤーのセッションは閲覧できません")
  }
  if (user.role === "shop_staff") {
    if (!user.scopeId) throw new Error("店舗スコープが設定されていません")
    const staff = await db.shopStaff.findFirst({
      where: { id: user.id, roomId: user.scopeId, status: "active" },
      select: { id: true },
    })
    if (!staff) throw new Error("店舗アカウントが無効です")
  }

  return db.session.findFirst({
    where: {
      playerId,
      status: { in: ["active", "on_break"] },
      ...(user.role === "shop_staff" ? { roomId: user.scopeId } : {}),
    },
    include: {
      room: { include: { country: { select: { timezone: true } } } },
      currentTable: true,
      events: { orderBy: { occurredAt: "asc" } },
    },
  })
}

export async function getSessionDetail(sessionId: string) {
  const user = await requireAuth()
  const session = await db.session.findUnique({
    where: { id: sessionId },
    include: {
      player: {
        select: {
          id: true,
          screenName: true,
          email: true,
          realNameAlpha: true,
          phone: true,
          dateOfBirth: true,
          status: true,
          registrationStage: true,
        },
      },
      room: true,
      currentTable: true,
      events: { orderBy: { occurredAt: "asc" } },
      ledger: {
        orderBy: { createdAt: "desc" },
      },
    },
  })
  if (!session) return null
  await assertSessionAccess(db, user, session)

  // プレイヤーの過去のポイント付与履歴も一緒に取得
  const playerPointHistory = await db.pointLedgerEntry.findMany({
    where: {
      playerId: session.playerId,
      entryType: { in: ["grant", "grant_bonus", "point2_activate"] },
    },
    orderBy: { createdAt: "desc" },
    take: 20,
    include: {
      relatedSession: {
        select: { id: true, room: { select: { name: true } } },
      },
    },
  })

  return {
    ...session,
    playerPointHistory,
  }
}

export async function getPlayerSessionHistory(playerId: string, limit = 10) {
  const user = await requireAuth()
  if (user.role === "player" && user.id !== playerId) {
    throw new Error("他のプレイヤーのセッション履歴は閲覧できません")
  }
  if (user.role === "shop_staff") {
    if (!user.scopeId) throw new Error("店舗スコープが設定されていません")
    const staff = await db.shopStaff.findFirst({
      where: { id: user.id, roomId: user.scopeId, status: "active" },
      select: { id: true },
    })
    if (!staff) throw new Error("店舗アカウントが無効です")
  }

  return db.session.findMany({
    where: {
      playerId,
      status: { in: ["completed", "force_closed"] },
      ...(user.role === "shop_staff" ? { roomId: user.scopeId } : {}),
    },
    orderBy: { startedAt: "desc" },
    take: Number.isFinite(limit) ? Math.min(Math.max(Math.trunc(limit), 1), 100) : 10,
    include: {
      // 時刻は店舗の国のタイムゾーンで表示・修正申請するため、国のタイムゾーンも返す。
      room: { include: { country: { select: { timezone: true } } } },
      currentTable: true,
      events: {
        where: { eventType: "end_request" },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  })
}

export async function getActiveSessionWithDetails(playerId: string) {
  const user = await requireAuth()
  if (user.role === "player" && user.id !== playerId) {
    throw new Error("他のプレイヤーのセッションは閲覧できません")
  }
  if (user.role === "shop_staff") {
    if (!user.scopeId) throw new Error("店舗スコープが設定されていません")
    const staff = await db.shopStaff.findFirst({
      where: { id: user.id, roomId: user.scopeId, status: "active" },
      select: { id: true },
    })
    if (!staff) throw new Error("店舗アカウントが無効です")
  }

  const session = await db.session.findFirst({
    where: {
      playerId,
      status: { in: ["active", "on_break"] },
      ...(user.role === "shop_staff" ? { roomId: user.scopeId } : {}),
    },
    include: {
      room: { include: { country: { select: { timezone: true } } } },
      currentTable: true,
      events: { orderBy: { occurredAt: "asc" } },
    },
  })
  if (!session) return null
  const deadline = scheduledEnd(session.events)
  if (deadline && deadline <= new Date() && await finishDueSession(session.id)) return null
  return { ...session, buyinEnabled: await sessionAcceptsBuyins(db as unknown as Prisma.TransactionClient, session) }
}

/**
 * この稼働でバイインを申請できるか。今のレートにバイインで付与する特典（時限式キャッシュ）が
 * 当たる時だけ true。稼働時間で付与する特典だけの稼働では、バイインの申請は不要。
 */
async function sessionAcceptsBuyins(
  tx: Prisma.TransactionClient,
  session: { playerId: string; currentRateLabel: string | null } & Parameters<typeof eligibleSessionPromotions>[2],
) {
  try {
    const grants = await buyinGrants(tx, { playerId: session.playerId, rateLabel: session.currentRateLabel, session })
    return grants.length > 0
  } catch {
    // 付与ポイントの設定不備は承認画面で気づけるよう、申請は受け付ける。
    return true
  }
}

export async function getAdminActiveSessions() {
  await requireAdmin()

  const sessions = await db.session.findMany({
    where: { status: { in: ["active", "on_break"] } },
    include: {
      player: {
        select: {
          id: true,
          screenName: true,
          realNameAlpha: true,
          email: true,
        },
      },
      room: { select: { id: true, name: true, country: { select: { timezone: true } } } },
      currentTable: { select: { id: true, name: true } },
    },
    orderBy: { startedAt: "asc" },
  })

  return sessions.map((session) => ({
    id: session.id,
    status: session.status,
    startedAt: session.startedAt.toISOString(),
    player: session.player,
    room: { id: session.room.id, name: session.room.name },
    // 開始時刻は店舗の国の現地時刻で表示する。
    roomTimezone: session.room.country?.timezone ?? null,
    table: session.currentTable,
    seatNo: session.currentSeatNo,
    rateLabel: session.currentRateLabel,
    rateAmountMinor: session.currentRateAmountMinor,
    currencyCode: session.currentCurrencyCode,
  }))
}

export type AdminSessionCorrectionRequest = {
  id: string
  sessionId: string
  sessionStatus: string
  requestedAt: string
  requestedEndedAt: string
  requestedStartedAt: string
  reason: string
  currentEndedAt: string | null
  currentPlayMinutes: number
  currentBreakMinutes: number
  requestedPlayMinutes: number
  requestedBreakMinutes: number
  playMinutesDifference: number
  startedAt: string
  /** 店舗の国のタイムゾーン（IANA）。時刻は店舗の現地時刻で表示する。 */
  roomTimezone: string | null
  player: {
    id: string
    screenName: string
    realNameAlpha: string
    email: string | null
  }
  room: {
    id: string
    name: string
  }
  table: {
    id: string
    name: string
  } | null
  seatNo: number | null
  rateLabel: string | null
  rateAmountMinor: number | null
  currencyCode: string | null
}

function calculateRequestedSessionMinutes(
  events: SessionTimelineEvent[],
  startedAt: Date,
  requestedEndedAt: Date,
) {
  const timeline = events.filter(
    (event) =>
      event.occurredAt <= requestedEndedAt &&
      !["end", "force_end"].includes(event.eventType),
  )

  if (!timeline.some((event) => event.eventType === "start")) {
    timeline.unshift({ eventType: "start", occurredAt: startedAt })
  }

  return calculateSessionMinutes(timeline, requestedEndedAt)
}

export async function getPendingSessionCorrectionRequests(): Promise<
  AdminSessionCorrectionRequest[]
> {
  await requireAdmin()

  const requests = await db.sessionEvent.findMany({
    where: { eventType: "end_request" },
    include: {
      session: {
        include: {
          player: {
            select: {
              id: true,
              screenName: true,
              realNameAlpha: true,
              email: true,
            },
          },
          room: { select: { id: true, name: true, country: { select: { timezone: true } } } },
          currentTable: { select: { id: true, name: true } },
          events: {
            select: { eventType: true, occurredAt: true },
            orderBy: [
              { occurredAt: "asc" },
              { createdAt: "asc" },
            ],
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    // 未処理は eventType="end_request" のまま（承認で end_request_approved に変わる）。
    // ponytail: 上限200件。滞留がこれを超えるならページングを足す。
    take: 200,
  })

  return requests.map((request) => {
    const session = request.session
    const correction = decodeSessionCorrectionNote(request.note)
    const requestedStartedAt = correction
      ? new Date(correction.startedAt)
      : session.startedAt
    const corrected = correction
      ? {
          totalBreakMinutes: correction.totalBreakMinutes,
          totalPlayMinutes: Math.max(
            0,
            Math.floor(
              (request.occurredAt.getTime() - requestedStartedAt.getTime()) / 60_000,
            ) - correction.totalBreakMinutes,
          ),
        }
      : calculateRequestedSessionMinutes(
          session.events,
          session.startedAt,
          request.occurredAt,
        )
    const currentPlayMinutes =
      correction?.originalPlayMinutes ?? session.totalPlayMinutes ?? 0
    const currentBreakMinutes =
      correction?.originalBreakMinutes ?? session.totalBreakMinutes ?? 0
    const currentStartedAt = correction?.originalStartedAt ?? session.startedAt.toISOString()
    const currentEndedAt = correction?.originalEndedAt !== undefined
      ? correction.originalEndedAt
      : session.endedAt?.toISOString() ?? null

    return {
      id: request.id,
      sessionId: session.id,
      sessionStatus: session.status,
      requestedAt: request.createdAt.toISOString(),
      requestedEndedAt: request.occurredAt.toISOString(),
      requestedStartedAt: requestedStartedAt.toISOString(),
      reason: correction?.reason ?? request.note ?? "終了時刻の修正依頼",
      currentEndedAt,
      currentPlayMinutes,
      currentBreakMinutes,
      requestedPlayMinutes: corrected.totalPlayMinutes,
      requestedBreakMinutes: corrected.totalBreakMinutes,
      playMinutesDifference: corrected.totalPlayMinutes - currentPlayMinutes,
      startedAt: currentStartedAt,
      roomTimezone: session.room.country?.timezone ?? null,
      player: session.player,
      room: { id: session.room.id, name: session.room.name },
      table: session.currentTable,
      seatNo: session.currentSeatNo,
      rateLabel: session.currentRateLabel,
      rateAmountMinor: session.currentRateAmountMinor,
      currencyCode: session.currentCurrencyCode,
    }
  })
}

export async function rejectSessionCorrectionRequest(requestId: string): Promise<ActionResult> {
  try {
    const admin = await requireAdmin()
    const parsed = z.string().trim().min(1).max(191).safeParse(requestId)
    if (!parsed.success) return { success: false, error: "申請を選択してください" }

    const request = await db.sessionEvent.findFirst({
      where: { id: parsed.data, eventType: "end_request" },
      select: { sessionId: true, session: { select: { playerId: true } } },
    })
    if (!request) return { success: false, error: "申請はすでに処理済みか、見つかりません" }

    await db.$transaction(async (tx) => {
      // 承認処理と同じロックで直列化し、承認と却下の両方が成立することを防ぐ。
      await lockPlayerBalance(tx, request.session.playerId)
      const updated = await tx.sessionEvent.updateMany({
        where: { id: parsed.data, sessionId: request.sessionId, eventType: "end_request" },
        data: {
          eventType: "end_request_rejected",
          editedByActorType: "admin",
          editedByActorId: admin.id,
          editedAt: new Date(),
        },
      })
      if (updated.count !== 1) throw new AppError("申請はすでに処理済みです")
    })
    return { success: true, data: undefined }
  } catch (error) {
    console.error("[sessions.rejectSessionCorrectionRequest]", error)
    return { success: false, error: userFacingMessage(error, "稼働時間修正申請の却下に失敗しました") }
  }
}

export async function approveSessionCorrectionRequest(
  requestId: string,
  options?: { skipAutoRecalculation?: boolean },
): Promise<ActionResult<{ sessionId: string }>> {
  try {
    await requireAdmin()
    if (!requestId) {
      return { success: false, error: "申請を選択してください" }
    }

    const request = await db.sessionEvent.findFirst({
      where: { id: requestId, eventType: "end_request" },
      include: {
        session: {
          include: {
            events: {
              select: { eventType: true, occurredAt: true },
              orderBy: [
                { occurredAt: "asc" },
                { createdAt: "asc" },
              ],
            },
          },
        },
      },
    })
    if (!request) {
      return { success: false, error: "申請はすでに処理済みか、見つかりません" }
    }

    const session = request.session
    const correction = decodeSessionCorrectionNote(request.note)
    const requestedStartedAt = correction
      ? new Date(correction.startedAt)
      : session.startedAt
    if (request.occurredAt < requestedStartedAt) {
      return { success: false, error: "申請終了時刻が開始時刻より前です" }
    }
    if (
      !session.currentRateLabel ||
      session.currentRateAmountMinor === null ||
      !session.currentCurrencyCode
    ) {
      return {
        success: false,
        error: "セッションのレート情報が不足しているため承認できません",
      }
    }

    const corrected = correction
      ? {
          totalBreakMinutes: correction.totalBreakMinutes,
          totalPlayMinutes:
            Math.floor(
              (request.occurredAt.getTime() - requestedStartedAt.getTime()) / 60_000,
            ) - correction.totalBreakMinutes,
        }
      : calculateRequestedSessionMinutes(
          session.events,
          session.startedAt,
          request.occurredAt,
        )
    if (corrected.totalPlayMinutes < 0) {
      return { success: false, error: "申請休憩時間が開始から終了までの時間を超えています" }
    }
    // updateSessionLog と同じ検証を通す（別経路から同じ不正が入るため）。
    const spanError = validateSessionSpan({
      startedAt: requestedStartedAt,
      endedAt: request.occurredAt,
      totalPlayMinutes: corrected.totalPlayMinutes,
      totalBreakMinutes: corrected.totalBreakMinutes,
    })
    if (spanError) {
      return { success: false, error: spanError }
    }
    const result = await updateSessionLog({
      sessionId: session.id,
      endRequestId: request.id,
      startedAt: requestedStartedAt.toISOString(),
      endedAt: request.occurredAt.toISOString(),
      rateLabel: session.currentRateLabel,
      rateAmountMinor: session.currentRateAmountMinor,
      currencyCode: session.currentCurrencyCode,
      totalPlayMinutes: corrected.totalPlayMinutes,
      totalBreakMinutes: corrected.totalBreakMinutes,
      manualPointAdjustment: options?.skipAutoRecalculation === true,
    })
    if (!result.success) return result

    return { success: true, data: { sessionId: session.id } }
  } catch (e) {
    console.error("[sessions.approveSessionCorrectionRequest]", e)
    return {
      success: false,
      error: userFacingMessage(e, "稼働時間修正申請の承認に失敗しました"),
    }
  }
}

export async function getFloorSnapshot(roomId: string) {
  const user = await requireShopContext(roomId)
  if (user.role === "shop_staff") {
    const staff = await db.shopStaff.findFirst({
      where: { id: user.id, roomId, status: "active" },
      select: { id: true },
    })
    if (!staff) throw new Error("店舗アカウントが無効です")
  }

  const tables = await db.pokerTable.findMany({
    where: { roomId, status: "active" },
    orderBy: { sortOrder: "asc" },
  })

  const activeSessions = await db.session.findMany({
    where: {
      roomId,
      status: { in: ["active", "on_break"] },
    },
    include: {
      player: { select: { id: true, screenName: true } },
    },
  })

  return { tables, activeSessions }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Master data queries for session start UI
// ---------------------------------------------------------------------------

/** プレイヤーが管理者からプロモ承認されている国の店舗一覧を返す。 */
export async function getApprovedRoomsForPlayer(playerId: string) {
  const user = await requireAuth()
  if (
    user.role !== "admin" &&
    (user.role !== "player" || user.id !== playerId)
  ) {
    throw new Error("このプレイヤーの承認店舗を閲覧する権限がありません")
  }

  const approvals = await db.promoApplication.findMany({
    where: {
      playerId,
      adminStatus: { in: PROMO_APPLICATION_APPROVED_STATUSES },
      // 非公開にした特典の店舗は稼働開始の候補に出さない。
      promotion: { status: "active" },
    },
    include: {
      promotion: {
        select: {
          targetAllRooms: true,
          targetRoomIds: true,
        },
      },
    },
  })

  if (approvals.length === 0) {
    return []
  }

  // 1. 全店舗対象は申込国の店舗だけ、個別対象は指定店舗だけに限定する。
  const allRoomCountryIds = [
    ...new Set(
      approvals
        .filter((app) => app.promotion?.targetAllRooms)
        .map((app) => app.countryId)
        .filter(Boolean),
    ),
  ]
  const specificRoomIds = [
    ...new Set(
      approvals.flatMap((app) =>
        app.promotion?.targetAllRooms ? [] : (app.promotion?.targetRoomIds ?? []),
      ),
    ),
  ]

  if (specificRoomIds.length === 0 && allRoomCountryIds.length === 0) return []

  return db.pokerRoom.findMany({
    where: {
      status: "active",
      country: { status: "active" },
      OR: [
        ...(specificRoomIds.length > 0 ? [{ id: { in: specificRoomIds } }] : []),
        ...(allRoomCountryIds.length > 0
          ? [{ countryId: { in: allRoomCountryIds } }]
          : []),
      ],
    },
    include: { country: true },
    orderBy: { name: "asc" },
  })
}

/** アクティブな国一覧 */
export async function getActiveCountries() {
  await requireRole("admin", "shop_staff", "player")
  return db.country.findMany({
    where: { status: "active" },
    orderBy: { name: "asc" },
  })
}

/** 指定ルームのアクティブなテーブル一覧 */
export async function getTablesForRoom(roomId: string) {
  await requireRole("admin", "shop_staff", "player")
  return db.pokerTable.findMany({
    where: { roomId, status: "active" },
    include: { rateOption: true, rateOptions: true },
    orderBy: { sortOrder: "asc" },
  })
}

/**
 * 現場でテーブルの席数が増えた場合に、座席マップから1席追加する。
 * 管理者と、自店舗を担当する店舗スタッフのみ操作可能。
 */
export async function addSeatToTable(
  tableId: string,
): Promise<ActionResult<{ seatCount: number }>> {
  const user = await requireAuth()

  try {
    const table = await db.pokerTable.findUnique({
      where: { id: tableId },
      select: {
        id: true,
        roomId: true,
        seatCount: true,
        status: true,
        room: { select: { countryId: true } },
      },
    })
    if (!table || table.status !== "active") {
      return { success: false, error: "テーブルが見つかりません" }
    }

    if (user.role === "shop_staff" && user.scopeId !== table.roomId) {
      return { success: false, error: "この店舗のテーブルは変更できません" }
    }
    if (user.role === "player") {
      return { success: false, error: "席の追加は店舗スタッフまたは管理者のみ行えます" }
    }
    if (!["shop_staff", "admin"].includes(user.role)) {
      return { success: false, error: "席を追加する権限がありません" }
    }

    return await db.$transaction(async (tx): Promise<ActionResult<{ seatCount: number }>> => {
      await lockRoomSeating(tx, table.roomId)
      const current = await tx.pokerTable.findFirst({
        where: { id: table.id, roomId: table.roomId, status: "active" },
        select: { id: true },
      })
      if (!current) return { success: false, error: "テーブルが見つかりません" }
      // 条件付き更新にして、同時操作があっても20席を超えないようにする。
      const updated = await tx.pokerTable.updateMany({
        where: { id: table.id, roomId: table.roomId, status: "active", seatCount: { lt: 20 } },
        data: { seatCount: { increment: 1 } },
      })
      if (updated.count === 0) {
        return { success: false, error: "追加できる席数は最大20席です" }
      }

      const next = await tx.pokerTable.findUniqueOrThrow({
        where: { id: table.id },
        select: { seatCount: true },
      })
      return { success: true, data: { seatCount: next.seatCount } }
    })
  } catch (e) {
    return { success: false, error: userFacingMessage(e, "席の追加に失敗しました") }
  }
}

/**
 * 店舗スタッフが現場の席数に合わせて、テーブル末尾の席を1席減らす。
 * 最後の席が使用中の場合は、稼働中プレイヤーを失わないように削減しない。
 */
export async function removeSeatFromTable(
  tableId: string,
): Promise<ActionResult<{ seatCount: number }>> {
  const staff = await requireShopStaff()

  try {
    const seatCount = await db.$transaction(async (tx) => {
      await lockRoomSeating(tx, staff.scopeId)
      const table = await tx.pokerTable.findFirst({
        where: { id: tableId, roomId: staff.scopeId, status: "active" },
        select: { id: true, seatCount: true },
      })
      if (!table) {
        throw new AppError("テーブルが見つかりません")
      }
      // テーブルマスタの席数（2〜20席）と下限を揃える。
      if (table.seatCount <= 2) {
        throw new AppError("減らせる席数は最低2席までです")
      }

      const occupiedLastSeat = await tx.session.findFirst({
        where: {
          currentTableId: table.id,
          currentSeatNo: table.seatCount,
          status: { in: ["active", "on_break"] },
        },
        select: { id: true },
      })
      if (occupiedLastSeat) {
        throw new AppError(`席 #${table.seatCount} は使用中のため減らせません`)
      }

      const updated = await tx.pokerTable.updateMany({
        where: {
          id: table.id,
          status: "active",
          seatCount: table.seatCount,
        },
        data: { seatCount: { decrement: 1 } },
      })
      if (updated.count === 0) {
        throw new AppError("席数が更新されています。画面を更新してください")
      }

      return table.seatCount - 1
    })

    return { success: true, data: { seatCount } }
  } catch (e) {
    return { success: false, error: userFacingMessage(e, "席の削減に失敗しました") }
  }
}

/** 指定ルームのアクティブなレートオプション一覧 */
export async function getRateOptionsForRoom(roomId: string) {
  await requireRole("admin", "shop_staff", "player")
  return db.rateOption.findMany({
    where: { roomId, status: "active" },
    orderBy: { sortOrder: "asc" },
  })
}

// ---------------------------------------------------------------------------
// Player — Seat availability / forgotten-end conflict report
// ---------------------------------------------------------------------------

export type PlayerOccupiedSeat = {
  sessionId: string
  tableId: string
  seatNo: number
  status: "active" | "on_break"
  isOwnSession: boolean
  conflictReported: boolean
}

/** 開始画面用。個人情報を含めず、指定ルームの使用中座席だけを返す。 */
export async function getPlayerOccupiedSeats(
  roomId: string,
): Promise<PlayerOccupiedSeat[]> {
  const user = await requireAuth()
  if (user.role !== "player") return []

  const sessions = await db.session.findMany({
    where: {
      roomId,
      currentTableId: { not: null },
      currentSeatNo: { not: null },
      status: { in: ["active", "on_break"] },
    },
    select: {
      id: true,
      playerId: true,
      currentTableId: true,
      currentSeatNo: true,
      status: true,
      events: {
        where: { eventType: "seat_conflict_report" },
        select: { id: true },
        take: 1,
      },
    },
  })

  return sessions.map((session) => ({
    sessionId: session.id,
    tableId: session.currentTableId!,
    seatNo: session.currentSeatNo!,
    status: session.status as "active" | "on_break",
    isOwnSession: session.playerId === user.id,
    conflictReported: session.events.length > 0,
  }))
}

const seatConflictReportSchema = z.object({
  sessionId: z.string().min(1),
  tableId: z.string().min(1),
  seatNo: zSeatNo,
})

/** 他プレイヤーの終了押し忘れと思われる座席を店舗へ報告する。 */
export async function reportSeatConflict(
  input: z.infer<typeof seatConflictReportSchema>,
): Promise<ActionResult> {
  const user = await requireAuth()
  if (user.role !== "player") {
    return { success: false, error: "プレイヤーのみ報告できます" }
  }

  const parsed = seatConflictReportSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "座席情報を確認してください" }

  try {
    await db.$transaction(async (tx) => {
      // 報告・終了・席移動と競合する行を先にロックし、待機後の状態を検証する。
      // この処理はプレイヤーや店舗のロックを追加取得しない。
      await tx.$queryRaw`SELECT "id" FROM "sessions" WHERE "id" = ${parsed.data.sessionId} FOR UPDATE`
      const occupied = await tx.session.findFirst({
        where: {
          id: parsed.data.sessionId,
          currentTableId: parsed.data.tableId,
          currentSeatNo: parsed.data.seatNo,
          status: { in: ["active", "on_break"] },
        },
        include: {
          events: {
            where: { eventType: "seat_conflict_report" },
            select: { id: true },
            take: 1,
          },
        },
      })
      if (!occupied) {
        throw new AppError("この席はすでに解放されています。画面を更新してください")
      }
      if (occupied.playerId === user.id) {
        throw new AppError("自分の稼働は稼働画面から開始・休憩・終了時刻の修正を申請してください")
      }
      if (occupied.events.length > 0) {
        throw new AppError("この席の押し忘れはすでに店舗へ報告済みです")
      }

      await tx.sessionEvent.create({
        data: {
          sessionId: occupied.id,
          eventType: "seat_conflict_report",
          occurredAt: new Date(),
          tableId: parsed.data.tableId,
          seatNo: parsed.data.seatNo,
          performedByActorType: "player",
          performedByActorId: user.id,
          note: "席の重複により次のプレイヤーが稼働を開始できないため確認依頼",
        },
      })
    }, { isolationLevel: "ReadCommitted" })

    return { success: true, data: undefined }
  } catch (e) {
    console.error("[sessions.reportSeatConflict]", e)
    return { success: false, error: userFacingMessage(e, "押し忘れ報告に失敗しました") }
  }
}

// ---------------------------------------------------------------------------
// Shop Staff — Floor Status (座席マップ用データ取得)
// ---------------------------------------------------------------------------

export type FloorTable = {
  id: string
  name: string
  seatCount: number
  sortOrder: number
  rateLabel: string | null
  rateAmountMinor: number | null
  rateCurrencyCode: string | null
  sessions: FloorSession[]
}

export type FloorSession = {
  id: string
  playerId: string
  playerName: string  // screenName
  playerRealName: string
  status: "active" | "on_break"
  startedAt: string
  currentSeatNo: number | null
  currentTableId: string | null
  currentRateLabel: string | null
  currentRateAmountMinor: number | null
  currentCurrencyCode: string | null
  seatConflictReportedAt: string | null
  /** 初期アンケートの回答（未回答なら空配列） */
  favoriteBuyinRanges: string[]
  frequentRegions: string[]
}

function stringArrayFromJson(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === "string")
}

export async function getRoomFloorStatus(roomId: string): Promise<FloorTable[]> {
  const user = await requireShopContext(roomId)
  if (user.role === "shop_staff") {
    const staff = await db.shopStaff.findFirst({
      where: { id: user.id, roomId, status: "active" },
      select: { id: true },
    })
    if (!staff) throw new Error("店舗アカウントが無効です")
  }

  const [tables, activeSessions] = await Promise.all([
    db.pokerTable.findMany({
      where: { roomId, status: "active" },
      orderBy: { sortOrder: "asc" },
      include: { rateOption: true },
    }),
    db.session.findMany({
      where: { roomId, status: { in: ["active", "on_break"] } },
      include: {
        player: {
          select: {
            id: true,
            screenName: true,
            realNameAlpha: true,
            onboardingAnswers: true,
          },
        },
        events: {
          where: { eventType: "seat_conflict_report" },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    }),
  ])

  return tables.map((table) => ({
    id: table.id,
    name: table.name,
    seatCount: table.seatCount,
    sortOrder: table.sortOrder,
    rateLabel: table.rateOption?.status === "active" ? table.rateOption.label : null,
    rateAmountMinor: table.rateOption?.status === "active" ? table.rateOption.amountMinor : null,
    rateCurrencyCode: table.rateOption?.status === "active" ? table.rateOption.currencyCode : null,
    sessions: activeSessions
      .filter((s) => s.currentTableId === table.id)
      .map((s) => {
        const survey = (s.player.onboardingAnswers ?? null) as Record<string, unknown> | null
        return {
        id: s.id,
        playerId: s.playerId,
        playerName: s.player.screenName,
        playerRealName: s.player.realNameAlpha,
        status: s.status as "active" | "on_break",
        startedAt: s.startedAt.toISOString(),
        currentSeatNo: s.currentSeatNo,
        currentTableId: s.currentTableId,
        currentRateLabel: s.currentRateLabel,
        currentRateAmountMinor: s.currentRateAmountMinor,
        currentCurrencyCode: s.currentCurrencyCode,
        seatConflictReportedAt: s.events[0]?.createdAt.toISOString() ?? null,
        favoriteBuyinRanges: stringArrayFromJson(survey?.favoriteBuyinRanges),
        frequentRegions: stringArrayFromJson(survey?.frequentRegions),
        }
      }),
  }))
}

// ---------------------------------------------------------------------------
// Shop Staff — Force Break (休憩にする)
// ---------------------------------------------------------------------------

export async function staffForceBreak(
  sessionId: string,
): Promise<ActionResult> {
  try {
    await requireShopStaff()
    return await pauseSession(sessionId)
  } catch (e) {
    console.error("[sessions.staffForceBreak]", e)
    return { success: false, error: userFacingMessage(e, "操作に失敗しました") }
  }
}

// ---------------------------------------------------------------------------
// Shop Staff — Force Resume (復帰させる)
// ---------------------------------------------------------------------------

export async function staffForceResume(
  sessionId: string,
): Promise<ActionResult> {
  try {
    await requireShopStaff()
    return await resumeSession(sessionId)
  } catch (e) {
    console.error("[sessions.staffForceResume]", e)
    return { success: false, error: userFacingMessage(e, "操作に失敗しました") }
  }
}

// ---------------------------------------------------------------------------
// Shop Staff — Force End (強制終了)
// ---------------------------------------------------------------------------

export async function staffForceEnd(sessionId: string): Promise<ActionResult> {
  try {
    await requireShopStaff()
    return await forceEndSession(sessionId, "店舗スタッフによる強制終了")
  } catch (e) {
    console.error("[sessions.staffForceEnd]", e)
    return { success: false, error: userFacingMessage(e, "操作に失敗しました") }
  }
}

// ---------------------------------------------------------------------------
// Shop Staff — Transfer Seat (席移動)
// ---------------------------------------------------------------------------

const transferSchema = z.object({
  sessionId: z.string().min(1),
  tableId: z.string().min(1),
  seatNo: zSeatNo,
})

export async function staffTransferSeat(
  input: z.infer<typeof transferSchema>,
): Promise<ActionResult> {
  const staff = await requireShopStaff()
  const parsed = transferSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }

  const {
    sessionId,
    tableId,
    seatNo,
  } = parsed.data

  try {
    const session = await db.session.findFirst({
      where: { id: sessionId, roomId: staff.scopeId },
    })
    if (!session) return { success: false, error: "セッションが見つかりません" }
    if (!["active", "on_break"].includes(session.status)) {
      return { success: false, error: "終了済みのセッションです" }
    }

    const table = await db.pokerTable.findFirst({
      where: { id: tableId, roomId: staff.scopeId, status: "active" },
      include: { rateOption: true },
    })
    if (!table?.rateOption || table.rateOption.status !== "active") {
      return { success: false, error: "移動先テーブルの固定レートを設定してください" }
    }
    return await changeSeat({
      sessionId,
      tableId,
      seatNo,
      rateLabel: table.rateOption.label,
      rateAmountMinor: table.rateOption.amountMinor,
      currencyCode: table.rateOption.currencyCode,
    })
  } catch (e) {
    console.error("[sessions.staffTransferSeat]", e)
    return { success: false, error: userFacingMessage(e, "席移動に失敗しました") }
  }
}

// ---------------------------------------------------------------------------
// Update Session Log & Recalculate Points
// ---------------------------------------------------------------------------

const updateSessionSchema = z
  .object({
    sessionId: z.string().min(1),
    endRequestId: z.string().min(1).optional(),
    startedAt: z.string().datetime(),
    endedAt: z.string().datetime(),
    rateLabel: z.string().min(1),
    rateAmountMinor: z.number().int().nonnegative(),
    currencyCode: z.string().length(3),
    totalPlayMinutes: z.number().int().min(0).max(MAX_SESSION_MINUTES),
    totalBreakMinutes: z.number().int().min(0).max(MAX_SESSION_MINUTES),
    manualPointAdjustment: z.boolean().optional(),
  })
  .refine((value) => validateSessionSpan(value) === null, {
    message: "稼働時間の指定が不正です",
  })

export async function updateSessionLog(
  input: z.infer<typeof updateSessionSchema>,
): Promise<ActionResult> {
  const user = await requireAuth()
  if (user.role !== "admin") {
    return { success: false, error: "セッションログを編集できるのは管理者のみです" }
  }
  const parsed = updateSessionSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }

  const {
    sessionId,
    endRequestId,
    startedAt,
    endedAt,
    rateLabel,
    rateAmountMinor,
    currencyCode,
    totalPlayMinutes,
    totalBreakMinutes,
    manualPointAdjustment,
  } = parsed.data

  try {
    const sessionSnapshot = await db.session.findUnique({
      where: { id: sessionId },
    })
    if (!sessionSnapshot) return { success: false, error: "セッションが見つかりません" }

    // 権限検証
    if (user.role !== "admin") {
      return { success: false, error: "編集権限がありません" }
    }
    if (manualPointAdjustment && user.role !== "admin") {
      return { success: false, error: "個別調整は管理者のみ実行できます" }
    }

    await db.$transaction(async (tx) => {
      // 残高を変更するQR決済・付与・承認と直列化する。
      // 確定済みポイントを物理削除して、既に使われた残高を巻き戻すことはしない。
      await lockPlayerBalance(tx, sessionSnapshot.playerId)
      const session = await tx.session.findUnique({
        where: { id: sessionId },
        include: { room: { include: { country: { select: { timezone: true } } } } },
      })
      if (!session || session.playerId !== sessionSnapshot.playerId) {
        throw new AppError("セッションの最新状態を確認できません")
      }
      if (session.status === "voided") {
        throw new AppError("取り消した稼働は編集できません")
      }
      await assertSessionAccess(tx, user, session)
      const sessionRoomTimezone = session.room?.country?.timezone ?? FALLBACK_TIMEZONE

      const recalculationAsOf = new Date()
      const closingActiveSession =
        session.status === "active" || session.status === "on_break"
      const pendingEndRequest = await tx.sessionEvent.findFirst({
        where: {
          sessionId,
          eventType: "end_request",
          ...(endRequestId ? { id: endRequestId } : {}),
        },
        select: { id: true },
      })
      if (endRequestId && !pendingEndRequest) {
        throw new AppError("申請はすでに処理済みです")
      }

      let pendingCredits: Array<{ id: string; note: string | null; entryType: string }> = []
      let confirmedOrdinaryCredits: Array<{
        id: string
        playerId: string
        pointsDelta: number
        expiresAt: Date | null
      }> = []
      let uncompensatedOrdinaryCredits = confirmedOrdinaryCredits
      let authoritativeBalance = 0

      const linkedCredits = await tx.pointLedgerEntry.findMany({
        where: { relatedSessionId: sessionId },
        select: {
          id: true,
          playerId: true,
          entryType: true,
          idempotencyKey: true,
          pointsDelta: true,
          expiresAt: true,
          status: true,
          note: true,
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      })
      if (linkedCredits.some((entry: any) => entry.playerId !== session.playerId)) {
        throw new AppError(
          "session-linked ledger rowのplayerがセッションと一致しないため自動再計算できません",
        )
      }

      if (!manualPointAdjustment) {
        // ミッション進捗は旧スキーマ上で「どのセッションが何時間消化したか」
        // を特定できないため、書き込み前に自動再計算を停止する。
        const progressedMission = await tx.unapprovedPointAllocation.findFirst({
          where: {
            playerId: session.playerId,
            status: { in: ["active", "completed"] },
            completedHours: { gt: 0 },
          },
          select: { id: true },
        })
        if (progressedMission) {
          throw new AppError(
            "プロモミッション進捗があるため、このセッションは自動再計算できません。管理者による個別調整が必要です",
          )
        }

        // ポイント付与判定(applySessionPoints)と同じ店舗ローカル日付基準で比較する。
        // UTC日付のままだと店舗ローカルの日付境界を跨ぐ時間帯で対象プロモ申込を取りこぼす。
        // 訪問期間に「少しでもかかる」稼働が対象なので、修正前後の開始日〜終了日で影響する申込を探す。
        const originalSessionDays = sessionLocalDays(session.startedAt, session.endedAt, sessionRoomTimezone)
        const proposedSessionDays = sessionLocalDays(new Date(startedAt), new Date(endedAt), sessionRoomTimezone)
        const playerApplications = await tx.promoApplication.findMany({
          where: { playerId: session.playerId },
          select: {
            id: true,
            visitStartDate: true,
            visitEndDate: true,
          },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        })
        const applicationsById = new Map(
          playerApplications.map((application: any) => [application.id, application]),
        )
        const affectedApplicationIds = new Set(
          playerApplications
            .filter((application: any) =>
              [originalSessionDays, proposedSessionDays].some(
                (days) => visitOverlapsSession(application, days),
              ),
            )
            .map((application: any) => application.id),
        )

        const achievementCredits = await tx.pointLedgerEntry.findMany({
          where: {
            playerId: session.playerId,
            entryType: "grant_bonus",
          },
          select: {
            id: true,
            playerId: true,
            entryType: true,
            idempotencyKey: true,
            pointsDelta: true,
            relatedSessionId: true,
            relatedRuleId: true,
            status: true,
            note: true,
          },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        })
        const pendingAchievementCredits: Array<{
          id: string
          note: string | null
          entryType: string
        }> = []
        for (const entry of achievementCredits) {
          const provenance = parseAchievementProvenanceHeader(entry.note)
          if (
            entry.playerId !== session.playerId ||
            !entry.idempotencyKey ||
            !entry.relatedSessionId ||
            !entry.relatedRuleId ||
            !provenance ||
            provenance.sessionId !== entry.relatedSessionId ||
            entry.idempotencyKey !== achievementIdempotencyKey(
              session.playerId,
              provenance.applicationId,
              entry.relatedRuleId,
              provenance.rewardKey,
            )
          ) {
            throw new AppError(
              "達成報酬の業務識別子または先頭provenanceを厳密に分類できないため自動再計算できません",
            )
          }
          if (!applicationsById.has(provenance.applicationId)) {
            throw new AppError(
              "達成報酬のプロモ申込が削除または不明なため自動再計算できません",
            )
          }
          if (!["pending", "rejected", "approved", "applied"].includes(entry.status)) {
            throw new AppError(
              "達成報酬の状態を厳密に分類できないため自動再計算できません",
            )
          }
          if (["approved", "applied"].includes(entry.status)) {
            throw new AppError(
              "現在設定だけでは影響範囲を限定できない確定済み達成報酬があるため自動再計算できません",
            )
          }
          if (entry.status === "pending") {
            const pinnedApplicationId = session.promoApplicationId
            if (pinnedApplicationId) {
              const forSelectedPromo = provenance.applicationId === pinnedApplicationId
              const fromThisSession = provenance.sessionId === sessionId
              // この稼働が他特典に作った保留、または選んだ特典の保留だけ却下して作り直す。
              // 別稼働・別特典の保留は、選択を狭めても落とさない。
              if (forSelectedPromo || fromThisSession) {
                pendingAchievementCredits.push(entry)
              } else if (!affectedApplicationIds.has(provenance.applicationId)) {
                throw new AppError(
                  "現在設定だけでは影響範囲を限定できない保留中達成報酬があるため自動再計算できません",
                )
              }
              continue
            }
            if (!affectedApplicationIds.has(provenance.applicationId)) {
              throw new AppError(
                "現在設定だけでは影響範囲を限定できない保留中達成報酬があるため自動再計算できません",
              )
            }
            pendingAchievementCredits.push(entry)
          }
        }

        const ordinaryCredits = linkedCredits.filter(
          (entry: any) =>
            entry.entryType === "grant" &&
            !entry.idempotencyKey?.startsWith("sys:buyin:") &&
            ["pending", "approved", "applied"].includes(entry.status),
        )
        const confirmedOrdinaryEntries = ordinaryCredits.filter((entry: any) =>
          ["approved", "applied"].includes(entry.status),
        )
        if (confirmedOrdinaryEntries.some((entry: any) => entry.pointsDelta <= 0)) {
          throw new AppError(
            "確定済み通常付与が正のポイントではないため自動再計算できません",
          )
        }
        pendingCredits = [
          ...ordinaryCredits.filter((entry: any) => entry.status === "pending"),
          ...pendingAchievementCredits,
        ]
        confirmedOrdinaryCredits = confirmedOrdinaryEntries
        if (
          confirmedOrdinaryCredits.some(
            (entry) => entry.expiresAt && entry.expiresAt <= recalculationAsOf,
          )
        ) {
          throw new AppError(
            "有効期限切れの確定ポイントがあるため自動再計算できません",
          )
        }

        uncompensatedOrdinaryCredits = []
        for (const original of confirmedOrdinaryCredits) {
          const idempotencyKey = `sys:session-recalc:${sessionId}:original:${original.id}`
          const existingAdjustment = await tx.pointLedgerEntry.findUnique({
            where: { idempotencyKey },
            select: {
              playerId: true,
              entryType: true,
              pointsDelta: true,
              relatedSessionId: true,
              idempotencyKey: true,
              status: true,
              balanceAfter: true,
              approvedByActorType: true,
              approvedByActorId: true,
              approvedAt: true,
              createdByActorType: true,
              createdByActorId: true,
              effectiveAt: true,
              note: true,
            },
          })
          if (existingAdjustment) {
            assertSessionCreditAdjustment(
              existingAdjustment,
              original,
              sessionId,
            )
          } else {
            uncompensatedOrdinaryCredits.push(original)
          }
        }

        if (uncompensatedOrdinaryCredits.length > 0) {
          authoritativeBalance = await calculatePlayerBalance(
            tx,
            session.playerId,
            recalculationAsOf,
          )
          const compensationTotal = uncompensatedOrdinaryCredits.reduce(
            (sum, entry) => sum + entry.pointsDelta,
            0,
          )
          if (authoritativeBalance < compensationTotal) {
            throw new AppError(
              "確定ポイントの調整額が現在残高を超えるため自動再計算できません",
            )
          }
        }
      }

      // レートは自由入力を許さず、その店舗のアクティブな RateOption に限定する。
      const rateOption = await tx.rateOption.findFirst({
        where: { roomId: session.roomId, label: rateLabel, status: "active" },
        select: { id: true, label: true, amountMinor: true, currencyCode: true },
      })
      if (!rateOption) {
        throw new AppError("この店舗に存在しないレートです")
      }
      if (
        rateOption.amountMinor !== rateAmountMinor ||
        rateOption.currencyCode !== currencyCode
      ) {
        throw new AppError("レート情報が更新されています。再読み込みしてください")
      }

      // 1. セッションレコードの更新
      await tx.session.update({
        where: { id: sessionId },
        data: {
          startedAt: new Date(startedAt),
          endedAt: new Date(endedAt),
          currentRateLabel: rateOption.label,
          currentRateAmountMinor: rateOption.amountMinor,
          currentCurrencyCode: rateOption.currencyCode,
          totalPlayMinutes,
          totalBreakMinutes,
          ...(closingActiveSession
            ? {
                status: "completed",
                endedByActorType: user.role,
                endedByActorId: user.id,
              }
            : {}),
          updatedAt: recalculationAsOf,
        },
      })

      // Session.currentRateLabel と SessionEvent.rateLabel を乖離させない
      // （不変条件: レート別ルールの対象分数が0分にならないようにする）。
      await tx.sessionEvent.updateMany({
        where: { sessionId, eventType: "start" },
        data: {
          rateLabel: rateOption.label,
          rateAmountMinor: rateOption.amountMinor,
          currencyCode: rateOption.currencyCode,
          occurredAt: new Date(startedAt),
        },
      })

      // 保留中の開始・休憩・終了時刻修正依頼を承認済みにして監査履歴を残す
      const approvedRequests = await tx.sessionEvent.updateMany({
        where: {
          sessionId,
          eventType: "end_request",
          ...(endRequestId ? { id: endRequestId } : {}),
        },
        data: {
          eventType: "end_request_approved",
          editedByActorType: user.role === "admin" ? "admin" : "shop_staff",
          editedByActorId: user.id,
          editedAt: recalculationAsOf,
        },
      })
      if (endRequestId && approvedRequests.count !== 1) {
        throw new AppError("申請はすでに処理済みです")
      }

      // 2. 編集履歴用のイベントを生成
      await tx.sessionEvent.create({
        data: {
          sessionId,
          eventType: closingActiveSession || pendingEndRequest ? "end" : "seat_change",
          occurredAt:
            closingActiveSession || pendingEndRequest
              ? new Date(endedAt)
              : recalculationAsOf,
          performedByActorType: user.role === "admin" ? "admin" : "shop_staff",
          performedByActorId: user.id,
          note: closingActiveSession || pendingEndRequest
            ? `開始・休憩・終了時刻修正依頼を承認 (稼働:${totalPlayMinutes}分)${manualPointAdjustment ? " / ポイント手動調整" : ""}`
            : `セッションログ編集 (稼働:${totalPlayMinutes}分, レート:${rateOption.label})`,
        },
      })

      if (closingActiveSession) {
        await tx.player.update({
          where: { id: session.playerId },
          data: { lastActiveAt: new Date(endedAt) },
        })
      }

      // 手動調整時は既存ポイントとプロモ進捗を維持する。管理者が別途明細を確認して調整する。
      if (!manualPointAdjustment) {
        await rejectForSessionRecalculation(
          tx,
          pendingCredits,
          sessionId,
          user,
          recalculationAsOf,
        )

        let balanceAfterAdjustment = authoritativeBalance
        for (const original of uncompensatedOrdinaryCredits) {
          balanceAfterAdjustment -= original.pointsDelta
          await appendSessionCreditAdjustment(
            tx,
            original,
            sessionId,
            user,
            recalculationAsOf,
            balanceAfterAdjustment,
          )
        }

        // 4. 新しい稼働時間とレートに基づいてポイントを自動再計算して適用
        if (totalPlayMinutes > 0) {
          await applySessionPoints(
            tx,
            session.playerId,
            sessionId,
            totalPlayMinutes,
            recalculationAsOf,
            confirmedOrdinaryCredits.map((entry) => entry.id),
          )
        }
      }
    })

    return { success: true, data: undefined }
  } catch (e) {
    console.error("[sessions.updateSessionLog]", e)
    return { success: false, error: userFacingMessage(e, "再計算に失敗しました") }
  }
}

const sessionCreditEntryTypes = ["grant", "grant_bonus", "point2_activate"] as const

async function rejectPendingEntries(
  tx: Prisma.TransactionClient,
  entries: Array<{ id: string; note: string | null; entryType: string }>,
  auditLine: string,
  user: SessionActor,
  now: Date,
) {
  let rejected = 0
  for (const entry of entries) {
    if (!sessionCreditEntryTypes.includes(entry.entryType as (typeof sessionCreditEntryTypes)[number])) continue
    const updated = await tx.pointLedgerEntry.updateMany({
      where: { id: entry.id, status: "pending", entryType: entry.entryType },
      data: {
        status: "rejected",
        approvedByActorType: user.role,
        approvedByActorId: user.id,
        approvedAt: now,
        note: appendLedgerAuditNote(entry.note, auditLine),
      },
    })
    rejected += updated.count
  }
  return rejected
}

const voidSessionSchema = z.object({
  sessionId: z.string().trim().min(1).max(191),
  reason: z.string().trim().min(1).max(500),
})

/**
 * 誤った稼働を残したまま無効にする。行は消さない。
 * 保留中の付与は却下する。承認済み・適用済みの付与は残高を動かさず残す。
 */
export async function voidSession(
  input: z.infer<typeof voidSessionSchema>,
): Promise<ActionResult<{ rejectedPending: number; keptConfirmed: number }>> {
  const user = await requireAuth()
  if (user.role !== "admin") {
    return { success: false, error: "稼働を取り消せるのは管理者のみです" }
  }
  const parsed = voidSessionSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }
  const { sessionId, reason } = parsed.data

  try {
    const result = await db.$transaction(async (tx) => {
      const snapshot = await tx.session.findUnique({ where: { id: sessionId }, select: { id: true, playerId: true } })
      if (!snapshot) throw new AppError("セッションが見つかりません")
      await lockPlayerBalance(tx, snapshot.playerId)
      await tx.$queryRaw`SELECT "id" FROM "sessions" WHERE "id" = ${sessionId} FOR UPDATE`
      const session = await tx.session.findUnique({ where: { id: sessionId } })
      if (!session || session.playerId !== snapshot.playerId) throw new AppError("セッションが見つかりません")
      if (session.status === "voided") throw new AppError("この稼働はすでに取り消されています")

      const now = new Date()
      const closed = await tx.session.updateMany({
        where: { id: sessionId, status: { not: "voided" } },
        data: {
          status: "voided",
          endedAt: session.endedAt ?? now,
          endedByActorType: "admin",
          endedByActorId: user.id,
        },
      })
      if (closed.count !== 1) throw new AppError("この稼働はすでに取り消されています")

      await tx.sessionEvent.create({
        data: {
          sessionId,
          eventType: "void",
          occurredAt: now,
          performedByActorType: "admin",
          performedByActorId: user.id,
          note: reason,
        },
      })

      const linked = await tx.pointLedgerEntry.findMany({
        where: {
          relatedSessionId: sessionId,
          entryType: { in: [...sessionCreditEntryTypes] },
          status: { in: ["pending", "approved", "applied"] },
        },
        select: { id: true, note: true, entryType: true, status: true },
      })
      const keptConfirmed = linked.filter((entry) => entry.status === "approved" || entry.status === "applied").length
      const rejectedPending = await rejectPendingEntries(
        tx,
        linked.filter((entry) => entry.status === "pending"),
        `${ledgerMarker("session-void", sessionId)} ${ledgerMarker("actor", `admin:${user.id}`)}`,
        user,
        now,
      )
      return { rejectedPending, keptConfirmed }
    })
    return { success: true, data: result }
  } catch (e) {
    console.error("[sessions.voidSession]", e)
    return { success: false, error: userFacingMessage(e, "稼働の取り消しに失敗しました") }
  }
}

async function reverseAppliedGrants(
  tx: Prisma.TransactionClient,
  entries: Array<{ id: string; playerId: string; pointsDelta: number }>,
  sessionId: string,
  user: SessionActor,
  now: Date,
  kind: "promo-row" | "session-void",
) {
  if (entries.length === 0) return
  let balance = await calculatePlayerBalance(tx, entries[0].playerId, now)
  for (const entry of entries) {
    balance -= entry.pointsDelta
    assertPointBalanceRange(balance)
    const idempotencyKey = `sys:${kind}:${sessionId}:${entry.id}`
    await tx.pointLedgerEntry.createMany({
      data: [{
        playerId: entry.playerId,
        entryType: "adjust",
        pointsDelta: -entry.pointsDelta,
        balanceAfter: balance,
        relatedSessionId: sessionId,
        idempotencyKey,
        status: "applied",
        approvedByActorType: user.role,
        approvedByActorId: user.id,
        approvedAt: now,
        createdByActorType: user.role,
        createdByActorId: user.id,
        effectiveAt: now,
        note: [
          ledgerMarker(kind, sessionId),
          ledgerMarker("original-entry", entry.id),
          ledgerMarker("actor", `${user.role}:${user.id}`),
          ledgerMarker("balance-after", String(balance)),
        ].join(" "),
      }],
      skipDuplicates: true,
    })
  }
}

const promoRowSchema = z.object({
  sessionId: z.string().trim().min(1).max(191),
  promotionId: z.string().trim().min(1).max(191),
})

type PromoRowPlan = {
  promotionId: string
  promoTitle: string
  willVoid: boolean
  pendingPoints: number
  confirmedPoints: number
  unlinkedKeptPoints: number
  rejectIds: string[]
  reverseIds: string[]
  matchingApplicationIds: string[]
}

async function loadPromoRowPlan(
  tx: Prisma.TransactionClient,
  sessionId: string,
  promotionId: string,
): Promise<{ playerId: string; roomId: string; status: string; plan: PromoRowPlan; grants: Array<{ id: string; playerId: string; pointsDelta: number; status: string; note: string | null; entryType: string }> }> {
  const session = await tx.session.findUnique({
    where: { id: sessionId },
    include: { room: { select: { country: { select: { timezone: true } } } } },
  })
  if (!session) throw new AppError("セッションが見つかりません")
  if (session.status === "voided") throw new AppError("取り消した稼働です")
  const [applications, exclusions, grants] = await Promise.all([
    tx.promoApplication.findMany({
      where: {
        playerId: session.playerId,
        adminStatus: { in: PROMO_APPLICATION_APPROVED_STATUSES },
        promotionId: { not: null },
      },
      include: { promotion: { select: { id: true, title: true, targetAllRooms: true, targetRoomIds: true } } },
    }),
    tx.sessionPromoExclusion.findMany({ where: { sessionId }, select: { promoApplicationId: true } }),
    tx.pointLedgerEntry.findMany({
      where: {
        relatedSessionId: sessionId,
        entryType: { in: ["grant", "grant_bonus", "point2_activate"] },
        status: { in: ["pending", "approved", "applied"] },
      },
      select: { id: true, playerId: true, pointsDelta: true, status: true, note: true, entryType: true, relatedRuleId: true },
    }),
  ])
  const ruleIds = grants.flatMap((entry) => entry.relatedRuleId ? [entry.relatedRuleId] : [])
  const rules = ruleIds.length
    ? await tx.pointRule.findMany({
      where: { id: { in: ruleIds } },
      select: { id: true, campaign: { select: { promotionId: true } } },
    })
    : []
  const promotionIdByRule = new Map(rules.map((rule) => [rule.id, rule.campaign.promotionId]))
  const excluded = new Set(exclusions.map((row) => row.promoApplicationId))
  const days = sessionLocalDays(session.startedAt, session.endedAt, session.room.country?.timezone)
  const visible = applications.filter((application) => {
    const promotion = application.promotion
    if (!promotion) return false
    const inRoom = promotion.targetAllRooms || promotion.targetRoomIds.includes(session.roomId)
    return inRoom
      && visitOverlapsSession(application, days)
      && sessionVisibleOnApplication(session.promoApplicationId, application.id, excluded)
  })
  const matching = visible.filter((application) => application.promotionId === promotionId)
  if (matching.length === 0) throw new AppError("この稼働はこの特典の対象ではありません")
  const targetApplicationIds = new Set(matching.map((application) => application.id))
  const classified = grants.map((entry) => ({
    id: entry.id,
    status: entry.status,
    pointsDelta: entry.pointsDelta,
    link: classifySessionGrant({
      note: entry.note,
      relatedRuleId: entry.relatedRuleId,
      rulePromotionId: entry.relatedRuleId ? promotionIdByRule.get(entry.relatedRuleId) : null,
      targetPromotionId: promotionId,
      targetApplicationIds,
      applicationIdFromNote: parseAchievementProvenanceHeader(entry.note)?.applicationId ?? null,
    }),
  }))
  const decision = planPromoRowRemoval({
    pinnedApplicationId: session.promoApplicationId,
    matchingApplicationIds: matching.map((application) => application.id),
    remainingApplicationIds: visible.filter((application) => application.promotionId !== promotionId).map((application) => application.id),
    grants: classified,
  })
  return {
    playerId: session.playerId,
    roomId: session.roomId,
    status: session.status,
    grants,
    plan: {
      promotionId,
      promoTitle: matching[0].promotion?.title ?? "特典",
      willVoid: decision.voidSession,
      pendingPoints: decision.pendingPoints,
      confirmedPoints: decision.confirmedPoints,
      unlinkedKeptPoints: decision.unlinkedKeptPoints,
      rejectIds: decision.rejectIds,
      reverseIds: decision.reverseIds,
      matchingApplicationIds: matching.map((application) => application.id),
    },
  }
}

export async function previewRemoveSessionFromPromo(
  input: z.infer<typeof promoRowSchema>,
): Promise<ActionResult<Omit<PromoRowPlan, "rejectIds" | "reverseIds" | "matchingApplicationIds">>> {
  const user = await requireAuth()
  if (user.role !== "admin") return { success: false, error: "稼働の特典行を削除できるのは管理者のみです" }
  const parsed = promoRowSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }
  try {
    const loaded = await db.$transaction((tx) => loadPromoRowPlan(tx, parsed.data.sessionId, parsed.data.promotionId))
    const { rejectIds: _rejectIds, reverseIds: _reverseIds, matchingApplicationIds: _matching, ...plan } = loaded.plan
    return { success: true, data: plan }
  } catch (e) {
    return { success: false, error: userFacingMessage(e, "削除内容を確認できませんでした") }
  }
}

export async function listSessionPromoRows(sessionId: string): Promise<ActionResult<Array<Omit<PromoRowPlan, "rejectIds" | "reverseIds" | "matchingApplicationIds">>>> {
  const user = await requireAuth()
  if (user.role !== "admin") return { success: false, error: "稼働の特典行を削除できるのは管理者のみです" }
  if (!sessionId.trim()) return { success: false, error: "入力内容を確認してください" }
  try {
    const rows = await db.$transaction(async (tx) => {
      const session = await tx.session.findUnique({ where: { id: sessionId }, select: { playerId: true } })
      if (!session) throw new AppError("セッションが見つかりません")
      const applications = await tx.promoApplication.findMany({
        where: { playerId: session.playerId, promotionId: { not: null } },
        select: { promotionId: true },
        distinct: ["promotionId"],
      })
      const listed = []
      for (const application of applications) {
        if (!application.promotionId) continue
        try {
          const loaded = await loadPromoRowPlan(tx, sessionId, application.promotionId)
          const { rejectIds: _a, reverseIds: _b, matchingApplicationIds: _c, ...plan } = loaded.plan
          listed.push(plan)
        } catch (error) {
          if (!(error instanceof AppError) || error.message !== "この稼働はこの特典の対象ではありません") throw error
        }
      }
      return listed
    })
    return { success: true, data: rows }
  } catch (e) {
    return { success: false, error: userFacingMessage(e, "特典の行を確認できませんでした") }
  }
}

/** レポートの1行（この稼働×この特典）だけを外す。最後の特典、または固定済みの特典なら稼働全体を取り消す。 */
export async function removeSessionFromPromo(
  input: z.infer<typeof promoRowSchema>,
): Promise<ActionResult<{ voided: boolean; reversedPoints: number; rejectedPending: number }>> {
  const user = await requireAuth()
  if (user.role !== "admin") return { success: false, error: "稼働の特典行を削除できるのは管理者のみです" }
  const parsed = promoRowSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }
  try {
    const result = await db.$transaction(async (tx) => {
      const snapshot = await tx.session.findUnique({ where: { id: parsed.data.sessionId }, select: { playerId: true } })
      if (!snapshot) throw new AppError("セッションが見つかりません")
      await lockPlayerBalance(tx, snapshot.playerId)
      await tx.$queryRaw`SELECT "id" FROM "sessions" WHERE "id" = ${parsed.data.sessionId} FOR UPDATE`
      const loaded = await loadPromoRowPlan(tx, parsed.data.sessionId, parsed.data.promotionId)
      const now = new Date()
      const byId = new Map(loaded.grants.map((entry) => [entry.id, entry]))
      if (loaded.plan.willVoid) {
        const closed = await tx.session.updateMany({
          where: { id: parsed.data.sessionId, status: { not: "voided" } },
          data: { status: "voided", endedByActorType: "admin", endedByActorId: user.id },
        })
        if (closed.count !== 1) throw new AppError("稼働の状態が変わったため、削除できませんでした")
        const current = await tx.session.findUnique({ where: { id: parsed.data.sessionId }, select: { endedAt: true } })
        if (!current?.endedAt) {
          await tx.session.update({ where: { id: parsed.data.sessionId }, data: { endedAt: now } })
        }
      } else {
        await tx.sessionPromoExclusion.createMany({
          data: loaded.plan.matchingApplicationIds.map((promoApplicationId) => ({
            sessionId: parsed.data.sessionId,
            promoApplicationId,
            excludedByAdminId: user.id,
          })),
          skipDuplicates: true,
        })
      }
      await tx.sessionEvent.create({
        data: {
          sessionId: parsed.data.sessionId,
          eventType: loaded.plan.willVoid ? "void" : "promo_exclude",
          occurredAt: now,
          performedByActorType: "admin",
          performedByActorId: user.id,
          note: loaded.plan.willVoid
            ? `最後の特典「${loaded.plan.promoTitle}」を削除したため稼働を取り消しました`
            : `特典「${loaded.plan.promoTitle}」の行を削除`,
        },
      })
      const rejectedPending = await rejectPendingEntries(
        tx,
        loaded.plan.rejectIds.flatMap((id) => {
          const entry = byId.get(id)
          return entry ? [{ id: entry.id, note: entry.note, entryType: entry.entryType }] : []
        }),
        `${ledgerMarker(loaded.plan.willVoid ? "session-void" : "promo-row", parsed.data.sessionId)} ${ledgerMarker("actor", `admin:${user.id}`)}`,
        user,
        now,
      )
      await reverseAppliedGrants(
        tx,
        loaded.plan.reverseIds.flatMap((id) => {
          const entry = byId.get(id)
          return entry ? [entry] : []
        }),
        parsed.data.sessionId,
        user,
        now,
        loaded.plan.willVoid ? "session-void" : "promo-row",
      )
      return { voided: loaded.plan.willVoid, reversedPoints: loaded.plan.confirmedPoints, rejectedPending }
    })
    return { success: true, data: result }
  } catch (e) {
    console.error("[sessions.removeSessionFromPromo]", e)
    return { success: false, error: userFacingMessage(e, "特典の行を削除できませんでした") }
  }
}

const assignSessionPromoSchema = z.object({
  sessionId: z.string().trim().min(1).max(191),
  promoApplicationId: z.string().trim().min(1).max(191),
  reverseOtherConfirmed: z.boolean().optional(),
})

/**
 * 既存稼働を1つの特典申込に固定する。未指定の稼働が複数の特典レポートに出ているときの整理用。
 * 他特典向けの保留付与は却下する。確定済みの付与は残す。
 */
export async function assignSessionPromo(
  input: z.infer<typeof assignSessionPromoSchema>,
): Promise<ActionResult<{ rejectedPending: number; keptConfirmed: number; countedOnPromo: boolean }>> {
  const user = await requireAuth()
  if (user.role !== "admin") {
    return { success: false, error: "稼働の特典を指定できるのは管理者のみです" }
  }
  const parsed = assignSessionPromoSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }
  const { sessionId, promoApplicationId } = parsed.data

  try {
    const result = await db.$transaction(async (tx) => {
      const snapshot = await tx.session.findUnique({ where: { id: sessionId }, select: { id: true, playerId: true } })
      if (!snapshot) throw new AppError("セッションが見つかりません")
      await lockPlayerBalance(tx, snapshot.playerId)
      await tx.$queryRaw`SELECT "id" FROM "sessions" WHERE "id" = ${sessionId} FOR UPDATE`
      const session = await tx.session.findUnique({
        where: { id: sessionId },
        include: { room: { select: { countryId: true, country: { select: { timezone: true } } } } },
      })
      if (!session || session.playerId !== snapshot.playerId) throw new AppError("セッションが見つかりません")
      if (session.status === "voided") throw new AppError("取り消した稼働の特典は変更できません")

      const application = await tx.promoApplication.findFirst({
        where: {
          id: promoApplicationId,
          playerId: session.playerId,
          adminStatus: { in: PROMO_APPLICATION_APPROVED_STATUSES },
        },
        include: {
          promotion: { select: { id: true, targetAllRooms: true, targetRoomIds: true } },
        },
      })
      if (!application?.promotion) throw new AppError("承認済みの特典申込を選んでください")

      const now = new Date()
      const saved = await tx.session.updateMany({
        where: { id: sessionId, status: { not: "voided" } },
        data: { promoApplicationId: application.id },
      })
      if (saved.count !== 1) throw new AppError("稼働の状態が変わったため、指定できませんでした")

      await tx.sessionEvent.create({
        data: {
          sessionId,
          eventType: "promo_assign",
          occurredAt: now,
          performedByActorType: "admin",
          performedByActorId: user.id,
          note: `特典申込 ${application.id} だけに計上`,
        },
      })

      const appliesToRoom = application.promotion.targetAllRooms
        ? application.countryId === session.room.countryId
        : application.promotion.targetRoomIds.includes(session.roomId)
      const days = sessionLocalDays(session.startedAt, session.endedAt, session.room.country?.timezone)
      const countedOnPromo = appliesToRoom && visitOverlapsSession(application, days)

      const linked = await tx.pointLedgerEntry.findMany({
        where: {
          relatedSessionId: sessionId,
          entryType: { in: ["grant", "grant_bonus"] },
          status: { in: ["pending", "approved", "applied"] },
        },
        select: { id: true, playerId: true, pointsDelta: true, note: true, entryType: true, status: true, relatedRuleId: true },
      })
      const ruleIds = linked.flatMap((entry) => entry.relatedRuleId ? [entry.relatedRuleId] : [])
      const rules = ruleIds.length
        ? await tx.pointRule.findMany({
            where: { id: { in: ruleIds } },
            select: { id: true, campaign: { select: { promotionId: true } } },
          })
        : []
      const promotionIdByRule = new Map(rules.map((rule) => [rule.id, rule.campaign.promotionId]))
      const otherPromo = linked.filter((entry) => {
        const provenance = parseAchievementProvenanceHeader(entry.note)
        if (provenance) return provenance.applicationId !== application.id
        if (!entry.relatedRuleId) return false
        const promotionId = promotionIdByRule.get(entry.relatedRuleId)
        return Boolean(promotionId && promotionId !== application.promotionId)
      })
      const confirmedOther = otherPromo.filter((entry) => entry.status === "approved" || entry.status === "applied")
      const keptConfirmed = parsed.data.reverseOtherConfirmed ? 0 : confirmedOther.length
      if (parsed.data.reverseOtherConfirmed) {
        await reverseAppliedGrants(tx, confirmedOther, sessionId, user, now, "promo-row")
      }
      const rejectedPending = await rejectPendingEntries(
        tx,
        otherPromo.filter((entry) => entry.status === "pending"),
        `${ledgerMarker("session-promo", sessionId)} ${ledgerMarker("actor", `admin:${user.id}`)}`,
        user,
        now,
      )
      return { rejectedPending, keptConfirmed, countedOnPromo }
    })
    return { success: true, data: result }
  } catch (e) {
    console.error("[sessions.assignSessionPromo]", e)
    return { success: false, error: userFacingMessage(e, "稼働の特典指定に失敗しました") }
  }
}

// ---------------------------------------------------------------------------
// Shop billing summary (W-46)
// ---------------------------------------------------------------------------

export type ShopBillingBucket = {
  rateLabel: string
  rateAmountMinor: number
  minutes: number
}

export type ShopBillingRow = {
  playerId: string
  playerName: string
  totalAmountMinor: number
  buckets: ShopBillingBucket[]
}

export type ShopBillingSummary = {
  currencyCode: string | null
  rows: ShopBillingRow[]
  totalAmountMinor: number
}

/**
 * 店舗の支払金額をDBから集計する。
 *
 * 画面側が seed（mock store）で集計していたため、本番では常に0円だった。
 * 稼働区間はイベント列から組み立て、指定期間でクリップして按分する。
 *
 * from/to は店舗のローカル暦日を表す YYYY-MM-DD（to は排他的な翌日境界）。
 * ブラウザのタイムゾーンではなく店舗の国タイムゾーンで境界を確定する。
 */
export async function getShopBillingSummary(
  roomId: string,
  from: string,
  to: string,
): Promise<ShopBillingSummary> {
  await requireShopContext(roomId)

  if (
    typeof from !== "string" || typeof to !== "string" ||
    !isRealIsoDate(from) || !isRealIsoDate(to) || from >= to
  ) {
    throw new Error("期間の指定が正しくありません")
  }

  const room = await db.pokerRoom.findFirst({
    where: { id: roomId, status: "active" },
    select: { country: { select: { currencyCode: true, timezone: true } } },
  })
  const roomTimezone = room?.country?.timezone ?? FALLBACK_TIMEZONE

  const rangeFrom = new Date(zonedMidnightUtc(from, roomTimezone))
  const rangeTo = new Date(zonedMidnightUtc(to, roomTimezone))
  if (Number.isNaN(rangeFrom.getTime()) || Number.isNaN(rangeTo.getTime())) {
    throw new Error("期間の指定が正しくありません")
  }

  const sessions = await db.session.findMany({
    where: {
      roomId,
      status: { in: ["completed", "force_closed"] },
      startedAt: { lte: rangeTo },
      OR: [{ endedAt: null }, { endedAt: { gte: rangeFrom } }],
    },
    select: {
      playerId: true,
      endedAt: true,
      currentRateLabel: true,
      currentRateAmountMinor: true,
      player: { select: { screenName: true } },
      events: {
        select: {
          eventType: true,
          occurredAt: true,
          rateLabel: true,
          rateAmountMinor: true,
        },
        orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      },
    },
    orderBy: [{ startedAt: "asc" }, { id: "asc" }],
    take: SHOP_BILLING_SESSION_LIMIT + 1,
  })

  if (sessions.length > SHOP_BILLING_SESSION_LIMIT) {
    throw new Error("指定期間のセッション件数が上限を超えています。期間を短くしてください")
  }

  const byPlayer = new Map<string, ShopBillingRow>()

  for (const session of sessions) {
    const events = session.events.filter(event =>
      event.eventType !== SCHEDULED_END_EVENT && (
        !["end", "force_end"].includes(event.eventType) ||
        !session.endedAt || event.occurredAt.getTime() === session.endedAt.getTime()
      ),
    )
    if (events.length === 0) continue

    let rateLabel = events[0].rateLabel ?? session.currentRateLabel ?? ""
    let rateAmountMinor =
      events[0].rateAmountMinor ?? session.currentRateAmountMinor ?? 0
    let isPlay = true
    let segmentStart = events[0].occurredAt
    const buckets = new Map<string, ShopBillingBucket>()

    for (let index = 1; index < events.length; index += 1) {
      const event = events[index]
      const segmentEnd = event.occurredAt

      if (isPlay) {
        const clippedFrom = Math.max(segmentStart.getTime(), rangeFrom.getTime())
        const clippedTo = Math.min(segmentEnd.getTime(), rangeTo.getTime())
        if (clippedTo > clippedFrom) {
          const minutes = (clippedTo - clippedFrom) / 60_000
          const key = `${rateLabel}\u0000${rateAmountMinor}`
          const existing = buckets.get(key)
          buckets.set(key, {
            rateLabel,
            rateAmountMinor,
            minutes: (existing?.minutes ?? 0) + minutes,
          })
        }
      }

      if (event.eventType === "end" || event.eventType === "force_end") break
      if (event.eventType === "break") isPlay = false
      else if (event.eventType === "resume" || event.eventType === "start") isPlay = true
      if (event.rateLabel) rateLabel = event.rateLabel
      if (event.rateAmountMinor !== null && event.rateAmountMinor !== undefined) {
        rateAmountMinor = event.rateAmountMinor
      }
      segmentStart = segmentEnd
    }

    const sessionBuckets = [...buckets.values()]
    const amount = sessionBuckets.reduce(
      (sum, bucket) => sum + Math.round((bucket.rateAmountMinor * bucket.minutes) / 60),
      0,
    )
    if (amount <= 0) continue

    const current = byPlayer.get(session.playerId)
    if (!current) {
      byPlayer.set(session.playerId, {
        playerId: session.playerId,
        playerName: session.player.screenName || session.playerId,
        totalAmountMinor: amount,
        buckets: sessionBuckets,
      })
      continue
    }

    const merged = [...current.buckets]
    for (const bucket of sessionBuckets) {
      const index = merged.findIndex(
        (row) =>
          row.rateLabel === bucket.rateLabel &&
          row.rateAmountMinor === bucket.rateAmountMinor,
      )
      if (index >= 0) {
        merged[index] = { ...merged[index], minutes: merged[index].minutes + bucket.minutes }
      } else {
        merged.push(bucket)
      }
    }
    byPlayer.set(session.playerId, {
      ...current,
      totalAmountMinor: current.totalAmountMinor + amount,
      buckets: merged,
    })
  }

  const rows = [...byPlayer.values()].sort(
    (left, right) => right.totalAmountMinor - left.totalAmountMinor,
  )

  return {
    currencyCode: room?.country?.currencyCode ?? null,
    rows,
    totalAmountMinor: rows.reduce((sum, row) => sum + row.totalAmountMinor, 0),
  }
}

const buyinIdSchema = z.string().trim().min(1).max(191)
const reviewBuyinSchema = z.object({
  buyinId: buyinIdSchema,
  status: z.enum(["approved", "rejected"]),
})
const buyinPointsSchema = z.object({
  pointsPerBuyin: z.number().int().min(1).max(1_000_000),
})

/**
 * バイイン1件を承認した時に付与する内容（対象プロモごとに1件）。
 * 承認処理と、管理画面の「承認で付与されるポイント」の表示で同じ判定を使う。
 */
async function buyinGrants(
  tx: Prisma.TransactionClient,
  buyin: {
    playerId: string
    rateLabel: string | null
    session: Parameters<typeof eligibleSessionPromotions>[2]
  },
  eligiblePromotions?: Awaited<ReturnType<typeof eligibleSessionPromotions>>,
) {
  const promotions = eligiblePromotions ?? await eligibleSessionPromotions(tx, buyin.playerId, buyin.session)
  const grants: { application: { id: string }; promotion: { id: string; title: string }; rule: { id: string }; points: number }[] = []
  for (const { application, promotion, campaign } of promotions) {
    const rule = selectRateScopedRule(
      campaign.rules.filter((rule: { type: string }) => rule.type === "per_buyin"),
      buyin.session.roomId,
      buyin.rateLabel,
    )
    if (!rule) continue
    const params = buyinPointsSchema.safeParse(rule.params)
    if (!params.success) throw new AppError("バイインの付与ポイント設定を確認してください")
    grants.push({ application, promotion, rule, points: params.data.pointsPerBuyin })
  }
  return grants
}

// 1回の申請で数えるバイインの数（シングル=1 〜 4倍=4）。
const buyinCountSchema = z.number().int().min(1).max(4)

export async function requestSessionBuyin(sessionId: string, count = 1): Promise<ActionResult> {
  const user = await requireAuth()
  if (user.role !== "player") return { success: false, error: "この操作の権限がありません" }
  const parsed = buyinIdSchema.safeParse(sessionId)
  const parsedCount = buyinCountSchema.safeParse(count)
  if (!parsed.success || !parsedCount.success) return { success: false, error: "入力内容を確認してください" }
  try {
    await db.$transaction(async (tx) => {
      // 同時タップとセッション終了・レート変更を直列化してから現在値を読む。
      await tx.$queryRaw`SELECT "id" FROM "sessions" WHERE "id" = ${parsed.data} FOR UPDATE`
      const session = await tx.session.findUnique({
        where: { id: parsed.data },
        include: { room: { include: { country: { select: { timezone: true } } } }, events: { where: { eventType: SCHEDULED_END_EVENT } } },
      })
      if (!session || session.playerId !== user.id || !["active", "on_break"].includes(session.status)) {
        throw new AppError("稼働中の自分のセッションでのみバイインを申請できます")
      }
      if (!(await sessionAcceptsBuyins(tx, session))) {
        throw new AppError("この稼働はバイイン申請の対象ではありません")
      }
      const now = new Date()
      const deadline = scheduledEnd(session.events)
      if (deadline && deadline <= now) throw new AppError("終了予定時刻を過ぎたためバイインを申請できません")
      const recent = await tx.sessionBuyin.findFirst({
        where: { sessionId: session.id, occurredAt: { gt: new Date(now.getTime() - 60_000) } },
        select: { id: true },
      })
      if (recent) throw new AppError("前回のバイイン申請から1分以上あけてください")
      // 2倍以上は、その数だけバイインの申請を作る（承認は1件ずつ、付与も1件ごと）。
      for (let index = 0; index < parsedCount.data; index += 1) {
        await tx.sessionBuyin.create({
          data: {
            sessionId: session.id,
            playerId: user.id,
            occurredAt: now,
            rateLabel: session.currentRateLabel,
            rateAmountMinor: session.currentRateAmountMinor,
            currencyCode: session.currentCurrencyCode,
            status: "pending",
          },
        })
      }
    })
    return { success: true, data: undefined }
  } catch (e) {
    return { success: false, error: userFacingMessage(e, "バイイン申請に失敗しました") }
  }
}

export async function reviewSessionBuyin(input: {
  buyinId: string
  status: "approved" | "rejected"
}): Promise<ActionResult> {
  const admin = await requireAdmin()
  const parsed = reviewBuyinSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }
  try {
    await withSerializableRetry(() => db.$transaction(async (tx) => {
      const buyin = await tx.sessionBuyin.findUnique({
        where: { id: parsed.data.buyinId },
        include: { session: { include: { room: { include: { country: { select: { timezone: true } } } } } } },
      })
      if (!buyin || buyin.playerId !== buyin.session.playerId) {
        throw new AppError("バイイン申請が見つかりません")
      }
      await lockPlayerBalance(tx, buyin.playerId)
      const now = new Date()
      // 状態遷移を獲得できた処理だけが付与する。台帳作成失敗時は承認もロールバック。
      const updated = await tx.sessionBuyin.updateMany({
        where: { id: buyin.id, status: "pending" },
        data: { status: parsed.data.status, reviewedByAdminId: admin.id, reviewedAt: now },
      })
      if (updated.count === 0) {
        const current = await tx.sessionBuyin.findUnique({ where: { id: buyin.id } })
        if (current?.status === parsed.data.status) return
        throw new AppError("このバイイン申請は処理済みです")
      }
      if (parsed.data.status === "rejected") return
      const grants = await buyinGrants(tx, buyin)
      let balance = await calculatePlayerBalance(tx, buyin.playerId, now)
      for (const { application, promotion, rule, points } of grants) {
        balance += points
        assertPointBalanceRange(balance)
        await tx.pointLedgerEntry.create({
          data: {
            playerId: buyin.playerId,
            entryType: "grant",
            pointsDelta: points,
            balanceAfter: balance,
            relatedSessionId: buyin.sessionId,
            relatedRuleId: rule.id,
            idempotencyKey: `sys:buyin:${buyin.id}:${promotion.id}`,
            status: "applied",
            approvedByActorType: "admin",
            approvedByActorId: admin.id,
            approvedAt: now,
            effectiveAt: now,
            expiresAt: new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000),
            sourceRoomId: buyin.session.roomId,
            sourceAmountMinor: points,
            appliedExchangeRate: 1,
            note: `会員限定特典「${promotion.title}」のバイインポイント ${ledgerMarker("application", application.id)} ${ledgerMarker("buyin", buyin.id)}`,
          },
        })
      }
    }, { isolationLevel: "Serializable" }))
    return { success: true, data: undefined }
  } catch (e) {
    return { success: false, error: userFacingMessage(e, "バイイン申請の審査に失敗しました") }
  }
}

export async function getAdminSessionBuyins(options?: { pendingOnly?: boolean }) {
  await requireAdmin()
  const rows = await db.sessionBuyin.findMany({
    ...(options?.pendingOnly === true ? { where: { status: "pending" } } : {}),
    include: {
      session: {
        include: {
          player: { select: { screenName: true, realNameAlpha: true, email: true } },
          room: { select: { name: true, countryId: true, country: { select: { timezone: true } } } },
          _count: { select: { buyins: { where: { status: { in: ["pending", "approved"] } } } } },
        },
      },
    },
    // 未処理をすべて先に表示する。処理済みは直近のものを表示する。
    orderBy: [{ reviewedAt: { sort: "desc", nulls: "first" } }, { createdAt: "desc" }],
    take: 1000,
  })
  // 承認待ちは「承認すると付与されるポイント」、承認済みは実際に付与したポイントを出す。
  // 承認待ちの見込みは承認処理と同じ判定で、対象の特典申込やレートの設定が無ければ 0。
  const expected = new Map<string, number | null>()
  // Eligibility is shared by a session, while its buyins can use different rates.
  const pendingBySession = new Map<string, typeof rows>()
  for (const row of rows) {
    if (row.status !== "pending") continue
    const group = pendingBySession.get(row.sessionId)
    if (group) group.push(row)
    else pendingBySession.set(row.sessionId, [row])
  }
  const pendingSessions = [...pendingBySession.values()]
  let nextSession = 0
  // Read-only previews must not issue one sequential round trip per session, or
  // flood the pool with up to 1,000 simultaneous queries. Keep at most four in flight.
  await Promise.all(Array.from({ length: Math.min(4, pendingSessions.length) }, async () => {
    while (nextSession < pendingSessions.length) {
      const sessionRows = pendingSessions[nextSession++]
      let promotions: Awaited<ReturnType<typeof eligibleSessionPromotions>>
      try {
        const first = sessionRows[0]
        promotions = await eligibleSessionPromotions(db as unknown as Prisma.TransactionClient, first.playerId, first.session)
      } catch {
        for (const row of sessionRows) expected.set(row.id, null)
        continue
      }
      for (const row of sessionRows) {
        try {
          const grants = await buyinGrants(db as unknown as Prisma.TransactionClient, row, promotions)
          expected.set(row.id, grants.reduce((sum, grant) => sum + grant.points, 0))
        } catch {
          expected.set(row.id, null)
        }
      }
    }
  }))
  const approvedSessionIds = [...new Set(rows.filter((row) => row.status === "approved").map((row) => row.sessionId))]
  const granted = new Map<string, number>()
  if (approvedSessionIds.length > 0) {
    const entries = await db.pointLedgerEntry.findMany({
      where: { relatedSessionId: { in: approvedSessionIds }, idempotencyKey: { startsWith: "sys:buyin:" } },
      select: { idempotencyKey: true, pointsDelta: true },
    })
    for (const entry of entries) {
      const buyinId = entry.idempotencyKey?.split(":")[2]
      if (buyinId) granted.set(buyinId, (granted.get(buyinId) ?? 0) + entry.pointsDelta)
    }
  }
  return rows.map((row) => ({
    // 承認待ち: 承認時の付与見込み（null は設定エラーで計算できない）。承認済み: 付与済み。却下: 0。
    points: row.status === "pending" ? expected.get(row.id) ?? null : row.status === "approved" ? granted.get(row.id) ?? 0 : 0,
    id: row.id,
    player: row.session.player,
    roomName: row.session.room.name,
    timezone: row.session.room.country.timezone,
    startedAt: row.session.startedAt.toISOString(),
    occurredAt: row.occurredAt.toISOString(),
    rateLabel: row.rateLabel,
    rateAmountMinor: row.rateAmountMinor,
    currencyCode: row.currencyCode,
    status: row.status,
    buyinCount: row.session._count.buyins,
  }))
}

export type AdminSessionBuyin = Awaited<ReturnType<typeof getAdminSessionBuyins>>[number]
