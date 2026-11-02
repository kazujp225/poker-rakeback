import { beforeEach, afterEach, describe, expect, test, vi } from "vitest"

const requirePlayerMock = vi.hoisted(() => vi.fn())
const updateManyMock = vi.hoisted(() => vi.fn())
const findFirstMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/db", () => ({
  db: { promoApplication: { updateMany: updateManyMock, findFirst: findFirstMock } },
}))
vi.mock("@/lib/auth/require-role", () => ({
  requirePlayer: requirePlayerMock,
  requireAdmin: vi.fn(),
  requireRole: vi.fn(),
  AuthError: class extends Error {},
}))

import { updateMyPromoApplicationSchedule } from "@/lib/actions/promo-applications"

const now = new Date("2026-08-28T00:00:00.000Z")

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(now)
  requirePlayerMock.mockResolvedValue({ id: "player-1", role: "player" })
  updateManyMock.mockResolvedValue({ count: 1 })
  findFirstMock.mockResolvedValue({ country: { timezone: "Asia/Manila" } })
})

afterEach(() => {
  vi.useRealTimers()
})

describe("updateMyPromoApplicationSchedule", () => {
  test("pendingの申込だけを更新対象にする", async () => {
    await updateMyPromoApplicationSchedule({
      applicationId: "app-1",
      visitStartDate: "2026-09-01",
      visitEndDate: "2026-09-05",
    })

    expect(updateManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "app-1",
          playerId: "player-1",
          adminStatus: "pending",
        },
      }),
    )
  })

  test("過去日の開始は拒否する", async () => {
    const result = await updateMyPromoApplicationSchedule({
      applicationId: "app-1",
      visitStartDate: "2026-08-27",
      visitEndDate: "2026-09-05",
    })

    expect(result.success).toBe(false)
    expect(updateManyMock).not.toHaveBeenCalled()
  })

  test("90日を超える期間は拒否する", async () => {
    const result = await updateMyPromoApplicationSchedule({
      applicationId: "app-1",
      visitStartDate: "2026-09-01",
      visitEndDate: "2026-12-15",
    })

    expect(result).toEqual({ success: false, error: "訪問期間は最大90日です" })
    expect(updateManyMock).not.toHaveBeenCalled()
  })

  test("実在しない日付は拒否する", async () => {
    const result = await updateMyPromoApplicationSchedule({
      applicationId: "app-1",
      visitStartDate: "2026-02-30",
      visitEndDate: "2026-03-05",
    })

    expect(result.success).toBe(false)
    expect(updateManyMock).not.toHaveBeenCalled()
  })

  test("承認済みで0件更新ならエラーを返す", async () => {
    updateManyMock.mockResolvedValue({ count: 0 })

    const result = await updateMyPromoApplicationSchedule({
      applicationId: "app-1",
      visitStartDate: "2026-09-01",
      visitEndDate: "2026-09-05",
    })

    expect(result.success).toBe(false)
  })

  // 15:30 UTC は日本では翌日 00:30、マニラではまだ当日 23:30。
  // 訪問期間は訪問国の暦日なので、マニラ訪問なら当日開始をまだ受け付ける。
  test("今日は日本時間ではなく申込の訪問国の日付で判定する", async () => {
    vi.setSystemTime(new Date("2026-11-01T15:30:00.000Z"))
    const manila = await updateMyPromoApplicationSchedule({
      applicationId: "app-1",
      visitStartDate: "2026-11-01",
      visitEndDate: "2026-11-05",
    })
    expect(manila).toEqual({ success: true, data: undefined })
    expect(findFirstMock).toHaveBeenCalledWith({
      where: { id: "app-1", playerId: "player-1" },
      select: { country: { select: { timezone: true } } },
    })

    updateManyMock.mockClear()
    findFirstMock.mockResolvedValue({ country: { timezone: "Asia/Tokyo" } })
    const tokyo = await updateMyPromoApplicationSchedule({
      applicationId: "app-1",
      visitStartDate: "2026-11-01",
      visitEndDate: "2026-11-05",
    })
    expect(tokyo).toEqual({ success: false, error: "開始日は今日以降を指定してください" })
    expect(updateManyMock).not.toHaveBeenCalled()
  })
})
