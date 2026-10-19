import { beforeEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  tx: {
    session: { findUnique: vi.fn(), updateMany: vi.fn() },
    sessionEvent: { create: vi.fn() }, player: { update: vi.fn() }, $queryRaw: vi.fn(),
  },
  transaction: vi.fn(), schedules: vi.fn(), settle: vi.fn(), lock: vi.fn(),
}))
vi.mock("@/lib/db", () => ({ db: { $transaction: mocks.transaction, sessionEvent: { findMany: mocks.schedules } } }))
vi.mock("@/lib/points/balance", () => ({ lockPlayerBalance: mocks.lock }))
vi.mock("./settlement", () => ({ applySessionPoints: mocks.settle }))

import { finishDueSession, processDueSessions } from "./auto-end"

const start = new Date("2026-10-19T10:00:00Z")
const end = new Date("2026-10-19T12:00:00Z")
const late = new Date("2026-10-19T15:00:00Z")
let session: { id: string; playerId: string; status: string; startedAt: Date; events: { eventType: string; occurredAt: Date }[] }

beforeEach(() => {
  vi.resetAllMocks()
  session = { id: "session", playerId: "player", status: "active", startedAt: start, events: [
    { eventType: "start", occurredAt: start }, { eventType: "scheduled_end", occurredAt: end },
  ] }
  mocks.transaction.mockImplementation(async fn => fn(mocks.tx))
  mocks.tx.session.findUnique.mockImplementation(async () => session)
  mocks.tx.session.updateMany.mockImplementation(async () => { session.status = "completed"; return { count: 1 } })
})

describe("automatic session settlement", () => {
  test("server restart after deadline closes at original deadline and pays only once", async () => {
    expect(await finishDueSession("session", late)).toBe(true)
    expect(mocks.tx.session.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ endedAt: end, totalPlayMinutes: 120, endedByActorType: "system" }) }))
    expect(mocks.settle).toHaveBeenCalledWith(mocks.tx, "player", "session", 120, end)
    expect(await finishDueSession("session", late)).toBe(false)
    expect(mocks.settle).toHaveBeenCalledTimes(1)
    expect(mocks.lock.mock.invocationCallOrder[0]).toBeLessThan(mocks.tx.$queryRaw.mock.invocationCallOrder[0])
  })
  test("ends even while on break and ignores events later than the deadline", async () => {
    session.status = "on_break"
    session.events.push({ eventType: "break", occurredAt: new Date("2026-10-19T11:00:00Z") }, { eventType: "resume", occurredAt: late })
    expect(await finishDueSession("session", late)).toBe(true)
    expect(mocks.tx.session.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ totalPlayMinutes: 60, totalBreakMinutes: 60 }) }))
  })
  test("does not close sessions before deadline or legacy sessions without a schedule", async () => {
    expect(await finishDueSession("session", start)).toBe(false)
    session.events = [{ eventType: "start", occurredAt: start }]
    expect(await finishDueSession("session", late)).toBe(false)
    expect(mocks.tx.session.updateMany).not.toHaveBeenCalled()
  })
  test("a manual end winning the lock prevents automatic duplicate settlement", async () => {
    mocks.tx.session.findUnique.mockResolvedValueOnce(session).mockResolvedValueOnce({ ...session, status: "completed" })
    expect(await finishDueSession("session", late)).toBe(false)
    expect(mocks.settle).not.toHaveBeenCalled()
  })
  test("does not award points after a failed conditional update", async () => {
    mocks.tx.session.updateMany.mockResolvedValue({ count: 0 })
    expect(await finishDueSession("session", late)).toBe(false)
    expect(mocks.settle).not.toHaveBeenCalled()
  })
  test("queries only due active schedules and propagates settlement failure to the transaction", async () => {
    mocks.schedules.mockResolvedValue([{ sessionId: "session" }])
    mocks.settle.mockRejectedValue(new Error("settlement failed"))
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    await expect(processDueSessions(late)).resolves.toBeUndefined()
    expect(mocks.schedules).toHaveBeenCalledWith(expect.objectContaining({ where: {
      eventType: "scheduled_end", occurredAt: { lte: late }, session: { status: { in: ["active", "on_break"] } },
    } }))
    expect(error).toHaveBeenCalled()
    error.mockRestore()
  })
  test("100 failed entries do not starve later due sessions", async () => {
    mocks.schedules.mockResolvedValueOnce(Array.from({ length: 100 }, (_, i) => ({ id: `event-${String(i).padStart(3, "0")}`, sessionId: `failed-${i}` })))
      .mockResolvedValueOnce([{ id: "event-100", sessionId: "healthy" }])
    mocks.transaction.mockRejectedValue(new Error("persistent settlement failure"))
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    await processDueSessions(late)
    expect(mocks.schedules).toHaveBeenNthCalledWith(2, expect.objectContaining({ where: expect.objectContaining({ id: { gt: "event-099" } }) }))
    expect(mocks.transaction).toHaveBeenCalledTimes(101)
    error.mockRestore()
  })
})
