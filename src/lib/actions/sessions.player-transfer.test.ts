import { beforeEach, expect, test, vi } from "vitest"

const requireAuthMock = vi.hoisted(() => vi.fn())
const txMock = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  $executeRaw: vi.fn(),
  player: { findFirst: vi.fn() },
  session: { findUnique: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn() },
  pokerTable: { findFirst: vi.fn() },
  rateOption: { findFirst: vi.fn() },
  sessionEvent: { create: vi.fn() },
}))
const dbMock = vi.hoisted(() => ({ $transaction: vi.fn() }))

vi.mock("@/lib/db", () => ({ db: dbMock }))
vi.mock("@/lib/auth/require-role", () => ({
  requireAuth: requireAuthMock,
  requireAdmin: vi.fn(),
  requireRole: vi.fn(),
  requireShopStaff: vi.fn(),
  requireShopContext: vi.fn(),
}))
vi.mock("@/lib/sessions/seating-lock", () => ({ lockRoomSeating: vi.fn() }))

import { changeSeat } from "@/lib/actions/sessions"

const session = {
  id: "session-1", playerId: "player-1", roomId: "room-1", status: "active",
  currentTableId: "table-1", currentSeatNo: 3,
  currentRateLabel: "25/50", currentRateAmountMinor: 50, currentCurrencyCode: "PHP",
}
const rate = (label: string, amountMinor: number) => ({ id: `rate-${label}`, label, amountMinor, currencyCode: "PHP", status: "active" })

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => undefined)
  requireAuthMock.mockResolvedValue({ id: "player-1", role: "player" })
  txMock.player.findFirst.mockResolvedValue({ id: "player-1" })
  txMock.session.findUnique.mockResolvedValue(session)
  txMock.session.findFirst.mockResolvedValue(null)
  txMock.session.updateMany.mockResolvedValue({ count: 1 })
  txMock.rateOption.findFirst.mockResolvedValue({ id: "rate" })
  txMock.pokerTable.findFirst.mockResolvedValue({
    id: "table-2", seatCount: 9, rateOption: rate("25/50", 50), rateOptions: [rate("25/50", 50), rate("50/100", 100)],
  })
  dbMock.$transaction.mockImplementation(async (operation: (tx: typeof txMock) => Promise<unknown>) => operation(txMock))
})

test("プレイヤーは自分の稼働のテーブル・レート・席を変更でき、変更後のレートが履歴に残る", async () => {
  const result = await changeSeat({
    sessionId: "session-1", tableId: "table-2", seatNo: 5,
    rateLabel: "50/100", rateAmountMinor: 100, currencyCode: "PHP",
  })

  expect(result).toEqual({ success: true, data: undefined })
  expect(txMock.session.updateMany).toHaveBeenCalledWith({
    where: { id: "session-1", status: { in: ["active", "on_break"] }, events: { none: { eventType: "scheduled_end", occurredAt: { lte: expect.any(Date) } } } },
    data: { currentTableId: "table-2", currentSeatNo: 5, currentRateLabel: "50/100", currentRateAmountMinor: 100, currentCurrencyCode: "PHP" },
  })
  expect(txMock.sessionEvent.create).toHaveBeenCalledWith({
    data: expect.objectContaining({
      sessionId: "session-1", eventType: "transfer", tableId: "table-2", seatNo: 5,
      rateLabel: "50/100", rateAmountMinor: 100, performedByActorType: "player", performedByActorId: "player-1",
    }),
  })
})

test("プレイヤーは移動先テーブルに割り当てられていないレートを選べない", async () => {
  const result = await changeSeat({
    sessionId: "session-1", tableId: "table-2", seatNo: 5,
    rateLabel: "500/1000", rateAmountMinor: 1000, currencyCode: "PHP",
  })

  expect(result).toEqual({ success: false, error: "選択したレートはこのテーブルで使えません。レートを選び直してください" })
  expect(txMock.session.updateMany).not.toHaveBeenCalled()
  expect(txMock.sessionEvent.create).not.toHaveBeenCalled()
})

test("レートを指定しない席だけの移動でも、今のレートが移動先テーブルに無ければ止める", async () => {
  txMock.pokerTable.findFirst.mockResolvedValue({
    id: "table-3", seatCount: 9, rateOption: rate("50/100", 100), rateOptions: [rate("50/100", 100)],
  })

  const result = await changeSeat({ sessionId: "session-1", tableId: "table-3", seatNo: 1 })

  expect(result).toEqual({ success: false, error: "選択したレートはこのテーブルで使えません。レートを選び直してください" })
  expect(txMock.session.updateMany).not.toHaveBeenCalled()
})

test("他のプレイヤーの稼働は変更できない", async () => {
  txMock.session.findUnique.mockResolvedValue({ ...session, playerId: "player-2" })

  const result = await changeSeat({ sessionId: "session-1", tableId: "table-2", seatNo: 5 })

  expect(result).toEqual({ success: false, error: "他のプレイヤーのセッションは操作できません" })
  expect(txMock.session.updateMany).not.toHaveBeenCalled()
})

test("金額0で登録されたレートのテーブルへも変更できる（開始できたレートで変更だけ止めない）", async () => {
  txMock.pokerTable.findFirst.mockResolvedValue({
    id: "table-2", seatCount: 9, rateOption: rate("50/100", 0), rateOptions: [rate("50/100", 0)],
  })

  const result = await changeSeat({
    sessionId: "session-1", tableId: "table-2", seatNo: 3,
    rateLabel: "50/100", rateAmountMinor: 0, currencyCode: "PHP",
  })

  expect(result).toEqual({ success: true, data: undefined })
  expect(txMock.rateOption.findFirst).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ label: "50/100", amountMinor: 0, currencyCode: "PHP" }),
  }))
})

test("入力の形が不正なときは、どの項目かをログに残して止める", async () => {
  const result = await changeSeat({
    sessionId: "session-1", tableId: "table-2", seatNo: 0,
    rateLabel: "50/100", rateAmountMinor: 100, currencyCode: "PHP",
  })

  expect(result).toEqual({ success: false, error: "入力内容を確認してください" })
  expect(console.error).toHaveBeenCalledWith("[sessions.changeSeat] invalid input", expect.objectContaining({
    issues: [expect.stringContaining("seatNo")],
  }))
  expect(dbMock.$transaction).not.toHaveBeenCalled()
})
