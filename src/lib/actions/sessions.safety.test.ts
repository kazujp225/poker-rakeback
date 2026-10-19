import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { Prisma } from "@/generated/prisma/client"

const mocks = vi.hoisted(() => ({
  auth: vi.fn(), admin: vi.fn(), staff: vi.fn(), transaction: vi.fn(),
  sessionFind: vi.fn(), requestFind: vi.fn(), tableFind: vi.fn(), history: vi.fn(),
}))
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }))
vi.mock("@/lib/auth/require-role", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/auth/require-role")>(),
  requireAuth: mocks.auth, requireAdmin: mocks.admin, requireShopStaff: mocks.staff,
}))
vi.mock("@/lib/db", () => ({ db: {
  $transaction: mocks.transaction,
  session: { findUnique: mocks.sessionFind, findFirst: mocks.sessionFind, findMany: mocks.history },
  sessionEvent: { findFirst: mocks.requestFind },
  pokerTable: { findFirst: mocks.tableFind },
} }))
import { AuthError } from "@/lib/auth/require-role"
import {
  approveSessionCorrectionRequest, changeSeat, endSession, forceEndSession,
  getPlayerSessionHistory, pauseSession, reportSeatConflict, resumeSession,
  staffForceBreak, staffForceEnd, staffForceResume, staffTransferSeat, startSession, updateSessionLog,
} from "./sessions"

const admin = { id: "admin-1", role: "admin" }
const staff = { id: "staff-1", role: "shop_staff", scopeId: "room-1" }
const player = { id: "player-1", role: "player" }
const transfer = { sessionId: "session-1", tableId: "table-1", seatNo: 1 }
const edit = {
  sessionId: "session-1", startedAt: "2026-09-01T10:00:00.000Z", endedAt: "2026-09-01T11:00:00.000Z",
  rateLabel: "1/2", rateAmountMinor: 100, currencyCode: "JPY", totalPlayMinutes: 60, totalBreakMinutes: 0,
}
const operations = [
  { name: "start", role: player, run: () => startSession({ roomId: "room-1", tableId: "table-1", seatNo: 1, startedAt: new Date().toISOString(), scheduledEndAt: new Date(Date.now() + 3600_000).toISOString() }), error: "セッション開始に失敗しました" },
  { name: "pause", role: player, run: () => pauseSession("session-1"), error: "休憩の開始に失敗しました" },
  { name: "resume", role: player, run: () => resumeSession("session-1"), error: "セッション再開に失敗しました" },
  { name: "end", role: player, run: () => endSession("session-1"), error: "セッション終了に失敗しました" },
  { name: "forceEnd", role: admin, run: () => forceEndSession("session-1"), error: "強制終了に失敗しました" },
  { name: "changeSeat", role: admin, run: () => changeSeat(transfer), error: "席変更に失敗しました" },
  { name: "approveCorrection", role: admin, run: () => approveSessionCorrectionRequest("request-1"), error: "稼働時間修正申請の承認に失敗しました" },
  { name: "reportConflict", role: player, run: () => reportSeatConflict(transfer), error: "押し忘れ報告に失敗しました" },
  { name: "updateLog", role: admin, run: () => updateSessionLog(edit), error: "再計算に失敗しました" },
  { name: "staffTransfer", role: staff, run: () => staffTransferSeat(transfer), error: "席移動に失敗しました" },
]
const wrappers = [
  { name: "staffBreak", run: () => staffForceBreak("session-1") },
  { name: "staffResume", run: () => staffForceResume("session-1") },
  { name: "staffEnd", run: () => staffForceEnd("session-1") },
  { name: "staffTransfer", run: () => staffTransferSeat(transfer) },
]

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => undefined)
  mocks.auth.mockResolvedValue(admin)
  mocks.admin.mockResolvedValue(admin)
  mocks.staff.mockResolvedValue(staff)
  mocks.sessionFind.mockResolvedValue({ id: "session-1", playerId: player.id, roomId: staff.scopeId, status: "active" })
  mocks.tableFind.mockResolvedValue({ rateOption: { status: "active", label: "1/2", amountMinor: 100, currencyCode: "JPY" } })
  mocks.history.mockResolvedValue([])
})
afterEach(() => { vi.restoreAllMocks() })

for (const failure of [
  new Error("private database host, SQL query and account details"),
  new Prisma.PrismaClientUnknownRequestError("private database host, SQL query and account details", { clientVersion: "7.10.0" }),
]) {
  test.each(operations)(`$name hides unexpected ${failure.name}`, async operation => {
    mocks.auth.mockResolvedValue(operation.role)
    for (const mock of [mocks.transaction, mocks.sessionFind, mocks.requestFind]) mock.mockRejectedValue(failure)
    expect(await operation.run()).toEqual({ success: false, error: operation.error })
  })
}

test.each(wrappers)("$name handles authentication failure in the delegated operation", async operation => {
  // 最初の店舗認証後、呼び出し先で再検証が失敗する場合もPromiseの失敗を捕捉する。
  mocks.auth.mockRejectedValue(new AuthError("ログインが必要です"))
  await expect(operation.run()).resolves.toEqual({ success: false, error: "ログインが必要です" })
  expect(mocks.transaction).not.toHaveBeenCalled()
})

test.each(wrappers.filter(operation => operation.name !== "staffTransfer"))("$name hides unexpected errors in its initial staff check", async operation => {
  mocks.staff.mockRejectedValue(new Error("private connection details"))
  expect(await operation.run()).toEqual({ success: false, error: "操作に失敗しました" })
})

test.each([
  { run: () => pauseSession("missing"), message: "セッションが見つかりません" },
  { run: () => resumeSession("missing"), message: "セッションが見つかりません" },
  { run: () => endSession("missing"), message: "セッションが見つかりません" },
  { run: () => forceEndSession("missing"), message: "セッションが見つかりません" },
])("missing-session business errors remain actionable", async ({ run, message }) => {
  mocks.transaction.mockImplementation(async operation => operation({ session: { findUnique: async () => null } }))
  expect(await run()).toEqual({ success: false, error: message })
})

test("another player's session cannot be changed and the reason remains visible", async () => {
  mocks.auth.mockResolvedValue(player)
  mocks.transaction.mockImplementation(async operation => operation({ session: { findUnique: async () => ({ playerId: "other", roomId: "room-1", status: "active" }) } }))
  expect(await pauseSession("other-session")).toEqual({ success: false, error: "他のプレイヤーのセッションは操作できません" })
})

test.each([
  [undefined, 10], [NaN, 10], [Infinity, 10], [-Infinity, 10], [1.9, 1],
  [0, 1], [-1, 1], [1000, 100], [100, 100], [20, 20],
])("history limit %s produces a bounded integer query", async (limit, expected) => {
  await getPlayerSessionHistory(player.id, limit)
  expect(mocks.history).toHaveBeenCalledWith(expect.objectContaining({ take: expected, where: expect.objectContaining({ playerId: player.id }) }))
})

test("invalid limit does not bypass player ownership checks", async () => {
  mocks.auth.mockResolvedValue(player)
  await expect(getPlayerSessionHistory("other", NaN)).rejects.toThrow("他のプレイヤー")
  expect(mocks.history).not.toHaveBeenCalled()
})
