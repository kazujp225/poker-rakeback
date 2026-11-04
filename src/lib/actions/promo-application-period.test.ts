import { beforeEach, expect, test, vi } from "vitest"

const requireAdminMock = vi.hoisted(() => vi.fn())
const txMock = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  promoApplication: { findUnique: vi.fn(), updateMany: vi.fn() },
  promoApplicationPeriodChange: { create: vi.fn() },
  session: { findMany: vi.fn() },
}))
const dbMock = vi.hoisted(() => ({ $transaction: vi.fn() }))

vi.mock("@/lib/db", () => ({ db: dbMock }))
vi.mock("@/lib/auth/require-role", () => ({ requireAdmin: requireAdminMock }))

import { updatePromoApplicationVisitPeriod } from "./promo-application-period"

const application = { id: "app-1", playerId: "player-1", adminStatus: "approved", visitStartDate: "2026-11-02", visitEndDate: "2026-11-05" }
const input = {
  applicationId: "app-1",
  visitStartDate: "2026-11-01",
  visitEndDate: "2026-11-05",
  expectedStartDate: "2026-11-02",
  expectedEndDate: "2026-11-05",
  reason: "11/01 深夜から稼働していたため",
}
const manila = { name: "PrimePokerClub", country: { timezone: "Asia/Manila" } }

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => undefined)
  requireAdminMock.mockResolvedValue({ id: "admin-1", role: "admin" })
  txMock.promoApplication.findUnique.mockResolvedValue(application)
  txMock.promoApplication.updateMany.mockResolvedValue({ count: 1 })
  txMock.session.findMany.mockResolvedValue([])
  dbMock.$transaction.mockImplementation(async (operation: (tx: typeof txMock) => Promise<unknown>) => operation(txMock))
})

test("開始日を過去にずらせて、変更内容と理由を記録する", async () => {
  const result = await updatePromoApplicationVisitPeriod(input)

  expect(result.success).toBe(true)
  expect(txMock.promoApplication.updateMany).toHaveBeenCalledWith({
    where: { id: "app-1", visitStartDate: "2026-11-02", visitEndDate: "2026-11-05" },
    data: { visitStartDate: "2026-11-01", visitEndDate: "2026-11-05" },
  })
  expect(txMock.promoApplicationPeriodChange.create).toHaveBeenCalledWith({
    data: {
      promoApplicationId: "app-1",
      previousStartDate: "2026-11-02",
      previousEndDate: "2026-11-05",
      newStartDate: "2026-11-01",
      newEndDate: "2026-11-05",
      reason: "11/01 深夜から稼働していたため",
      changedByAdminId: "admin-1",
    },
  })
})

test("新たに対象になった稼働は、店舗の現地日付で訪問期間にかかるかで判定して返す", async () => {
  txMock.session.findMany.mockResolvedValue([
    // 2026-11-01 18:00〜20:00 Manila: 新しく 11/01 が入ったので対象
    { id: "s-evening", startedAt: new Date("2026-11-01T10:00:00Z"), endedAt: new Date("2026-11-01T12:00:00Z"), room: manila },
    // 2026-11-01 23:16〜11/02 02:28 Manila: 元の期間（11/02〜）にもかかるので、もともと対象（新規ではない）
    { id: "s-overnight", startedAt: new Date("2026-11-01T15:16:00Z"), endedAt: new Date("2026-11-01T18:28:00Z"), room: manila },
    // 2026-10-31 20:00〜22:00 Manila: 新しい期間より前なので対象外
    { id: "s-before", startedAt: new Date("2026-10-31T12:00:00Z"), endedAt: new Date("2026-10-31T14:00:00Z"), room: manila },
  ])

  const result = await updatePromoApplicationVisitPeriod(input)

  expect(result).toEqual({
    success: true,
    data: {
      visitStartDate: "2026-11-01",
      visitEndDate: "2026-11-05",
      newlyCoveredSessions: [{
        id: "s-evening",
        roomName: "PrimePokerClub",
        roomTimezone: "Asia/Manila",
        startedAt: "2026-11-01T10:00:00.000Z",
        endedAt: "2026-11-01T12:00:00.000Z",
      }],
    },
  })
  expect(txMock.session.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ playerId: "player-1", status: { in: ["completed", "force_closed"] } }),
  }))
})

test("読み込み後にほかの操作で期間が変わっていたら上書きしない", async () => {
  txMock.promoApplication.findUnique.mockResolvedValue({ ...application, visitEndDate: "2026-11-07" })

  const result = await updatePromoApplicationVisitPeriod(input)

  expect(result).toEqual({ success: false, error: "訪問期間がほかの操作で変更されています。画面を読み込み直してください" })
  expect(txMock.promoApplication.updateMany).not.toHaveBeenCalled()
  expect(txMock.promoApplicationPeriodChange.create).not.toHaveBeenCalled()
})

test("却下・期間終了の申込は変更できない", async () => {
  for (const adminStatus of ["rejected", "ended"]) {
    txMock.promoApplication.findUnique.mockResolvedValue({ ...application, adminStatus })
    const result = await updatePromoApplicationVisitPeriod(input)
    expect(result).toEqual({ success: false, error: "承認待ち・承認済みの申込だけ訪問期間を変更できます" })
  }
  expect(txMock.promoApplication.updateMany).not.toHaveBeenCalled()
})

test("理由なし・終了日が開始日より前・90日超は保存しない", async () => {
  expect(await updatePromoApplicationVisitPeriod({ ...input, reason: "  " })).toEqual({ success: false, error: "変更理由を入力してください" })
  expect(await updatePromoApplicationVisitPeriod({ ...input, visitEndDate: "2026-10-31" })).toEqual({ success: false, error: "終了日は開始日以降にしてください" })
  expect(await updatePromoApplicationVisitPeriod({ ...input, visitEndDate: "2027-03-01" })).toEqual({ success: false, error: "訪問期間は最大90日です" })
  expect(await updatePromoApplicationVisitPeriod({ ...input, visitStartDate: "2026-02-30" })).toEqual({ success: false, error: "開始日を確認してください" })
  expect(dbMock.$transaction).not.toHaveBeenCalled()
})

test("管理者でなければ変更できない", async () => {
  requireAdminMock.mockRejectedValue(Object.assign(new Error("この操作の権限がありません"), { name: "AuthError" }))

  const result = await updatePromoApplicationVisitPeriod(input)

  expect(result.success).toBe(false)
  expect(dbMock.$transaction).not.toHaveBeenCalled()
})
