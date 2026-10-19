import { db } from "@/lib/db"
import { lockPlayerBalance } from "@/lib/points/balance"
import { withSerializableRetry } from "@/lib/db/serializable-retry"
import { applySessionPoints } from "./settlement"
import { calculateSessionMinutes } from "./session-minutes"
import { SCHEDULED_END_EVENT, scheduledEnd } from "./scheduled-end"

// Internal server job, never an unauthenticated Server Action.
export async function finishDueSession(sessionId: string, now = new Date()): Promise<boolean> {
  return withSerializableRetry(() => db.$transaction(async tx => {
    const snapshot = await tx.session.findUnique({ where: { id: sessionId }, select: { playerId: true } })
    if (!snapshot) return false
    // Same lock order as manual settlement; concurrent workers/manual end cannot pay twice.
    await lockPlayerBalance(tx, snapshot.playerId)
    await tx.$queryRaw`SELECT "id" FROM "sessions" WHERE "id" = ${sessionId} FOR UPDATE`
    const session = await tx.session.findUnique({
      where: { id: sessionId },
      include: { events: { orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }, { id: "asc" }] } },
    })
    if (!session || !["active", "on_break"].includes(session.status)) return false
    const end = scheduledEnd(session.events)
    if (!end || end > now || end <= session.startedAt) return false
    const totals = calculateSessionMinutes(session.events.filter(event => event.occurredAt <= end), end)
    const updated = await tx.session.updateMany({
      where: { id: sessionId, status: { in: ["active", "on_break"] } },
      data: { status: "completed", endedAt: end, ...totals, endedByActorType: "system", endedByActorId: null },
    })
    if (updated.count !== 1) return false
    await tx.sessionEvent.create({ data: {
      sessionId, eventType: "end", occurredAt: end,
      performedByActorType: "system", performedByActorId: "session-auto-end",
      note: "プレイヤーが指定した終了予定時刻に自動終了",
    } })
    await tx.player.update({ where: { id: session.playerId }, data: { lastActiveAt: end } })
    if (totals.totalPlayMinutes > 0) {
      await applySessionPoints(tx, session.playerId, sessionId, totals.totalPlayMinutes, end)
    }
    return true
  }))
}

export async function processDueSessions(now = new Date()) {
  let afterId: string | undefined
  while (true) {
    // Failed settlements remain pending. Keyset pagination ensures they never
    // prevent later sessions from being processed in the same sweep.
    const schedules = await db.sessionEvent.findMany({
      where: { eventType: SCHEDULED_END_EVENT, occurredAt: { lte: now }, session: { status: { in: ["active", "on_break"] } }, ...(afterId ? { id: { gt: afterId } } : {}) },
      select: { id: true, sessionId: true }, orderBy: { id: "asc" }, take: 100,
    })
    for (const { sessionId } of schedules) {
      try { await finishDueSession(sessionId, now) }
      catch (error) { console.error("[session-auto-end] settlement failed", { sessionId, message: error instanceof Error ? error.message : "Unknown error" }) }
    }
    if (schedules.length < 100) break
    afterId = schedules[schedules.length - 1].id
  }
}

const jobGlobal = globalThis as typeof globalThis & { sessionAutoEndTimer?: ReturnType<typeof setInterval> }

export function startSessionAutoEndWorker() {
  if (jobGlobal.sessionAutoEndTimer) return
  let running = false
  const tick = async () => {
    if (running) return
    running = true
    try { await processDueSessions() }
    catch (error) { console.error("[session-auto-end] poll failed", error instanceof Error ? error.message : "Unknown error") }
    finally { running = false }
  }
  jobGlobal.sessionAutoEndTimer = setInterval(() => { void tick() }, 15_000)
  jobGlobal.sessionAutoEndTimer.unref()
  void tick()
}
