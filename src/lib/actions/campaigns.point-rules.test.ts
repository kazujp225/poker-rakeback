import { beforeEach, describe, expect, test, vi } from "vitest"

const requireAdminMock = vi.hoisted(() => vi.fn())
const roomCountMock = vi.hoisted(() => vi.fn())
const rateFindManyMock = vi.hoisted(() => vi.fn())
const pointRuleCreateMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/auth/require-role", () => ({
  requireAdmin: requireAdminMock,
  requireAuth: vi.fn(),
}))
vi.mock("@/lib/db", () => ({
  db: {
    pokerRoom: { count: roomCountMock },
    rateOption: { findMany: rateFindManyMock },
    pointRule: { create: pointRuleCreateMock },
  },
}))

import { createPointRule } from "@/lib/actions/campaigns"

beforeEach(() => {
  vi.clearAllMocks()
  requireAdminMock.mockResolvedValue({ id: "admin-1", role: "admin" })
})

describe("point rule params", () => {
  test("小数ポイントをDBへ保存しない", async () => {
    const result = await createPointRule({
      campaignId: "campaign-1",
      type: "continuous",
      targetRoomIds: [],
      targetRateLabels: [],
      params: {
        tiers: [{ minHours: 0, intervalMinutes: 60, points: 1.5 }],
      },
      status: "active",
    })

    expect(result).toEqual({
      success: false,
      error: "ポイントルール設定を確認してください",
    })
    expect(pointRuleCreateMock).not.toHaveBeenCalled()
  })
})
