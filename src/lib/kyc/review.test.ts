import { beforeEach, describe, expect, test, vi } from "vitest"

const removeStorageObjectsMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/supabase-storage", () => ({
  removeStorageObjects: removeStorageObjectsMock,
}))
vi.mock("@/lib/db", () => ({ db: {} }))

import { reviewKycCore } from "@/lib/kyc/review"

const findUniqueMock = vi.fn()
const updateManyMock = vi.fn()
const client = {
  kycVerification: {
    findUnique: findUniqueMock,
    updateMany: updateManyMock,
  },
}

beforeEach(() => {
  vi.clearAllMocks()
  findUniqueMock.mockResolvedValue({
    passportImageKey: "player-1/passport.png",
    selfieImageKey: "player-1/selfie.png",
  })
  removeStorageObjectsMock.mockResolvedValue(true)
  updateManyMock.mockResolvedValue({ count: 1 })
})

describe("reviewKycCore image retention", () => {
  test("Storage削除が失敗したらDB参照を消さない", async () => {
    removeStorageObjectsMock.mockResolvedValue(false)

    await expect(
      reviewKycCore(client, {
        kycId: "kyc-1",
        status: "approved",
        reviewerId: "admin-1",
      }),
    ).rejects.toThrow("本人確認画像の削除に失敗しました")
    expect(updateManyMock).not.toHaveBeenCalled()
  })

  test("Storage削除後にpending行だけを確定し画像keyをnullにする", async () => {
    await reviewKycCore(client, {
      kycId: "kyc-1",
      status: "rejected",
      reviewerId: "admin-1",
      reason: "不鮮明",
    })

    expect(removeStorageObjectsMock).toHaveBeenCalledWith([
      "player-1/passport.png",
      "player-1/selfie.png",
    ])
    expect(updateManyMock).toHaveBeenCalledWith({
      where: { id: "kyc-1", status: "pending" },
      data: {
        status: "rejected",
        reviewedAt: expect.any(Date),
        reviewedByAdminId: "admin-1",
        passportImageKey: null,
        selfieImageKey: null,
        rejectReason: "不鮮明",
      },
    })
  })
})
