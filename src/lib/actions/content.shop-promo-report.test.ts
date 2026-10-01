import { beforeEach, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  requireShopStaff: vi.fn(),
  contentFindFirst: vi.fn(),
  contentFindUnique: vi.fn(),
  contentFindMany: vi.fn(),
  sessionFindMany: vi.fn(),
  ledgerGroupBy: vi.fn(),
  roomFindUnique: vi.fn(),
}))

vi.mock("@/lib/db", () => ({
  db: {
    contentItem: { findFirst: mocks.contentFindFirst, findUnique: mocks.contentFindUnique, findMany: mocks.contentFindMany },
    session: { findMany: mocks.sessionFindMany },
    pointLedgerEntry: { groupBy: mocks.ledgerGroupBy },
    pokerRoom: { findUnique: mocks.roomFindUnique, findMany: vi.fn(async () => []) },
    contentSection: { findMany: vi.fn(async () => []) },
    pokerTable: { findMany: vi.fn(async () => []) },
    rateOption: { findMany: vi.fn(async () => []) },
  },
}))
vi.mock("@/lib/auth/require-role", () => ({
  requireAdmin: vi.fn(),
  requireAuth: vi.fn(),
  requireRole: vi.fn(),
  requireShopStaff: mocks.requireShopStaff,
  requireShopContext: vi.fn(),
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))

import { getShopPromoReportData, getShopPromoReports } from "@/lib/actions/content"

const promoRow = {
  id: "promo-1",
  kind: "promo",
  title: "会員限定特典",
  createdAt: new Date("2026-09-01T00:00:00Z"),
  updatedAt: new Date("2026-09-01T00:00:00Z"),
  targetAllRooms: false,
  targetRoomIds: ["room-a", "room-b"],
  pointCampaign: { rules: [] },
  promoApplications: [{ playerId: "player-1", visitStartDate: "2026-09-01", visitEndDate: "2026-09-30" }],
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.requireShopStaff.mockResolvedValue({ id: "staff-1", role: "shop_staff", scopeId: "room-a" })
  mocks.roomFindUnique.mockResolvedValue({ name: "Room A" })
  mocks.sessionFindMany.mockResolvedValue([])
  mocks.ledgerGroupBy.mockResolvedValue([])
})

test("自店舗が対象のプロモだけを、自店舗が対象の条件で探す", async () => {
  mocks.contentFindFirst.mockResolvedValue(null)
  await expect(getShopPromoReportData("promo-other")).resolves.toBeNull()
  expect(mocks.contentFindFirst).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({
      id: "promo-other",
      OR: [{ targetAllRooms: true }, { targetRoomIds: { has: "room-a" } }],
    }),
  }))
  expect(mocks.sessionFindMany).not.toHaveBeenCalled()
})

test("レポートは自店舗の稼働だけを読み、他店舗の達成ボーナスを足さない", async () => {
  mocks.contentFindFirst.mockResolvedValue(promoRow)
  mocks.contentFindUnique.mockResolvedValue(promoRow)
  const result = await getShopPromoReportData("promo-1")
  expect(result?.promo).toMatchObject({ id: "promo-1", title: "会員限定特典", roomName: "Room A" })
  expect(mocks.sessionFindMany).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ roomId: "room-a" }),
  }))
  expect(mocks.ledgerGroupBy).not.toHaveBeenCalled()
})

test("一覧は自店舗が対象で承認済み申込がある特典だけ", async () => {
  mocks.contentFindMany.mockResolvedValue([
    { id: "promo-1", title: "特典", status: "active", _count: { promoApplications: 3 } },
  ])
  await expect(getShopPromoReports()).resolves.toEqual([
    { id: "promo-1", title: "特典", status: "active", approvedApplications: 3 },
  ])
  expect(mocks.contentFindMany).toHaveBeenCalledWith(expect.objectContaining({
    where: {
      kind: "promo",
      OR: [{ targetAllRooms: true }, { targetRoomIds: { has: "room-a" } }],
      promoApplications: { some: { adminStatus: "approved" } },
    },
  }))
})

test("店舗スタッフでなければ見られない", async () => {
  mocks.requireShopStaff.mockRejectedValue(new Error("この操作の権限がありません"))
  await expect(getShopPromoReportData("promo-1")).rejects.toThrow("この操作の権限がありません")
  await expect(getShopPromoReports()).rejects.toThrow("この操作の権限がありません")
})
