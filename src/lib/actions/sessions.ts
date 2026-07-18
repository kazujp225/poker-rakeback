"use server"

import { z } from "zod"
import { db } from "@/lib/db"
import { requireAuth, requireShopStaff, requireShopContext } from "@/lib/auth/require-role"
import { zSeatNo } from "@/lib/validations/common"
import type { ActionResult } from "./types"
import { calculateSessionPointsV2 } from "@/lib/points/calculate"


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

      const table = await tx.pokerTable.findFirst({
        where: { id: tableId, roomId, status: "active" },
      })
      if (!table) {
        throw new Error("選択したテーブルが見つかりません")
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
          startedAt: new Date(startedAt),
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
          occurredAt: new Date(startedAt),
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
      if (user.role === "player" && session.playerId !== user.id) {
        throw new Error("他のプレイヤーのセッションは操作できません")
      }
      if (session.status !== "active") throw new Error("アクティブなセッションのみ休憩できます")

      await tx.session.update({
        where: { id: sessionId },
        data: { status: "on_break" },
      })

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
      if (user.role === "player" && session.playerId !== user.id) {
        throw new Error("他のプレイヤーのセッションは操作できません")
      }
      if (session.status !== "on_break") throw new Error("休憩中のセッションのみ再開できます")

      await tx.session.update({
        where: { id: sessionId },
        data: { status: "active" },
      })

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
  // 1. アクティブな未承認ミッションをロード
  const activeMissions = await tx.unapprovedPointAllocation.findMany({
    where: { playerId, status: "active" },
    orderBy: { createdAt: "asc" },
  })

  // 2. 有効なポイントルールをロード（アクティブなキャンペーンに紐づくもの）
  const pointRules = await tx.pointRule.findMany({
    where: {
      status: "active",
      campaign: { status: "active" }
    },
    include: { campaign: true }
  })

  // 3. calculateSessionPointsV2 を使って計算
  const result = calculateSessionPointsV2(playMinutes, activeMissions, pointRules)

  // 4. ミッション進捗の更新
  for (const mc of result.missionConsumptions) {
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

    // ミッション消化分の台帳エントリ（プロモポイントは remainingPoints 経由で
    //   即時残高に反映済みのため、pointsDelta は常に 0。完了時のログのみ記録）
    await tx.pointLedgerEntry.create({
      data: {
        playerId,
        entryType: "point2_activate",
        pointsDelta: 0,
        balanceAfter: 0,
        relatedSessionId: sessionId,
        status: "applied",
        effectiveAt: now,
        note: mc.missionCompleted
          ? `ミッション完了: ${mission.totalPoints}pt プロモ達成`
          : `ミッション進捗: ${mc.hoursConsumed.toFixed(1)}h消化 (${mc.pointsConsumed}pt)`,
      }
    })
  }

  // 5. 通常ポイントの付与申請 (status: "pending")
  const expiresAt = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000)

  if (result.regularGrant && result.regularGrant.points > 0) {
    const session = await tx.session.findUnique({
      where: { id: sessionId },
      include: { room: true },
    })
    const countryId = session?.room?.countryId

    let appliedExchangeRate = 1.0
    let sourceCurrencyCode = session?.currentCurrencyCode ?? "JPY"

    if (countryId) {
      const rate = await tx.exchangeRate.findFirst({
        where: { countryId, effectiveTo: null },
        orderBy: { effectiveFrom: "desc" },
      })
      if (rate) {
        appliedExchangeRate = rate.pointsPerCurrencyUnit
        sourceCurrencyCode = rate.currencyCode
      }
    }

    const sourceAmountMinor = result.regularGrant.points
    const pointsDelta = Math.round(sourceAmountMinor * appliedExchangeRate)

    await tx.pointLedgerEntry.create({
      data: {
        playerId,
        entryType: "grant",
        pointsDelta,
        balanceAfter: 0,
        relatedSessionId: sessionId,
        relatedRuleId: result.regularGrant.ruleId ?? undefined,
        status: "pending",
        effectiveAt: now,
        expiresAt,
        sourceCurrencyCode,
        sourceAmountMinor,
        appliedExchangeRate,
      }
    })
  }

  // 6. 達成報酬型（achievement）の判定とボーナスポイント自動算出
  const promo = await tx.promoApplication.findFirst({
    where: { playerId, adminStatus: "approved" },
    orderBy: { createdAt: "asc" },
  })
  const playerObj = await tx.player.findUnique({ where: { id: playerId } })
  const baseDate = promo ? promo.createdAt : (playerObj?.createdAt || now)

  const diffTime = now.getTime() - baseDate.getTime()
  const diffDays = Math.floor(diffTime / (24 * 60 * 60 * 1000))
  const coolIndex = Math.floor(diffDays / 30)
  const coolStart = new Date(baseDate.getTime() + coolIndex * 30 * 24 * 60 * 60 * 1000)
  const coolEnd = new Date(baseDate.getTime() + (coolIndex + 1) * 30 * 24 * 60 * 60 * 1000)

  // このクール期間中（[coolStart, coolEnd]）の全セッションの合計稼働時間（分）を取得
  const sessionsInCool = await tx.session.findMany({
    where: {
      playerId,
      status: { in: ["completed", "force_closed"] },
      endedAt: {
        gte: coolStart,
        lte: coolEnd,
      },
    },
    select: { totalPlayMinutes: true },
  })
  const totalCoolPlayMinutes = sessionsInCool.reduce((sum: number, s: any) => sum + (s.totalPlayMinutes ?? 0), 0)

  // 達成報酬型（achievement）ルールの判定
  const achievementRules = pointRules.filter((r: any) => r.type === "achievement")
  for (const rule of achievementRules) {
    const params = rule.params as { thresholdMinutes?: number; bonusPoints?: number }
    const thresholdMinutes = params.thresholdMinutes ?? 0
    const bonusPoints = params.bonusPoints ?? 0

    if (thresholdMinutes > 0 && bonusPoints > 0) {
      if (totalCoolPlayMinutes >= thresholdMinutes) {
        // 重複チェック
        const alreadyGranted = await tx.pointLedgerEntry.findFirst({
          where: {
            playerId,
            entryType: "grant_bonus",
            relatedRuleId: rule.id,
            createdAt: {
              gte: coolStart,
              lte: coolEnd,
            },
          },
        })

        if (!alreadyGranted) {
          await tx.pointLedgerEntry.create({
            data: {
              playerId,
              entryType: "grant_bonus",
              pointsDelta: bonusPoints,
              balanceAfter: 0,
              relatedRuleId: rule.id,
              status: "pending",
              effectiveAt: now,
              expiresAt,
              note: `達成報酬ボーナス: クール通算稼働${Math.floor(totalCoolPlayMinutes / 60)}h達成`,
            },
          })
        }
      }
    }
  }

  // 7. 有効期限の自動更新（最終稼働日から1年間）
  await tx.pointLedgerEntry.updateMany({
    where: {
      playerId,
      status: { in: ["applied", "approved", "pending"] },
      expiresAt: { not: null },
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
      if (user.role === "player" && session.playerId !== user.id) {
        throw new Error("他のプレイヤーのセッションは操作できません")
      }
      if (session.status !== "active" && session.status !== "on_break") {
        throw new Error("アクティブまたは休憩中のセッションのみ終了できます")
      }

      const now = new Date()
      const { totalPlayMinutes, totalBreakMinutes } = calculateSessionMinutes(
        session.events,
        now,
      )

      await tx.session.update({
        where: { id: sessionId },
        data: {
          status: "completed",
          endedAt: now,
          totalPlayMinutes,
          totalBreakMinutes,
          endedByActorType: user.role,
          endedByActorId: user.id,
        },
      })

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
// Player end-time correction request
// ---------------------------------------------------------------------------

const endCorrectionRequestSchema = z.object({
  sessionId: z.string().min(1),
  endedAt: z.string().datetime(),
  reason: z.string().trim().max(500).optional(),
})

export async function requestSessionEndCorrection(
  input: z.infer<typeof endCorrectionRequestSchema>,
): Promise<ActionResult> {
  const user = await requireAuth()
  if (user.role !== "player") {
    return { success: false, error: "プレイヤーのみ申請できます" }
  }

  const parsed = endCorrectionRequestSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "終了時刻と申請理由を確認してください" }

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
        throw new Error("このセッションは終了時刻修正を申請できません")
      }
      if (requestedEndAt < session.startedAt) {
        throw new Error("終了時刻は開始時刻以降にしてください")
      }
      if (session.events.some((event) => event.eventType === "end_request")) {
        throw new Error("終了時刻修正依頼はすでに申請済みです")
      }

      const closingForgottenSession = ["active", "on_break"].includes(session.status)
      const eligibleEvents = session.events.filter(
        (event) => new Date(event.occurredAt) <= requestedEndAt,
      )
      const correctedMinutes = closingForgottenSession
        ? calculateSessionMinutes(eligibleEvents, requestedEndAt)
        : null

      await tx.sessionEvent.create({
        data: {
          sessionId: session.id,
          eventType: "end_request",
          occurredAt: requestedEndAt,
          performedByActorType: "player",
          performedByActorId: user.id,
          note: parsed.data.reason || "終了時刻の修正依頼",
        },
      })

      // 稼働中のまま終了を押し忘れていた場合は、申請時点で仮終了して席を解放する。
      // ポイントは店舗・管理者が申請を承認してログを確定した時に再計算する。
      if (closingForgottenSession && correctedMinutes) {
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
      if (session.status !== "active" && session.status !== "on_break") {
        throw new Error("アクティブまたは休憩中のセッションのみ強制終了できます")
      }

      const now = new Date()
      const { totalPlayMinutes, totalBreakMinutes } = calculateSessionMinutes(
        session.events,
        now,
      )

      await tx.session.update({
        where: { id: sessionId },
        data: {
          status: "force_closed",
          endedAt: now,
          totalPlayMinutes,
          totalBreakMinutes,
          endedByActorType: user.role,
          endedByActorId: user.id,
        },
      })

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
})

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
      if (user.role === "player" && session.playerId !== user.id) {
        throw new Error("他のプレイヤーのセッションは操作できません")
      }
      if (session.status !== "active") {
        throw new Error("アクティブなセッションのみ席変更できます")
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
  return db.session.findFirst({
    where: {
      playerId,
      status: { in: ["active", "on_break"] },
    },
    include: {
      room: true,
      currentTable: true,
      events: { orderBy: { occurredAt: "asc" } },
    },
  })
}

export async function getSessionDetail(sessionId: string) {
  return db.session.findUnique({
    where: { id: sessionId },
    include: {
      player: { select: { id: true, screenName: true, email: true } },
      room: true,
      currentTable: true,
      events: { orderBy: { occurredAt: "asc" } },
    },
  })
}

export async function getPlayerSessionHistory(playerId: string, limit = 10) {
  return db.session.findMany({
    where: {
      playerId,
      status: { in: ["completed", "force_closed"] },
    },
    orderBy: { startedAt: "desc" },
    take: limit,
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
  return db.session.findFirst({
    where: {
      playerId,
      status: { in: ["active", "on_break"] },
    },
    include: {
      room: true,
      currentTable: true,
      events: { orderBy: { occurredAt: "asc" } },
    },
  })
}

export async function getFloorSnapshot(roomId: string) {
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

/** プレイヤーが承認されている店舗（ポーカールーム）一覧を返す。
 *  プロモ申込の shopStatus === "approved" のものを対象とする。
 *  承認済みがない場合は全ルームを返す（開発用フォールバック）。 */
export async function getApprovedRoomsForPlayer(playerId: string) {
  const approvals = await db.shopApproval.findMany({
    where: { promoApplication: { playerId }, shopStatus: "approved" },
    select: { roomId: true },
  })

  if (approvals.length > 0) {
    const roomIds = [...new Set(approvals.map((a) => a.roomId))]
    return db.pokerRoom.findMany({
      where: { id: { in: roomIds } },
      include: { country: true },
      orderBy: { name: "asc" },
    })
  }

  // 開発用フォールバック: 承認済みがなければ全アクティブルームを返す
  return db.pokerRoom.findMany({
    where: { status: "active" },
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
      select: { id: true, roomId: true, seatCount: true, status: true },
    })
    if (!table || table.status !== "active") {
      return { success: false, error: "テーブルが見つかりません" }
    }

    if (user.role === "shop_staff" && user.scopeId !== table.roomId) {
      return { success: false, error: "この店舗のテーブルは変更できません" }
    }
    if (user.role === "player") {
      const approvals = await db.shopApproval.findMany({
        where: {
          promoApplication: { playerId: user.id },
          shopStatus: "approved",
        },
        select: { roomId: true },
      })
      if (
        approvals.length > 0 &&
        !approvals.some((approval) => approval.roomId === table.roomId)
      ) {
        return { success: false, error: "利用登録済み店舗のテーブルのみ変更できます" }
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
        throw new Error("自分の稼働は稼働画面から終了時刻の修正を申請してください")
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
  await requireShopContext(roomId)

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
  const staff = await requireShopStaff()
  try {
    const session = await db.session.findUnique({ where: { id: sessionId } })
    if (!session) return { success: false, error: "セッションが見つかりません" }
    if (session.status !== "active") return { success: false, error: "稼働中のセッションのみ休憩にできます" }

    await requireShopContext(session.roomId)

    await db.$transaction([
      db.sessionEvent.create({
        data: {
          sessionId,
          eventType: "break",
          occurredAt: new Date(),
          performedByActorType: "shop_staff",
          performedByActorId: staff.id,
        },
      }),
      db.session.update({
        where: { id: sessionId },
        data: { status: "on_break", updatedAt: new Date() },
      }),
    ])
    return { success: true, data: undefined }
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
  const staff = await requireShopStaff()
  try {
    const session = await db.session.findUnique({ where: { id: sessionId } })
    if (!session) return { success: false, error: "セッションが見つかりません" }
    if (session.status !== "on_break") return { success: false, error: "休憩中のセッションのみ復帰できます" }

    await requireShopContext(session.roomId)

    await db.$transaction([
      db.sessionEvent.create({
        data: {
          sessionId,
          eventType: "resume",
          occurredAt: new Date(),
          performedByActorType: "shop_staff",
          performedByActorId: staff.id,
        },
      }),
      db.session.update({
        where: { id: sessionId },
        data: { status: "active", updatedAt: new Date() },
      }),
    ])
    return { success: true, data: undefined }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "操作に失敗しました" }
  }
}

// ---------------------------------------------------------------------------
// Shop Staff — Force End (強制終了)
// ---------------------------------------------------------------------------

export async function staffForceEnd(sessionId: string): Promise<ActionResult> {
  const staff = await requireShopStaff()
  try {
    const session = await db.session.findUnique({
      where: { id: sessionId },
      include: { events: { orderBy: { occurredAt: "asc" } } },
    })
    if (!session) return { success: false, error: "セッションが見つかりません" }
    if (!["active", "on_break"].includes(session.status)) {
      return { success: false, error: "終了済みのセッションです" }
    }

    await requireShopContext(session.roomId)

    const now = new Date()
    const { totalPlayMinutes, totalBreakMinutes } = calculateSessionMinutes(session.events, now)

    await db.$transaction([
      db.sessionEvent.create({
        data: {
          sessionId,
          eventType: "force_end",
          occurredAt: now,
          performedByActorType: "shop_staff",
          performedByActorId: staff.id,
        },
      }),
      db.session.update({
        where: { id: sessionId },
        data: {
          status: "force_closed",
          endedAt: now,
          totalPlayMinutes,
          totalBreakMinutes,
          endedByActorType: "shop_staff",
          endedByActorId: staff.id,
          updatedAt: now,
        },
      }),
    ])
    return { success: true, data: undefined }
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
  rateAmountMinor: z.number().int().nonnegative(),
})

export async function staffTransferSeat(
  input: z.infer<typeof transferSchema>,
): Promise<ActionResult> {
  const staff = await requireShopStaff()
  const parsed = transferSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }

  const { sessionId, tableId, seatNo, rateLabel, rateAmountMinor } = parsed.data

  try {
    const session = await db.session.findUnique({ where: { id: sessionId } })
    if (!session) return { success: false, error: "セッションが見つかりません" }
    if (!["active", "on_break"].includes(session.status)) {
      return { success: false, error: "終了済みのセッションです" }
    }

    await requireShopContext(session.roomId)

    // 席衝突チェック
    const conflict = await db.session.findFirst({
      where: {
        id: { not: sessionId },
        currentTableId: tableId,
        currentSeatNo: seatNo,
        status: { in: ["active", "on_break"] },
      },
    })
    if (conflict) {
      return { success: false, error: `席#${seatNo}は他のプレイヤーが使用中です` }
    }

    await db.$transaction([
      db.sessionEvent.create({
        data: {
          sessionId,
          eventType: "transfer",
          occurredAt: new Date(),
          tableId,
          seatNo,
          rateLabel,
          rateAmountMinor,
          currencyCode: session.currentCurrencyCode ?? "PHP",
          performedByActorType: "shop_staff",
          performedByActorId: staff.id,
        },
      }),
      db.session.update({
        where: { id: sessionId },
        data: {
          currentTableId: tableId,
          currentSeatNo: seatNo,
          currentRateLabel: rateLabel,
          currentRateAmountMinor: rateAmountMinor,
          updatedAt: new Date(),
        },
      }),
    ])
    return { success: true, data: undefined }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "席移動に失敗しました" }
  }
}

// ---------------------------------------------------------------------------
// Update Session Log & Recalculate Points
// ---------------------------------------------------------------------------

const updateSessionSchema = z.object({
  sessionId: z.string().min(1),
  startedAt: z.string().min(1),
  endedAt: z.string().min(1),
  rateLabel: z.string().min(1),
  rateAmountMinor: z.number().int().nonnegative(),
  currencyCode: z.string().length(3),
  totalPlayMinutes: z.number().int().nonnegative(),
  totalBreakMinutes: z.number().int().nonnegative(),
})

export async function updateSessionLog(
  input: z.infer<typeof updateSessionSchema>,
): Promise<ActionResult> {
  const user = await requireAuth()
  const parsed = updateSessionSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }

  const {
    sessionId,
    startedAt,
    endedAt,
    rateLabel,
    rateAmountMinor,
    currencyCode,
    totalPlayMinutes,
    totalBreakMinutes,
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

    const previousPlayMinutes = session.totalPlayMinutes ?? 0
    const closingActiveSession = session.status === "active" || session.status === "on_break"
    const pendingEndRequest = await db.sessionEvent.findFirst({
      where: { sessionId, eventType: "end_request" },
      select: { id: true },
    })

    await db.$transaction(async (tx) => {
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

      // 保留中の終了時刻修正依頼を承認済みにして監査履歴を残す
      await tx.sessionEvent.updateMany({
        where: { sessionId, eventType: "end_request" },
        data: {
          eventType: "end_request_approved",
          editedByActorType: user.role === "admin" ? "admin" : "shop_staff",
          editedByActorId: user.id,
          editedAt: new Date(),
        },
      })

      // 2. 編集履歴用のイベントを生成
      await tx.sessionEvent.create({
        data: {
          sessionId,
          eventType: closingActiveSession || pendingEndRequest ? "end" : "seat_change",
          occurredAt: closingActiveSession || pendingEndRequest ? new Date(endedAt) : new Date(),
          performedByActorType: user.role === "admin" ? "admin" : "shop_staff",
          performedByActorId: user.id,
          note: closingActiveSession || pendingEndRequest
            ? `終了時刻修正依頼を承認 (稼働:${totalPlayMinutes}分)`
            : `セッションログ編集 (稼働:${totalPlayMinutes}分, レート:${rateLabel})`,
        },
      })

      if (closingActiveSession) {
        await tx.player.update({
          where: { id: session.playerId },
          data: { lastActiveAt: new Date(endedAt) },
        })
      }

      // 3. 以前のポイント進捗の差し戻し
      const previousAllocations = await tx.unapprovedPointAllocation.findMany({
        where: { playerId: session.playerId, status: { in: ["active", "completed"] } },
      })
      for (const mission of previousAllocations) {
        const elapsedHours = previousPlayMinutes / 60
        const undoneHours = Math.max(0, mission.completedHours - elapsedHours)
        
        await tx.unapprovedPointAllocation.update({
          where: { id: mission.id },
          data: {
            completedHours: undoneHours,
            status: "active",
          },
        })
      }

      // 以前の ledger エントリを物理削除
      await tx.pointLedgerEntry.deleteMany({
        where: { relatedSessionId: sessionId },
      })

      // 4. 新しい稼働時間とレートに基づいてポイントを自動再計算して適用
      if (totalPlayMinutes > 0) {
        await applySessionPoints(tx, session.playerId, sessionId, totalPlayMinutes, new Date())
      }
    })

    return { success: true, data: undefined }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "再計算に失敗しました" }
  }
}
