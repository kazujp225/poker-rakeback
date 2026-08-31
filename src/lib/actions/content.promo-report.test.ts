import { beforeEach, describe, expect, test, vi } from "vitest"

const requireAdminMock = vi.hoisted(() => vi.fn())
const contentFindUniqueMock = vi.hoisted(() => vi.fn())
const sessionFindManyMock = vi.hoisted(() => vi.fn())
const ledgerGroupByMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/db", () => ({
  db: {
    contentItem: { findUnique: contentFindUniqueMock },
    session: { findMany: sessionFindManyMock },
    pointLedgerEntry: { groupBy: ledgerGroupByMock },
  },
}))
vi.mock("@/lib/auth/require-role", () => ({
  requireAdmin: requireAdminMock,
  requireAuth: vi.fn(),
  requireRole: vi.fn(),
  requireShopStaff: vi.fn(),
  requireShopContext: vi.fn(),
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))

import { getPromoReportData } from "@/lib/actions/content"

function promo(applications: Array<Record<string, unknown>>) {
  return {
    id: "promo-1",
    targetAllRooms: true,
    targetRoomIds: [],
    pointCampaign: { rules: [] },
    promoApplications: applications,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  requireAdminMock.mockResolvedValue({ id: "admin-1", role: "admin" })
  sessionFindManyMock.mockResolvedValue([])
  ledgerGroupByMock.mockResolvedValue([])
})

describe("getPromoReportData bounded fetch", () => {
  test("承認済み申込が0件ならセッションを一切読まない", async () => {
    contentFindUniqueMock.mockResolvedValue(promo([]))

    await expect(getPromoReportData("promo-1")).resolves.toEqual({
      records: [],
      playerSummaries: [],
    })
    expect(sessionFindManyMock).not.toHaveBeenCalled()
  })

  test("訪問期間レンジと件数上限を必ず付けて取得する", async () => {
    contentFindUniqueMock.mockResolvedValue(
      promo([
        { playerId: "player-1", visitStartDate: "2026-09-01", visitEndDate: "2026-09-03" },
        { playerId: "player-2", visitStartDate: "2026-08-20", visitEndDate: "2026-09-10" },
      ]),
    )

    await getPromoReportData("promo-1")

    expect(sessionFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        take: 5000,
        where: expect.objectContaining({
          startedAt: {
            gte: new Date("2026-08-20T00:00:00.000Z"),
            lte: new Date("2026-09-10T23:59:59.999Z"),
          },
          playerId: { in: ["player-1", "player-2"] },
        }),
      }),
    )
  })

  test("訪問日が不正な申込しか無ければセッションを読まない", async () => {
    contentFindUniqueMock.mockResolvedValue(
      promo([{ playerId: "player-1", visitStartDate: "不正", visitEndDate: "不正" }]),
    )

    await expect(getPromoReportData("promo-1")).resolves.toEqual({
      records: [],
      playerSummaries: [],
    })
    expect(sessionFindManyMock).not.toHaveBeenCalled()
  })
})
