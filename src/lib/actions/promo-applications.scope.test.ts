import { beforeEach, describe, expect, test, vi } from "vitest"

const requireAdminMock = vi.hoisted(() => vi.fn())
const requirePlayerMock = vi.hoisted(() => vi.fn())
const approveCoreMock = vi.hoisted(() => vi.fn())
const updateManyMock = vi.hoisted(() => vi.fn())
const transactionMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/auth/require-role", () => {
  class AuthError extends Error {
    constructor(message: string, public readonly statusCode = 401) {
      super(message)
      this.name = "AuthError"
    }
  }
  return {
    AuthError,
    requireAdmin: requireAdminMock,
    requirePlayer: requirePlayerMock,
  }
})
vi.mock("@/lib/db", () => ({
  db: {
    promoApplication: { updateMany: updateManyMock },
    $transaction: transactionMock,
  },
}))
vi.mock("@/lib/promo/approve-application", () => {
  class PromoApplicationNotFoundError extends Error {
    constructor() {
      super("申込が見つかりません")
      this.name = "PromoApplicationNotFoundError"
    }
  }
  class PromoApplicationAlreadyProcessedError extends Error {
    constructor() {
      super("この申込はすでに処理されています")
      this.name = "PromoApplicationAlreadyProcessedError"
    }
  }
  return {
    approvePromoApplicationCore: approveCoreMock,
    PromoApplicationNotFoundError,
    PromoApplicationAlreadyProcessedError,
  }
})

import { AuthError } from "@/lib/auth/require-role"
import {
  approvePromoApplication,
  rejectPromoApplication,
} from "@/lib/actions/promo-applications"

const admin = {
  id: "admin-1",
  email: "admin@example.test",
  name: "Admin",
  role: "admin" as const,
}

beforeEach(() => {
  vi.clearAllMocks()
  requireAdminMock.mockResolvedValue(admin)
  updateManyMock.mockResolvedValue({ count: 1 })
  transactionMock.mockImplementation(async (operation: (tx: unknown) => Promise<unknown>) =>
    operation({}),
  )
  approveCoreMock.mockResolvedValue(undefined)
})

describe("promotion action admin boundary", () => {
  test.each([
    ["approve", () => approvePromoApplication("application-1")],
    ["reject", () => rejectPromoApplication("application-1", "reason")],
  ])("%sはlive admin helperを要求する", async (_name, call) => {
    await call()
    expect(requireAdminMock).toHaveBeenCalledOnce()
  })

  test.each([
    ["approve", () => approvePromoApplication("application-1")],
    ["reject", () => rejectPromoApplication("application-1", "reason")],
  ])("店舗スタッフ等が%sを直接呼んでもdownstream writeへ進まない", async (_name, call) => {
    requireAdminMock.mockRejectedValue(new AuthError("管理者権限が必要です", 403))

    await expect(call()).resolves.toEqual({
      success: false,
      error: "管理者権限が必要です",
    })
    expect(updateManyMock).not.toHaveBeenCalled()
    expect(approveCoreMock).not.toHaveBeenCalled()
  })

  test("admin approvalだけがreviewer idをcoreへ渡す", async () => {
    await expect(approvePromoApplication("application-1")).resolves.toEqual({
      success: true,
      data: undefined,
    })
    expect(approveCoreMock).toHaveBeenCalledWith(
      { applicationId: "application-1", reviewedByAdminId: "admin-1" },
      expect.any(Function),
    )
  })
})

describe("rejectPromoApplication pending-only write", () => {
  test("pending条件付きupdateManyで管理者が1件だけ却下する", async () => {
    await expect(rejectPromoApplication("application-1", "reason")).resolves.toEqual({
      success: true,
      data: undefined,
    })

    expect(updateManyMock).toHaveBeenCalledWith({
      where: { id: "application-1", adminStatus: "pending" },
      data: {
        adminStatus: "rejected",
        adminReviewedAt: expect.any(Date),
        adminReviewedByAdminId: "admin-1",
        adminRejectReason: "reason",
      },
    })
  })

  test("競合loserはalready-processedとなり状態を上書きしない", async () => {
    updateManyMock.mockResolvedValue({ count: 0 })

    await expect(rejectPromoApplication("application-1", "reason")).resolves.toEqual({
      success: false,
      error: "この申込はすでに処理されています",
    })
  })

  test("同時却下は1件だけ成功しloserはstable conflictになる", async () => {
    updateManyMock
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 })

    const results = await Promise.all([
      rejectPromoApplication("application-1", "reason"),
      rejectPromoApplication("application-1", "reason"),
    ])

    expect(results.filter((result) => result.success)).toHaveLength(1)
    expect(results.filter((result) => !result.success)).toEqual([{
      success: false,
      error: "この申込はすでに処理されています",
    }])
  })

  test("未知のdatabase error detailをaction resultへ露出しない", async () => {
    updateManyMock.mockRejectedValue(new Error("private database detail"))

    await expect(rejectPromoApplication("application-1", "reason")).resolves.toEqual({
      success: false,
      error: "却下に失敗しました",
    })
  })
})
