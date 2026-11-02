import { expect, test, vi } from "vitest"

const requireAdminMock = vi.hoisted(() => vi.fn())
const dbMock = vi.hoisted(() => ({
  session: { findMany: vi.fn() },
  sessionEvent: { findMany: vi.fn() },
}))

vi.mock("@/lib/db", () => ({ db: dbMock }))
vi.mock("@/lib/auth/require-role", () => ({
  requireAdmin: requireAdminMock,
  requireAuth: vi.fn(),
  requireRole: vi.fn(),
  requireShopStaff: vi.fn(),
  requireShopContext: vi.fn(),
}))

import { getAdminActiveSessions, getPendingSessionCorrectionRequests } from "@/lib/actions/sessions"

const player = { id: "player-1", screenName: "Alice", realNameAlpha: "ALICE", email: "alice@example.test" }
const room = { id: "room-1", name: "Manila Room", country: { timezone: "Asia/Manila" } }

test("稼働中セッションの各行に店舗のタイムゾーンを持たせる", async () => {
  vi.resetAllMocks()
  requireAdminMock.mockResolvedValue({ id: "admin-1", role: "admin" })
  dbMock.session.findMany.mockResolvedValue([{
    id: "session-1",
    status: "active",
    // マニラ 11/01 23:16 開始。
    startedAt: new Date("2026-11-01T15:16:00.000Z"),
    player,
    room,
    currentTable: { id: "table-1", name: "T1" },
    currentSeatNo: 3,
    currentRateLabel: "10/20",
    currentRateAmountMinor: 10,
    currentCurrencyCode: "PHP",
  }])

  const rows = await getAdminActiveSessions()

  expect(dbMock.session.findMany.mock.calls[0][0].include.room).toEqual({
    select: { id: true, name: true, country: { select: { timezone: true } } },
  })
  expect(rows[0].roomTimezone).toBe("Asia/Manila")
  expect(rows[0].room).toEqual({ id: "room-1", name: "Manila Room" })
})

test("稼働時間修正申請の各行に店舗のタイムゾーンを持たせる", async () => {
  vi.resetAllMocks()
  requireAdminMock.mockResolvedValue({ id: "admin-1", role: "admin" })
  dbMock.sessionEvent.findMany.mockResolvedValue([{
    id: "request-1",
    note: "終了を押し忘れました",
    occurredAt: new Date("2026-11-01T17:00:00.000Z"),
    createdAt: new Date("2026-11-01T18:00:00.000Z"),
    session: {
      id: "session-1",
      status: "completed",
      startedAt: new Date("2026-11-01T15:16:00.000Z"),
      endedAt: new Date("2026-11-01T19:00:00.000Z"),
      totalPlayMinutes: 224,
      totalBreakMinutes: 0,
      player,
      room,
      currentTable: null,
      currentSeatNo: null,
      currentRateLabel: null,
      currentRateAmountMinor: null,
      currentCurrencyCode: null,
      events: [{ eventType: "start", occurredAt: new Date("2026-11-01T15:16:00.000Z") }],
    },
  }])

  const rows = await getPendingSessionCorrectionRequests()

  expect(dbMock.sessionEvent.findMany.mock.calls[0][0].include.session.include.room).toEqual({
    select: { id: true, name: true, country: { select: { timezone: true } } },
  })
  expect(rows[0].roomTimezone).toBe("Asia/Manila")
  expect(rows[0].room).toEqual({ id: "room-1", name: "Manila Room" })
})
