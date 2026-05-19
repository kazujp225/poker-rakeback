"use server"

import { z } from "zod"
import { db } from "@/lib/db"
import { requireAuth } from "@/lib/auth/require-role"
import { zSeatNo } from "@/lib/validations/common"
import type { ActionResult } from "./types"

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
    })

    return { success: true, data: undefined }
  } catch (e) {
    const message = e instanceof Error ? e.message : "セッション終了に失敗しました"
    return { success: false, error: message }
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
