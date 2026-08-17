"use server"

import { z } from "zod"
import { db } from "@/lib/db"
import { requireAdmin, requireAuth, requireShopStaff, requireShopContext } from "@/lib/auth/require-role"
import { zSeatNo } from "@/lib/validations/common"
import type { ActionResult } from "./types"
import { calculateSessionPointsV2 } from "@/lib/points/calculate"
import { calculatePlayerBalance, lockPlayerBalance } from "@/lib/points/balance"
import {
  calculateRatePlaySegments,
  dropLeadingPlayMinutes,
  minutesAtRates,
  reconcileRatePlaySegments,
} from "@/lib/points/rate-segments"
import { getPointRuleTargetRateLabels } from "@/lib/points/rule-rates"
import { earnedAchievementRewards } from "@/lib/points/campaign-rule-simulator"

type SessionActor = Awaited<ReturnType<typeof requireAuth>>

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
    if (!admin) throw new Error("管理者アカウントが無効です")
    return
  }
  if (user.role === "player") {
    if (session.playerId !== user.id) {
      throw new Error("他のプレイヤーのセッションは操作できません")
    }
    const player = await client.player.findFirst({
      where: { id: user.id, status: "active" },
      select: { id: true },
    })
    if (!player) throw new Error("プレイヤーアカウントが無効です")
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
  throw new Error("このセッションを操作する権限がありません")
}


// ---------------------------------------------------------------------------
// Start Session
// ---------------------------------------------------------------------------

const startSessionSchema = z.object({
  roomId: z.string().min(1),
  tableId: z.string().min(1),
  rateLabel: z.string().min(1),
  rateAmountMinor: z.number().int().positive(),
  currencyCode: z.string().length(3),
  seatNo: zSeatNo,
  startedAt: z.string().datetime(),
  playerId: z.string().min(1).optional(),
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

  const { roomId, tableId, rateLabel, rateAmountMinor, currencyCode, seatNo, startedAt, playerId: inputPlayerId } = parsed.data

  let playerId: string
  const requestedStartedAt = new Date(startedAt)
  const effectiveStartedAt =
    user.role === "player" ? new Date() : requestedStartedAt
  if (requestedStartedAt.getTime() > Date.now() + 60_000) {
    return { success: false, error: "開始時刻は現在時刻以前にしてください" }
  }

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
      if (!activePlayer) throw new Error("プレイヤーアカウントが無効です")
      if (!activeAdmin) throw new Error("管理者アカウントが無効です")

      // Check no active session
      const existing = await tx.session.findFirst({
        where: {
          playerId,
          status: { in: ["active", "on_break"] },
        },
      })
      if (existing) {
        throw new Error("既にアクティブなセッションがあります")
      }

      const [table, rate] = await Promise.all([
        tx.pokerTable.findFirst({
          where: {
            id: tableId,
            roomId,
            status: "active",
            room: { status: "active" },
          },
          include: {
            room: { select: { countryId: true } },
          },
        }),
        tx.rateOption.findFirst({
          where: {
            roomId,
            label: rateLabel,
            amountMinor: rateAmountMinor,
            currencyCode,
            status: "active",
          },
        }),
      ])
      if (!table) {
        throw new Error("選択したテーブルが見つかりません")
      }
      if (!rate) {
        throw new Error("選択したレートが見つからないか、内容が変更されています")
      }
      if (user.role === "player") {
        const approval = await tx.promoApplication.findFirst({
          where: {
            playerId,
            countryId: table.room.countryId,
            adminStatus: "approved",
          },
          select: { id: true },
        })
        if (!approval) {
          throw new Error("この国で管理者承認済みのプロモ申込がありません")
        }
      }
      if (seatNo > table.seatCount) {
        throw new Error("選択した席番号がテーブルの席数を超えています")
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
        throw new Error("この席は別のプレイヤーが使用中です。席をタップして押し忘れ報告を送ってください")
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
        },
      })

      return newSession
    })

    return { success: true, data: { sessionId: session.id } }
  } catch (e) {
    const message = e instanceof Error ? e.message : "セッション開始に失敗しました"
    return { success: false, error: message }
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
      if (!session) throw new Error("セッションが見つかりません")
      await assertSessionAccess(tx, user, session)
      if (session.status !== "active") throw new Error("アクティブなセッションのみ休憩できます")

      const updated = await tx.session.updateMany({
        where: { id: sessionId, status: "active" },
        data: { status: "on_break" },
      })
      if (updated.count !== 1) throw new Error("セッション状態が変更されました")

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
    const message = e instanceof Error ? e.message : "休憩の開始に失敗しました"
    return { success: false, error: message }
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
      if (!session) throw new Error("セッションが見つかりません")
      await assertSessionAccess(tx, user, session)
      if (session.status !== "on_break") throw new Error("休憩中のセッションのみ再開できます")

      const updated = await tx.session.updateMany({
        where: { id: sessionId, status: "on_break" },
        data: { status: "active" },
      })
      if (updated.count !== 1) throw new Error("セッション状態が変更されました")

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
    const message = e instanceof Error ? e.message : "セッション再開に失敗しました"
    return { success: false, error: message }
  }
}

// ---------------------------------------------------------------------------
// End Session
// ---------------------------------------------------------------------------

async function applySessionPoints(
  tx: any,
  playerId: string,
  sessionId: string,
  playMinutes: number,
  now: Date
) {
  // QR決済・直接付与・承認処理と同じプレイヤー行を排他し、
  // 残高集計とプロモ確定を直列化する。
  await lockPlayerBalance(tx, playerId)

  const session = await tx.session.findUnique({
    where: { id: sessionId },
    include: {
      room: true,
      events: {
        orderBy: [
          { occurredAt: "asc" },
          { createdAt: "asc" },
          { id: "asc" },
        ],
        select: {
          eventType: true,
          occurredAt: true,
          rateLabel: true,
        },
      },
    },
  })
  if (!session || session.playerId !== playerId) {
    throw new Error("ポイント計算対象のセッションを確認できません")
  }

  // 1. アクティブな未承認ミッションをロード
  const activeMissions = await tx.unapprovedPointAllocation.findMany({
    where: { playerId, status: "active" },
    orderBy: { createdAt: "asc" },
  })

  // 2. この稼働日に有効な、承認済みプロモ申込だけをロードする。
  // 店舗や従来の共通キャンペーンだけを根拠にポイントを付与しない。
  const sessionDate = session.startedAt.toISOString().slice(0, 10)
  const promoApplications = await tx.promoApplication.findMany({
    where: {
      playerId,
      adminStatus: "approved",
      promotionId: { not: null },
      visitStartDate: { lte: sessionDate },
      visitEndDate: { gte: sessionDate },
    },
    include: {
      promotion: {
        include: {
          pointCampaign: {
            include: {
              rules: {
                where: { status: "active" },
                orderBy: { createdAt: "desc" },
              },
            },
          },
        },
      },
    },
  })
  const eligiblePromotions = Array.from(
    promoApplications.reduce((byPromotion: Map<string, any>, application: any) => {
      const promotion = application.promotion
      const campaign = promotion?.pointCampaign
      const appliesToRoom =
        promotion?.targetAllRooms || promotion?.targetRoomIds.includes(session.roomId)
      const appliesToDate =
        campaign && campaign.startDate <= sessionDate && campaign.endDate >= sessionDate
      if (
        promotion?.kind === "promo" &&
        promotion.status === "active" &&
        campaign?.status === "active" &&
        appliesToRoom &&
        appliesToDate &&
        !byPromotion.has(promotion.id)
      ) {
        byPromotion.set(promotion.id, { application, promotion, campaign })
      }
      return byPromotion
    }, new Map<string, any>()).values(),
  )
  const promotionRules = eligiblePromotions.flatMap((eligible: any) =>
    eligible.campaign.rules.map((rule: any) => ({ ...eligible, rule })),
  )
  // 3. ミッションは全レート共通で、実際にプレイした時間をFIFO消化する。
  const missionResult = calculateSessionPointsV2(
    playMinutes,
    activeMissions,
    [],
  )
  // 終了時刻が修正されたセッションでは、監査用に元の end イベントも残る。
  // 現在の endedAt と一致する終了イベントだけを終端として扱い、修正後の
  // 稼働時間がレート別ポイント計算にも反映されるようにする。
  const effectiveEndAt = session.endedAt ?? now
  const pointTimelineEvents = session.events.filter(
    (event: { eventType: string; occurredAt: Date }) =>
      !["end", "force_end"].includes(event.eventType) ||
      event.occurredAt.getTime() === effectiveEndAt.getTime(),
  )
  const sessionRateSegments = reconcileRatePlaySegments(
    calculateRatePlaySegments(
      pointTimelineEvents,
      effectiveEndAt,
    ),
    playMinutes,
  )
  const regularRateSegments = dropLeadingPlayMinutes(
    sessionRateSegments,
    missionResult.totalMissionMinutes,
  )

  // プロモごとのルールをそれぞれ計算する。同時に複数プロモへ承認済みなら、
  // 各プロモの設定に基づく台帳を個別に残す。
  const regularGrants = promotionRules
    .filter(({ rule }: any) => rule.type === "continuous")
    .map(({ rule, promotion }: any) => {
      const targetRateLabels = getPointRuleTargetRateLabels(rule)
      const minutes = targetRateLabels.length
        ? minutesAtRates(regularRateSegments, targetRateLabels)
        : regularRateSegments.reduce(
            (sum: number, segment: { minutes: number }) => sum + segment.minutes,
            0,
          )
      const grant = calculateSessionPointsV2(minutes, [], [rule]).regularGrant
      return grant ? { ...grant, promotionTitle: promotion.title } : null
    })
    .filter(
      (
        grant,
      ): grant is NonNullable<typeof grant> =>
        Boolean(grant && grant.points > 0),
    )

  // 4. ミッション進捗の更新
  for (const mc of missionResult.missionConsumptions) {
    const mission = activeMissions.find((a: any) => a.id === mc.allocationId)
    if (!mission) continue

    const completedHours = mission.completedHours + mc.hoursConsumed
    const remainingPoints = mc.missionCompleted
      ? 0
      : Math.max(0, mission.remainingPoints - mc.pointsConsumed)
    const status = mc.missionCompleted ? "completed" : "active"
    const activatedAt = mc.missionCompleted ? now : mission.activatedAt

    await tx.unapprovedPointAllocation.update({
      where: { id: mission.id },
      data: {
        completedHours,
        remainingPoints,
        status,
        activatedAt,
      }
    })

    const currentBalance = await calculatePlayerBalance(tx, playerId)
    const activatedPoints = mc.missionCompleted ? mission.totalPoints : 0

    // プロモポイントはミッション完了時に初めて利用可能残高へ反映する。
    // 進捗中は監査ログのみ（delta=0）。
    await tx.pointLedgerEntry.create({
      data: {
        playerId,
        entryType: "point2_activate",
        pointsDelta: activatedPoints,
        balanceAfter: currentBalance + activatedPoints,
        relatedSessionId: sessionId,
        status: "applied",
        effectiveAt: now,
        expiresAt: mc.missionCompleted
          ? new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000)
          : null,
        note: mc.missionCompleted
          ? `ミッション完了: ${mission.totalPoints}pt プロモポイント確定`
          : `ミッション進捗: ${mc.hoursConsumed.toFixed(1)}h消化 (${mc.pointsConsumed}pt)`,
      }
    })
  }

  // 5. 通常ポイントの付与申請 (status: "pending")
  const expiresAt = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000)

  if (regularGrants.length > 0) {
    for (const regularGrant of regularGrants) {
      await tx.pointLedgerEntry.create({
        data: {
          playerId,
          entryType: "grant",
          pointsDelta: regularGrant.points,
          balanceAfter: 0,
          relatedSessionId: sessionId,
          relatedRuleId: regularGrant.ruleId ?? undefined,
          status: "pending",
          effectiveAt: now,
          expiresAt,
          sourceRoomId: session.roomId,
          sourceAmountMinor: regularGrant.points,
          appliedExchangeRate: 1,
          note: `プロモーション「${regularGrant.promotionTitle}」の稼働ポイント`,
        }
      })
    }
  }

  // 6. 達成報酬型は、プロモ申請ごとの訪問期間内における対象店舗の累計で判定する。
  for (const { rule, promotion, application } of promotionRules.filter(
    ({ rule }: any) => rule.type === "achievement",
  )) {
    const visitStart = new Date(`${application.visitStartDate}T00:00:00.000+09:00`)
    const visitEnd = new Date(`${application.visitEndDate}T23:59:59.999+09:00`)
    const sessionsInApplication = await tx.session.findMany({
      where: {
        playerId,
        status: { in: ["completed", "force_closed"] },
        startedAt: { gte: visitStart, lte: visitEnd },
        ...(promotion.targetAllRooms
          ? {}
          : { roomId: { in: promotion.targetRoomIds } }),
      },
      select: {
        roomId: true,
        endedAt: true,
        totalPlayMinutes: true,
        events: {
          orderBy: [
            { occurredAt: "asc" },
            { createdAt: "asc" },
            { id: "asc" },
          ],
          select: {
            eventType: true,
            occurredAt: true,
            rateLabel: true,
          },
        },
      },
    })
    const applicationSessionsWithRateSegments = sessionsInApplication.map(
      (applicationSession: any) => {
        const authoritativeMinutes = applicationSession.totalPlayMinutes ?? 0
        return {
          ...applicationSession,
          authoritativeMinutes,
          rateSegments: reconcileRatePlaySegments(
            calculateRatePlaySegments(
              applicationSession.events,
              applicationSession.endedAt ?? now,
            ),
            authoritativeMinutes,
          ),
        }
      },
    )
    const totalApplicationPlayMinutes = applicationSessionsWithRateSegments.reduce(
      (sum: number, applicationSession: any) => {
        const targetRateLabels = getPointRuleTargetRateLabels(rule)
        if (targetRateLabels.length === 0) {
          return sum + applicationSession.authoritativeMinutes
        }
        return sum + minutesAtRates(
          applicationSession.rateSegments,
          targetRateLabels,
        )
      },
      0,
    )

    const earnedRewards = earnedAchievementRewards(
      totalApplicationPlayMinutes,
      rule.params,
    )
    if (earnedRewards.length === 0) continue

    const allRuleRewards = await tx.pointLedgerEntry.findMany({
      where: {
        playerId,
        entryType: "grant_bonus",
        relatedRuleId: rule.id,
      },
      select: { note: true },
    })
    const applicationMarker = `[application:${application.id}]`
    const existingRewards = allRuleRewards.filter(
      (entry: { note: string | null }) =>
        !entry.note?.includes("[application:") || entry.note.includes(applicationMarker),
    )
    const existingKeys = new Set(
      existingRewards.flatMap((entry: { note: string | null }) => {
        const match = entry.note?.match(/\[reward:([^\]]+)\]/)
        return match?.[1] ? [match[1]] : []
      }),
    )
    // 旧単一条件で付与済みの履歴には識別キーがない。最初のマイルストーン
    // をその付与済み分として扱い、移行後の二重付与を防ぐ。
    const hasLegacyReward = existingRewards.some(
      (entry: { note: string | null }) => !entry.note?.includes("[reward:"),
    )
    const firstMilestoneKey = earnedRewards.find((reward) =>
      reward.key.startsWith("milestone:"),
    )?.key

    for (const reward of earnedRewards) {
      if (existingKeys.has(reward.key)) continue
      if (hasLegacyReward && reward.key === firstMilestoneKey) continue

      await tx.pointLedgerEntry.create({
        data: {
          playerId,
          entryType: "grant_bonus",
          pointsDelta: reward.points,
          balanceAfter: 0,
          relatedRuleId: rule.id,
          status: "pending",
          effectiveAt: now,
          expiresAt,
          sourceRoomId: session.roomId,
          note: `プロモーション「${promotion.title}」達成報酬: ${reward.label} ${applicationMarker} [reward:${reward.key}]`,
        },
      })
      existingKeys.add(reward.key)
    }
  }

  // 7. 有効期限の自動更新（最終稼働日から1年間）
  await tx.pointLedgerEntry.updateMany({
    where: {
      playerId,
      status: { in: ["applied", "approved", "pending"] },
      // 一度失効したクレジットは後日の稼働で復活させない。
      expiresAt: { gt: now },
    },
    data: { expiresAt },
  })
}

export async function endSession(sessionId: string): Promise<ActionResult> {
  const user = await requireAuth()

  try {
    await db.$transaction(async (tx) => {
      const session = await tx.session.findUnique({
        where: { id: sessionId },
        include: { events: { orderBy: { occurredAt: "asc" } } },
      })
      if (!session) throw new Error("セッションが見つかりません")
      await assertSessionAccess(tx, user, session)
      if (session.status !== "active" && session.status !== "on_break") {
        throw new Error("アクティブまたは休憩中のセッションのみ終了できます")
      }

      const now = new Date()
      const { totalPlayMinutes, totalBreakMinutes } = calculateSessionMinutes(
        session.events,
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
        throw new Error("セッションはすでに終了処理されています")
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
    })

    return { success: true, data: undefined }
  } catch (e) {
    const message = e instanceof Error ? e.message : "セッション終了に失敗しました"
    return { success: false, error: message }
  }
}

// ---------------------------------------------------------------------------
// Player session-time correction request
// ---------------------------------------------------------------------------

const endCorrectionRequestSchema = z.object({
  sessionId: z.string().min(1),
  startedAt: z.string().datetime().optional(),
  endedAt: z.string().datetime(),
  totalBreakMinutes: z.number().int().nonnegative().optional(),
  reason: z.string().trim().max(500).optional(),
})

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

function encodeSessionCorrectionNote(input: z.infer<typeof sessionCorrectionNoteSchema>) {
  return `${SESSION_CORRECTION_NOTE_PREFIX}${JSON.stringify(input)}`
}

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

export async function requestSessionEndCorrection(
  input: z.infer<typeof endCorrectionRequestSchema>,
): Promise<ActionResult> {
  const user = await requireAuth()
  if (user.role !== "player") {
    return { success: false, error: "プレイヤーのみ申請できます" }
  }

  const parsed = endCorrectionRequestSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "開始・休憩・終了時刻と申請理由を確認してください" }

  const requestedEndAt = new Date(parsed.data.endedAt)
  const now = new Date()
  if (requestedEndAt > now) {
    return { success: false, error: "終了時刻は現在時刻以前にしてください" }
  }

  try {
    await db.$transaction(async (tx) => {
      const session = await tx.session.findUnique({
        where: { id: parsed.data.sessionId },
        include: { events: { orderBy: { occurredAt: "asc" } } },
      })
      if (!session) throw new Error("セッションが見つかりません")
      if (session.playerId !== user.id) throw new Error("他のプレイヤーのセッションは申請できません")
      if (!["active", "on_break", "completed", "force_closed"].includes(session.status)) {
        throw new Error("このセッションは開始・休憩・終了時刻の修正を申請できません")
      }
      if (session.events.some((event) => event.eventType === "end_request")) {
        throw new Error("開始・休憩・終了時刻の修正依頼はすでに申請済みです")
      }

      const closingForgottenSession = ["active", "on_break"].includes(session.status)
      const eligibleEvents = session.events.filter(
        (event) => new Date(event.occurredAt) <= requestedEndAt,
      )
      const currentMinutes = closingForgottenSession
        ? calculateSessionMinutes(eligibleEvents, requestedEndAt)
        : {
            totalPlayMinutes: session.totalPlayMinutes ?? 0,
            totalBreakMinutes: session.totalBreakMinutes ?? 0,
          }
      const requestedStartAt = parsed.data.startedAt
        ? new Date(parsed.data.startedAt)
        : session.startedAt
      const requestedBreakMinutes =
        parsed.data.totalBreakMinutes ?? currentMinutes.totalBreakMinutes
      const requestedDurationMinutes = Math.floor(
        (requestedEndAt.getTime() - requestedStartAt.getTime()) / 60_000,
      )
      if (requestedStartAt > requestedEndAt) {
        throw new Error("開始時刻は終了時刻以前にしてください")
      }
      if (requestedBreakMinutes > requestedDurationMinutes) {
        throw new Error("休憩時間は開始から終了までの時間以内にしてください")
      }
      const correctedMinutes = {
        totalPlayMinutes: requestedDurationMinutes - requestedBreakMinutes,
        totalBreakMinutes: requestedBreakMinutes,
      }

      await tx.sessionEvent.create({
        data: {
          sessionId: session.id,
          eventType: "end_request",
          occurredAt: requestedEndAt,
          performedByActorType: "player",
          performedByActorId: user.id,
          note: encodeSessionCorrectionNote({
            startedAt: requestedStartAt.toISOString(),
            totalBreakMinutes: requestedBreakMinutes,
            reason: parsed.data.reason || "開始・休憩・終了時刻の修正依頼",
            originalStartedAt: session.startedAt.toISOString(),
            originalEndedAt: session.endedAt?.toISOString() ?? null,
            originalPlayMinutes: currentMinutes.totalPlayMinutes,
            originalBreakMinutes: currentMinutes.totalBreakMinutes,
          }),
        },
      })

      // 稼働中のまま終了を押し忘れていた場合は、申請時点で仮終了して席を解放する。
      // ポイントは店舗・管理者が申請を承認してログを確定した時に再計算する。
      if (closingForgottenSession) {
        await tx.session.update({
          where: { id: session.id },
          data: {
            status: "completed",
            endedAt: requestedEndAt,
            totalPlayMinutes: correctedMinutes.totalPlayMinutes,
            totalBreakMinutes: correctedMinutes.totalBreakMinutes,
            endedByActorType: "player",
            endedByActorId: user.id,
            updatedAt: now,
          },
        })
        await tx.sessionEvent.create({
          data: {
            sessionId: session.id,
            eventType: "end",
            occurredAt: requestedEndAt,
            performedByActorType: "player",
            performedByActorId: user.id,
            note: "終了押し忘れ申請による仮終了（確認待ち）",
          },
        })
        await tx.player.update({
          where: { id: session.playerId },
          data: { lastActiveAt: requestedEndAt },
        })
      }
    })

    return { success: true, data: undefined }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "修正依頼の申請に失敗しました" }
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
    await db.$transaction(async (tx) => {
      const session = await tx.session.findUnique({
        where: { id: sessionId },
        include: { events: { orderBy: { occurredAt: "asc" } } },
      })
      if (!session) throw new Error("セッションが見つかりません")
      await assertSessionAccess(tx, user, session)
      if (session.status !== "active" && session.status !== "on_break") {
        throw new Error("アクティブまたは休憩中のセッションのみ強制終了できます")
      }

      const now = new Date()
      const { totalPlayMinutes, totalBreakMinutes } = calculateSessionMinutes(
        session.events,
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
        throw new Error("セッションはすでに終了処理されています")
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
    })

    return { success: true, data: undefined }
  } catch (e) {
    const message = e instanceof Error ? e.message : "強制終了に失敗しました"
    return { success: false, error: message }
  }
}

// ---------------------------------------------------------------------------
// Seat Change
// ---------------------------------------------------------------------------

const seatChangeSchema = z.object({
  sessionId: z.string().min(1),
  tableId: z.string().min(1),
  seatNo: zSeatNo,
  rateLabel: z.string().optional(),
  rateAmountMinor: z.number().int().positive().optional(),
  currencyCode: z.string().length(3).optional(),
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
    return { success: false, error: "入力内容を確認してください" }
  }

  const { sessionId, tableId, seatNo, rateLabel, rateAmountMinor, currencyCode } = parsed.data

  try {
    await db.$transaction(async (tx) => {
      const session = await tx.session.findUnique({ where: { id: sessionId } })
      if (!session) throw new Error("セッションが見つかりません")
      await assertSessionAccess(tx, user, session)
      if (session.status !== "active") {
        throw new Error("アクティブなセッションのみ席変更できます")
      }

      const table = await tx.pokerTable.findFirst({
        where: {
          id: tableId,
          roomId: session.roomId,
          status: "active",
          room: { status: "active" },
        },
      })
      if (!table) throw new Error("選択したテーブルが見つかりません")
      if (seatNo > table.seatCount) {
        throw new Error("選択した席番号がテーブルの席数を超えています")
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
      if (occupied) throw new Error("この席は別のプレイヤーが使用中です")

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
          throw new Error("選択したレートが見つからないか、内容が変更されています")
        }
      }

      const isTransfer = tableId !== session.currentTableId
      const eventType = isTransfer ? "transfer" : "seat_change"

      await tx.session.update({
        where: { id: sessionId },
        data: {
          currentTableId: tableId,
          currentSeatNo: seatNo,
          ...(rateLabel !== undefined && { currentRateLabel: rateLabel }),
          ...(rateAmountMinor !== undefined && { currentRateAmountMinor: rateAmountMinor }),
          ...(currencyCode !== undefined && { currentCurrencyCode: currencyCode }),
        },
      })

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
    const message = e instanceof Error ? e.message : "席変更に失敗しました"
    return { success: false, error: message }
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
      room: true,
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
      player: { select: { id: true, screenName: true, email: true } },
      room: true,
      currentTable: true,
      events: { orderBy: { occurredAt: "asc" } },
    },
  })
  if (!session) return null
  await assertSessionAccess(db, user, session)
  return session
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
    take: Math.min(Math.max(limit, 1), 100),
    include: {
      room: true,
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

  return db.session.findFirst({
    where: {
      playerId,
      status: { in: ["active", "on_break"] },
      ...(user.role === "shop_staff" ? { roomId: user.scopeId } : {}),
    },
    include: {
      room: true,
      currentTable: true,
      events: { orderBy: { occurredAt: "asc" } },
    },
  })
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
      room: { select: { id: true, name: true } },
      currentTable: { select: { id: true, name: true } },
    },
    orderBy: { startedAt: "asc" },
  })

  return sessions.map((session) => ({
    id: session.id,
    status: session.status,
    startedAt: session.startedAt.toISOString(),
    player: session.player,
    room: session.room,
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
  player: {
    id: string
    screenName: string
    realNameAlpha: string
    email: string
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
  events: EventLike[],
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
          room: { select: { id: true, name: true } },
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
      player: session.player,
      room: session.room,
      table: session.currentTable,
      seatNo: session.currentSeatNo,
      rateLabel: session.currentRateLabel,
      rateAmountMinor: session.currentRateAmountMinor,
      currencyCode: session.currentCurrencyCode,
    }
  })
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
    return {
      success: false,
      error: e instanceof Error ? e.message : "稼働時間修正申請の承認に失敗しました",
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

type EventLike = { eventType: string; occurredAt: Date }

function calculateSessionMinutes(
  events: EventLike[],
  endTime: Date,
): { totalPlayMinutes: number; totalBreakMinutes: number } {
  let totalPlayMs = 0
  let totalBreakMs = 0
  let lastPlayStart: Date | null = null
  let lastBreakStart: Date | null = null

  for (const event of events) {
    const t = new Date(event.occurredAt)
    switch (event.eventType) {
      case "start":
      case "resume":
        if (lastBreakStart) {
          totalBreakMs += t.getTime() - lastBreakStart.getTime()
          lastBreakStart = null
        }
        lastPlayStart = t
        break
      case "break":
        if (lastPlayStart) {
          totalPlayMs += t.getTime() - lastPlayStart.getTime()
          lastPlayStart = null
        }
        lastBreakStart = t
        break
      case "end":
      case "force_end":
        if (lastPlayStart) {
          totalPlayMs += t.getTime() - lastPlayStart.getTime()
          lastPlayStart = null
        }
        if (lastBreakStart) {
          totalBreakMs += t.getTime() - lastBreakStart.getTime()
          lastBreakStart = null
        }
        break
    }
  }

  // If session is still active/on_break, calculate up to endTime
  if (lastPlayStart) {
    totalPlayMs += endTime.getTime() - lastPlayStart.getTime()
  }
  if (lastBreakStart) {
    totalBreakMs += endTime.getTime() - lastBreakStart.getTime()
  }

  return {
    totalPlayMinutes: Math.floor(totalPlayMs / 60000),
    totalBreakMinutes: Math.floor(totalBreakMs / 60000),
  }
}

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
      adminStatus: "approved",
    },
    select: { countryId: true },
  })

  const countryIds = [...new Set(approvals.map((approval) => approval.countryId))]
  return db.pokerRoom.findMany({
    where: { countryId: { in: countryIds }, status: "active" },
    include: { country: true },
    orderBy: { name: "asc" },
  })
}

/** アクティブな国一覧 */
export async function getActiveCountries() {
  return db.country.findMany({
    where: { status: "active" },
    orderBy: { name: "asc" },
  })
}

/** 指定ルームのアクティブなテーブル一覧 */
export async function getTablesForRoom(roomId: string) {
  return db.pokerTable.findMany({
    where: { roomId, status: "active" },
    orderBy: { sortOrder: "asc" },
  })
}

/**
 * 現場でテーブルの席数が増えた場合に、座席マップから1席追加する。
 * プレイヤーは利用可能店舗、店舗スタッフは自店舗のテーブルのみ操作可能。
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
      const approval = await db.promoApplication.findFirst({
        where: {
          playerId: user.id,
          countryId: table.room.countryId,
          adminStatus: "approved",
        },
        select: { id: true },
      })
      if (!approval) {
        return { success: false, error: "管理者承認済みの国にある店舗のみ変更できます" }
      }
    }
    if (!["player", "shop_staff", "admin"].includes(user.role)) {
      return { success: false, error: "席を追加する権限がありません" }
    }

    // 条件付き更新にして、同時操作があっても20席を超えないようにする。
    const updated = await db.pokerTable.updateMany({
      where: { id: table.id, status: "active", seatCount: { lt: 20 } },
      data: { seatCount: { increment: 1 } },
    })
    if (updated.count === 0) {
      return { success: false, error: "追加できる席数は最大20席です" }
    }

    const next = await db.pokerTable.findUnique({
      where: { id: table.id },
      select: { seatCount: true },
    })
    return { success: true, data: { seatCount: next?.seatCount ?? table.seatCount + 1 } }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "席の追加に失敗しました" }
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
      const table = await tx.pokerTable.findFirst({
        where: { id: tableId, roomId: staff.scopeId, status: "active" },
        select: { id: true, seatCount: true },
      })
      if (!table) {
        throw new Error("テーブルが見つかりません")
      }
      if (table.seatCount <= 1) {
        throw new Error("減らせる席数は最低1席までです")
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
        throw new Error(`席 #${table.seatCount} は使用中のため減らせません`)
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
        throw new Error("席数が更新されています。画面を更新してください")
      }

      return table.seatCount - 1
    })

    return { success: true, data: { seatCount } }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "席の削減に失敗しました" }
  }
}

/** 指定ルームのアクティブなレートオプション一覧 */
export async function getRateOptionsForRoom(roomId: string) {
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
        throw new Error("この席はすでに解放されています。画面を更新してください")
      }
      if (occupied.playerId === user.id) {
        throw new Error("自分の稼働は稼働画面から開始・休憩・終了時刻の修正を申請してください")
      }
      if (occupied.events.length > 0) {
        throw new Error("この席の押し忘れはすでに店舗へ報告済みです")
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
    })

    return { success: true, data: undefined }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "押し忘れ報告に失敗しました" }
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
    }),
    db.session.findMany({
      where: { roomId, status: { in: ["active", "on_break"] } },
      include: {
        player: { select: { id: true, screenName: true, realNameAlpha: true } },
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
    sessions: activeSessions
      .filter((s) => s.currentTableId === table.id)
      .map((s) => ({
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
      })),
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
    return pauseSession(sessionId)
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "操作に失敗しました" }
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
    return resumeSession(sessionId)
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "操作に失敗しました" }
  }
}

// ---------------------------------------------------------------------------
// Shop Staff — Force End (強制終了)
// ---------------------------------------------------------------------------

export async function staffForceEnd(sessionId: string): Promise<ActionResult> {
  try {
    await requireShopStaff()
    return forceEndSession(sessionId, "店舗スタッフによる強制終了")
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "操作に失敗しました" }
  }
}

// ---------------------------------------------------------------------------
// Shop Staff — Transfer Seat (席移動)
// ---------------------------------------------------------------------------

const transferSchema = z.object({
  sessionId: z.string().min(1),
  tableId: z.string().min(1),
  seatNo: zSeatNo,
  rateLabel: z.string().min(1),
  rateAmountMinor: z.number().int().positive(),
  currencyCode: z.string().length(3),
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
    rateLabel,
    rateAmountMinor,
    currencyCode,
  } = parsed.data

  try {
    const session = await db.session.findFirst({
      where: { id: sessionId, roomId: staff.scopeId },
    })
    if (!session) return { success: false, error: "セッションが見つかりません" }
    if (!["active", "on_break"].includes(session.status)) {
      return { success: false, error: "終了済みのセッションです" }
    }

    return changeSeat({
      sessionId,
      tableId,
      seatNo,
      rateLabel,
      rateAmountMinor,
      currencyCode,
    })
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "席移動に失敗しました" }
  }
}

// ---------------------------------------------------------------------------
// Update Session Log & Recalculate Points
// ---------------------------------------------------------------------------

const updateSessionSchema = z.object({
  sessionId: z.string().min(1),
  endRequestId: z.string().min(1).optional(),
  startedAt: z.string().min(1),
  endedAt: z.string().min(1),
  rateLabel: z.string().min(1),
  rateAmountMinor: z.number().int().nonnegative(),
  currencyCode: z.string().length(3),
  totalPlayMinutes: z.number().int().nonnegative(),
  totalBreakMinutes: z.number().int().nonnegative(),
  manualPointAdjustment: z.boolean().optional(),
})

export async function updateSessionLog(
  input: z.infer<typeof updateSessionSchema>,
): Promise<ActionResult> {
  const user = await requireAuth()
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
    const session = await db.session.findUnique({
      where: { id: sessionId },
    })
    if (!session) return { success: false, error: "セッションが見つかりません" }

    // 権限検証
    if (user.role === "shop_staff" && user.scopeId !== session.roomId) {
      return { success: false, error: "このセッションの編集権限がありません" }
    } else if (user.role !== "admin" && user.role !== "shop_staff") {
      return { success: false, error: "編集権限がありません" }
    }
    if (manualPointAdjustment && user.role !== "admin") {
      return { success: false, error: "個別調整は管理者のみ実行できます" }
    }

    const previousPlayMinutes = session.totalPlayMinutes ?? 0
    const closingActiveSession = session.status === "active" || session.status === "on_break"
    const pendingEndRequest = await db.sessionEvent.findFirst({
      where: {
        sessionId,
        eventType: "end_request",
        ...(endRequestId ? { id: endRequestId } : {}),
      },
      select: { id: true },
    })
    if (endRequestId && !pendingEndRequest) {
      return { success: false, error: "申請はすでに処理済みです" }
    }

    await db.$transaction(async (tx) => {
      await assertSessionAccess(tx, user, session)

      // 残高を変更するQR決済・付与・承認と直列化する。
      // 確定済みポイントを物理削除して、既に使われた残高を巻き戻すことはしない。
      await lockPlayerBalance(tx, session.playerId)
      const confirmedSessionCredit = await tx.pointLedgerEntry.findFirst({
        where: {
          relatedSessionId: sessionId,
          status: { in: ["approved", "applied"] },
          pointsDelta: { not: 0 },
        },
        select: { id: true },
      })
      if (confirmedSessionCredit) {
        throw new Error(
          "このセッションには確定済みポイントがあるため自動再計算できません。ポイント調整が必要な場合は管理者へ連絡してください",
        )
      }

      // 1. セッションレコードの更新
      await tx.session.update({
        where: { id: sessionId },
        data: {
          startedAt: new Date(startedAt),
          endedAt: new Date(endedAt),
          currentRateLabel: rateLabel,
          currentRateAmountMinor: rateAmountMinor,
          currentCurrencyCode: currencyCode,
          totalPlayMinutes,
          totalBreakMinutes,
          ...(closingActiveSession
            ? {
                status: "completed",
                endedByActorType: user.role,
                endedByActorId: user.id,
              }
            : {}),
          updatedAt: new Date(),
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
          editedAt: new Date(),
        },
      })
      if (endRequestId && approvedRequests.count !== 1) {
        throw new Error("申請はすでに処理済みです")
      }

      // 2. 編集履歴用のイベントを生成
      await tx.sessionEvent.create({
        data: {
          sessionId,
          eventType: closingActiveSession || pendingEndRequest ? "end" : "seat_change",
          occurredAt: closingActiveSession || pendingEndRequest ? new Date(endedAt) : new Date(),
          performedByActorType: user.role === "admin" ? "admin" : "shop_staff",
          performedByActorId: user.id,
          note: closingActiveSession || pendingEndRequest
            ? `開始・休憩・終了時刻修正依頼を承認 (稼働:${totalPlayMinutes}分)${manualPointAdjustment ? " / ポイント手動調整" : ""}`
            : `セッションログ編集 (稼働:${totalPlayMinutes}分, レート:${rateLabel})`,
        },
      })

      if (closingActiveSession) {
        await tx.player.update({
          where: { id: session.playerId },
          data: { lastActiveAt: new Date(endedAt) },
        })
      }

      // 3. ミッション進捗は旧スキーマ上で「どのセッションが何時間消化したか」
      // を特定できないため、他セッションの完了報酬を再オープンして二重付与
      // しないよう、進捗がある場合は自動再計算を停止する。
      const progressedMission = await tx.unapprovedPointAllocation.findFirst({
        where: {
          playerId: session.playerId,
          status: { in: ["active", "completed"] },
          completedHours: { gt: 0 },
        },
        select: { id: true },
      })
      if (progressedMission && !manualPointAdjustment) {
        throw new Error(
          "プロモミッション進捗があるため、このセッションは自動再計算できません。管理者による個別調整が必要です",
        )
      }

      // 手動調整時は既存ポイントとプロモ進捗を維持する。管理者が別途明細を確認して調整する。
      if (!manualPointAdjustment) {
        // 以前の ledger エントリを物理削除
        await tx.pointLedgerEntry.deleteMany({
          where: { relatedSessionId: sessionId },
        })

        // 4. 新しい稼働時間とレートに基づいてポイントを自動再計算して適用
        if (totalPlayMinutes > 0) {
          await applySessionPoints(tx, session.playerId, sessionId, totalPlayMinutes, new Date())
        }
      }
    })

    return { success: true, data: undefined }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "再計算に失敗しました" }
  }
}
