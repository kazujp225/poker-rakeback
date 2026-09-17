import { beforeEach, describe, expect, test, vi } from "vitest"
import { Prisma } from "@/generated/prisma/client"

const mocks = vi.hoisted(() => ({
  requireShopStaff: vi.fn(),
  staffFindFirst: vi.fn(),
  productDeleteMany: vi.fn(),
  productFindFirst: vi.fn(),
  revalidatePath: vi.fn(),
}))

vi.mock("@/lib/db", () => ({
  db: {
    shopStaff: { findFirst: mocks.staffFindFirst },
    storeProduct: { deleteMany: mocks.productDeleteMany, findFirst: mocks.productFindFirst },
  },
}))
vi.mock("@/lib/auth/require-role", () => ({
  requireRole: vi.fn(),
  requireShopStaff: mocks.requireShopStaff,
}))
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }))

import { deleteStoreProduct } from "@/lib/actions/store-products"

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
  mocks.requireShopStaff.mockResolvedValue({ id: "staff-1", role: "shop_staff", scopeId: "room-1" })
  mocks.staffFindFirst.mockResolvedValue({ id: "staff-1", roomId: "room-1" })
  mocks.productDeleteMany.mockResolvedValue({ count: 1 })
  mocks.productFindFirst.mockResolvedValue(null)
})

describe("deleteStoreProduct", () => {
  test("自店舗の未使用商品だけを条件に物理削除する", async () => {
    await expect(deleteStoreProduct("product-1")).resolves.toEqual({ success: true, data: undefined })
    expect(mocks.productDeleteMany).toHaveBeenCalledWith({
      where: { id: "product-1", roomId: "room-1", purchases: { none: {} } },
    })
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/shop/products")
  })

  test("決済履歴がある商品は削除せず公開停止を案内する", async () => {
    mocks.productDeleteMany.mockResolvedValue({ count: 0 })
    mocks.productFindFirst.mockResolvedValue({ id: "product-1" })
    await expect(deleteStoreProduct("product-1")).resolves.toEqual({
      success: false,
      error: "決済履歴がある商品は削除できません。公開停止してください",
    })
    expect(mocks.productFindFirst).toHaveBeenCalledWith({
      where: { id: "product-1", roomId: "room-1" },
      select: { id: true },
    })
    expect(mocks.revalidatePath).not.toHaveBeenCalled()
  })

  test("他店舗や存在しない商品は削除できない", async () => {
    mocks.productDeleteMany.mockResolvedValue({ count: 0 })
    await expect(deleteStoreProduct("other-room-product")).resolves.toEqual({
      success: false,
      error: "商品が見つからないか、削除権限がありません",
    })
  })

  test("確認後に決済されて外部キー制約で失敗した場合も公開停止を案内する", async () => {
    mocks.productDeleteMany.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("Foreign key constraint failed", { code: "P2003", clientVersion: "7.10.0" }),
    )
    await expect(deleteStoreProduct("product-1")).resolves.toEqual({
      success: false,
      error: "決済履歴がある商品は削除できません。公開停止してください",
    })
  })

  test("その他のDBエラーは汎用メッセージを返す", async () => {
    mocks.productDeleteMany.mockRejectedValue(new Error("db down"))
    await expect(deleteStoreProduct("product-1")).resolves.toEqual({
      success: false,
      error: "商品の削除に失敗しました",
    })
  })

  test("不正な商品IDはDBに問い合わせない", async () => {
    const result = await deleteStoreProduct("   ")
    expect(result.success).toBe(false)
    expect(mocks.productDeleteMany).not.toHaveBeenCalled()
  })

  test("無効な店舗アカウントは削除できない", async () => {
    mocks.staffFindFirst.mockResolvedValue(null)
    await expect(deleteStoreProduct("product-1")).rejects.toThrow("店舗アカウントが無効")
    expect(mocks.productDeleteMany).not.toHaveBeenCalled()
  })
})
