import { beforeEach, describe, expect, test, vi } from "vitest"

const removeStorageObjectsMock = vi.hoisted(() => vi.fn())
vi.mock("@/lib/supabase-storage", () => ({ removeStorageObjects: removeStorageObjectsMock }))
vi.mock("@/lib/db", () => ({ db: {} }))
import { reviewKycCore } from "@/lib/kyc/review"

const findUniqueMock = vi.fn()
const updateManyMock = vi.fn()
const client = { kycVerification: { findUnique: findUniqueMock, updateMany: updateManyMock } }
const target = { status: "pending", passportImageKey: "player-1/passport.png", selfieImageKey: "player-1/selfie.png" }
const input = { kycId: "kyc-1", status: "approved" as const, reviewerId: "admin-1" }

beforeEach(() => {
  vi.resetAllMocks()
  findUniqueMock.mockResolvedValue(target)
  removeStorageObjectsMock.mockResolvedValue(true)
  updateManyMock.mockResolvedValue({ count: 1 })
})

describe("KYC審査と画像削除の障害回復", () => {
  test("審査結果を保存できなければ画像を削除しない", async () => {
    updateManyMock.mockRejectedValue(new Error("database unavailable"))
    await expect(reviewKycCore(client, input)).rejects.toThrow("database unavailable")
    expect(removeStorageObjectsMock).not.toHaveBeenCalled()
  })

  test("削除失敗時は確定した判断と画像参照を保持し、再試行可能なエラーを返す", async () => {
    removeStorageObjectsMock.mockResolvedValue(false)
    await expect(reviewKycCore(client, input)).rejects.toMatchObject({ name: "KycImageCleanupError" })
    expect(updateManyMock).toHaveBeenCalledTimes(1)
    expect(updateManyMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "approved" }) }))
    expect(updateManyMock.mock.calls[0][0].data).not.toHaveProperty("passportImageKey")
  })

  test("審査を確定してから画像を削除し、削除成功後だけ参照を消す", async () => {
    const events: string[] = []
    updateManyMock.mockImplementation(async ({ data }) => { events.push(data.status ? "review" : "clear"); return { count: 1 } })
    removeStorageObjectsMock.mockImplementation(async () => { events.push("remove"); return true })
    await reviewKycCore(client, input)
    expect(events).toEqual(["review", "remove", "clear"])
    expect(updateManyMock.mock.calls[1][0].data).toEqual({ passportImageKey: null, selfieImageKey: null })
  })

  test("確定済みの同じ判断なら削除だけを再試行し、審査者・日時・理由を書き換えない", async () => {
    findUniqueMock.mockResolvedValue({ ...target, status: "rejected" })
    await reviewKycCore(client, { ...input, status: "rejected", reviewerId: "admin-2", reason: "変更してはいけない理由" })
    expect(removeStorageObjectsMock).toHaveBeenCalledWith([target.passportImageKey, target.selfieImageKey])
    expect(updateManyMock).toHaveBeenCalledTimes(1)
    expect(updateManyMock.mock.calls[0][0].data).toEqual({ passportImageKey: null, selfieImageKey: null })
  })

  test("別の判断で審査済みなら、残った画像を勝手に削除しない", async () => {
    findUniqueMock.mockResolvedValue({ ...target, status: "rejected" })
    await expect(reviewKycCore(client, input)).rejects.toMatchObject({ name: "KycAlreadyReviewedError" })
    expect(removeStorageObjectsMock).not.toHaveBeenCalled()
  })

  test("二重審査で競合した処理は画像を削除しない", async () => {
    updateManyMock.mockResolvedValue({ count: 0 })
    await expect(reviewKycCore(client, input)).rejects.toMatchObject({ name: "KycAlreadyReviewedError" })
    expect(removeStorageObjectsMock).not.toHaveBeenCalled()
  })

  test("画像削除後の参照更新失敗も再試行可能にする", async () => {
    updateManyMock.mockResolvedValueOnce({ count: 1 }).mockRejectedValueOnce(new Error("database unavailable"))
    await expect(reviewKycCore(client, input)).rejects.toMatchObject({ name: "KycImageCleanupError" })
  })

  test("削除まで完了した審査の再送は409の対象にする", async () => {
    findUniqueMock.mockResolvedValue({ status: "approved", passportImageKey: null, selfieImageKey: null })
    await expect(reviewKycCore(client, input)).rejects.toMatchObject({ name: "KycAlreadyReviewedError" })
    expect(removeStorageObjectsMock).not.toHaveBeenCalled()
  })
})
