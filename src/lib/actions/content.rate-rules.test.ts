import { beforeEach, expect, test, vi } from "vitest"

const requireAdminMock = vi.hoisted(() => vi.fn())
const txMock = vi.hoisted(() => ({
  contentItem: { update: vi.fn() },
  campaign: { findUnique: vi.fn(), update: vi.fn(), create: vi.fn() },
  pointRule: { update: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
}))
const dbMock = vi.hoisted(() => ({
  $transaction: vi.fn(),
  contentSection: { findFirst: vi.fn(), count: vi.fn() },
}))

vi.mock("@/lib/db", () => ({ db: dbMock }))
vi.mock("@/lib/auth/require-role", () => ({
  requireAdmin: requireAdminMock,
  requireAuth: vi.fn(),
  requireRole: vi.fn(),
  requireShopStaff: vi.fn(),
  requireShopContext: vi.fn(),
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))

import { updateContent } from "@/lib/actions/content"

type ContentInput = Parameters<typeof updateContent>[1]

const base: Omit<ContentInput, "pointGrant"> = {
  kind: "promo",
  title: "winwin 時限式",
  placement: "top",
  sortOrder: 1,
  status: "active",
  targetAllRooms: true,
  requiresPassport: true,
  requiresFlightTicket: true,
  targetRoomIds: [],
} as Omit<ContentInput, "pointGrant">

beforeEach(() => {
  vi.resetAllMocks()
  requireAdminMock.mockResolvedValue({ id: "admin-1", role: "admin" })
  dbMock.contentSection.findFirst.mockResolvedValue({ key: "top" })
  dbMock.$transaction.mockImplementation(async (operation: (tx: typeof txMock) => Promise<unknown>) => operation(txMock))
  txMock.campaign.update.mockResolvedValue({ id: "campaign-1" })
})

test("パスポートと航空券の必須設定を別々に保存する", async () => {
  await updateContent("promo-1", { ...base, requiresPassport: false, requiresFlightTicket: true, pointGrant: null } as ContentInput)
  expect(txMock.contentItem.update).toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({ requiresPassport: false, requiresFlightTicket: true }),
  }))
})

test("レート別の時限式ポイントを、既存条件のIDを残したままレートごとに保存する", async () => {
  txMock.campaign.findUnique.mockResolvedValue({
    id: "campaign-1",
    rules: [
      { id: "rule-33000", type: "per_buyin", status: "active", targetRateLabels: ["33000"], params: { pointsPerBuyin: 150 } },
      { id: "rule-old", type: "per_buyin", status: "active", targetRateLabels: ["1000"], params: { pointsPerBuyin: 5 } },
    ],
  })

  const result = await updateContent("promo-1", {
    ...base,
    pointGrant: {
      type: "per_buyin",
      rates: [
        { rateLabel: " 33000 ", pointsPerBuyin: 200 },
        { rateLabel: "6600", pointsPerBuyin: 50 },
        { rateLabel: "", pointsPerBuyin: 10 },
      ],
    },
  } as ContentInput)

  expect(result).toEqual({ success: true, data: undefined })
  expect(txMock.pointRule.update).toHaveBeenCalledWith({
    where: { id: "rule-33000" },
    data: expect.objectContaining({ type: "per_buyin", targetRateLabels: ["33000"], params: { pointsPerBuyin: 200 }, status: "active" }),
  })
  expect(txMock.pointRule.create).toHaveBeenCalledWith({
    data: expect.objectContaining({ campaignId: "campaign-1", targetRateLabels: ["6600"], params: { pointsPerBuyin: 50 } }),
  })
  expect(txMock.pointRule.create).toHaveBeenCalledWith({
    data: expect.objectContaining({ campaignId: "campaign-1", targetRateLabels: [], params: { pointsPerBuyin: 10 } }),
  })
  expect(txMock.pointRule.updateMany).toHaveBeenCalledWith({ where: { id: { in: ["rule-old"] } }, data: { status: "inactive" } })
})

test("既存の稼働時間プロモを編集しても共通条件のIDは変わらず、レート別の条件が追加される", async () => {
  txMock.campaign.findUnique.mockResolvedValue({
    id: "campaign-1",
    rules: [{ id: "rule-common", type: "continuous", status: "active", targetRateLabels: [], params: { minutesPerPoint: 60, pointsPerUnit: 10 } }],
  })

  const result = await updateContent("promo-1", {
    ...base,
    pointGrant: {
      type: "continuous",
      pointsPerHour: 10,
      tiers: [{ minHours: 0, intervalMinutes: 60, points: 10 }],
      rateTiers: [{ rateLabel: "20-40-80", tiers: [{ minHours: 0, intervalMinutes: 60, points: 200 }] }],
    },
  } as ContentInput)

  expect(result).toEqual({ success: true, data: undefined })
  expect(txMock.pointRule.update).toHaveBeenCalledWith({
    where: { id: "rule-common" },
    data: expect.objectContaining({ type: "continuous", targetRateLabels: [], status: "active" }),
  })
  expect(txMock.pointRule.create).toHaveBeenCalledWith({
    data: expect.objectContaining({
      type: "continuous",
      targetRateLabels: ["20-40-80"],
      params: expect.objectContaining({ minutesPerPoint: 60, pointsPerUnit: 200 }),
    }),
  })
  expect(txMock.pointRule.updateMany).not.toHaveBeenCalled()
})

test("全レート共通の条件を外すと、共通条件は無効になりレート別の条件だけが残る", async () => {
  txMock.campaign.findUnique.mockResolvedValue({
    id: "campaign-1",
    rules: [{ id: "rule-common", type: "continuous", status: "active", targetRateLabels: [], params: { minutesPerPoint: 60, pointsPerUnit: 10 } }],
  })

  const result = await updateContent("promo-1", {
    ...base,
    pointGrant: {
      type: "continuous",
      pointsPerHour: 0,
      rateTiers: [{ rateLabel: "2-5", tiers: [{ minHours: 0, intervalMinutes: 60, points: 200 }] }],
    },
  } as ContentInput)

  expect(result).toEqual({ success: true, data: undefined })
  expect(txMock.pointRule.create).toHaveBeenCalledTimes(1)
  expect(txMock.pointRule.create).toHaveBeenCalledWith({
    data: expect.objectContaining({ type: "continuous", targetRateLabels: ["2-5"] }),
  })
  expect(txMock.pointRule.updateMany).toHaveBeenCalledWith({ where: { id: { in: ["rule-common"] } }, data: { status: "inactive" } })
})

test("同じレートを2回入力すると保存しない", async () => {
  const result = await updateContent("promo-1", {
    ...base,
    pointGrant: { type: "per_buyin", rates: [{ rateLabel: "2-5", pointsPerBuyin: 25 }, { rateLabel: "2-5 ", pointsPerBuyin: 30 }] },
  } as ContentInput)
  expect(result.success).toBe(false)
  expect(dbMock.$transaction).not.toHaveBeenCalled()
})
