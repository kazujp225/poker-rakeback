import { beforeEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  roomFindMany: vi.fn(),
  productCreateMany: vi.fn(),
  productUpdateMany: vi.fn(),
  productDeleteMany: vi.fn(),
  productFindFirst: vi.fn(),
  revalidatePath: vi.fn(),
}))

vi.mock("@/lib/db", () => {
  const tx = {
    pokerRoom: { findMany: mocks.roomFindMany },
    storeProduct: { createMany: mocks.productCreateMany },
  }
  return {
    db: {
      $transaction: (fn: (client: typeof tx) => unknown) => fn(tx),
      storeProduct: {
        updateMany: mocks.productUpdateMany,
        deleteMany: mocks.productDeleteMany,
        findFirst: mocks.productFindFirst,
      },
    },
  }
})
vi.mock("@/lib/auth/require-role", () => ({
  requireAdmin: mocks.requireAdmin,
  requireRole: vi.fn(),
  requireShopStaff: vi.fn(),
}))
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }))

import {
  adminCreateStoreProducts,
  adminDeleteStoreProduct,
  adminUpdateStoreProductStatus,
} from "@/lib/actions/store-products"

const input = {
  name: "朝食ビュッフェ",
  description: "",
  pricePoints: 3000,
  stockQuantity: null,
  category: "meal" as const,
  status: "active" as const,
  sortOrder: 10,
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
  mocks.requireAdmin.mockResolvedValue({ id: "admin-1", role: "admin" })
  mocks.productCreateMany.mockImplementation(({ data }: { data: unknown[] }) => Promise.resolve({ count: data.length }))
  mocks.productUpdateMany.mockResolvedValue({ count: 1 })
  mocks.productDeleteMany.mockResolvedValue({ count: 1 })
})

describe("adminCreateStoreProducts", () => {
  test("全店舗を選ぶと、有効な店舗それぞれに同じ商品を作る", async () => {
    mocks.roomFindMany.mockResolvedValue([{ id: "room-1" }, { id: "room-2" }])
    await expect(adminCreateStoreProducts({ target: "all" }, input)).resolves.toEqual({ success: true, data: { count: 2 } })
    expect(mocks.roomFindMany).toHaveBeenCalledWith({ where: { status: "active" }, select: { id: true } })
    const { data } = mocks.productCreateMany.mock.calls[0][0]
    expect(data.map((row: { roomId: string }) => row.roomId)).toEqual(["room-1", "room-2"])
    expect(data[0]).toMatchObject({ name: "朝食ビュッフェ", pricePoints: 3000, description: null, createdByStaffId: "admin-1" })
    expect(mocks.revalidatePath).not.toHaveBeenCalled()
  })

  test("店舗を選ぶと、選んだ有効な店舗だけに作る", async () => {
    mocks.roomFindMany.mockResolvedValue([{ id: "room-2" }])
    await expect(adminCreateStoreProducts({ target: "selected", roomIds: ["room-2", "room-2"] }, input)).resolves.toEqual({ success: true, data: { count: 1 } })
    expect(mocks.roomFindMany).toHaveBeenCalledWith({ where: { status: "active", id: { in: ["room-2"] } }, select: { id: true } })
  })

  test("選んだ店舗に無効な店舗が混じっていれば何も作らない", async () => {
    mocks.roomFindMany.mockResolvedValue([{ id: "room-1" }])
    await expect(adminCreateStoreProducts({ target: "selected", roomIds: ["room-1", "room-archived"] }, input)).resolves.toEqual({
      success: false,
      error: "選んだ店舗に、見つからないか無効な店舗があります",
    })
    expect(mocks.productCreateMany).not.toHaveBeenCalled()
  })

  test("店舗を1つも選ばないとエラーにする", async () => {
    await expect(adminCreateStoreProducts({ target: "selected", roomIds: [] }, input)).resolves.toEqual({
      success: false,
      error: "追加する店舗を選んでください",
    })
    expect(mocks.roomFindMany).not.toHaveBeenCalled()
  })

  test("管理者でなければ権限エラーになる", async () => {
    mocks.requireAdmin.mockRejectedValue(new Error("この操作の権限がありません"))
    await expect(adminCreateStoreProducts({ target: "all" }, input)).rejects.toThrow("この操作の権限がありません")
    expect(mocks.productCreateMany).not.toHaveBeenCalled()
  })
})

describe("adminUpdateStoreProductStatus / adminDeleteStoreProduct", () => {
  test("どの店舗の商品でも公開状態を変えられる", async () => {
    await expect(adminUpdateStoreProductStatus("product-1", "archived")).resolves.toEqual({ success: true, data: undefined })
    expect(mocks.productUpdateMany).toHaveBeenCalledWith({
      where: { id: "product-1", status: { not: "deleted" } },
      data: { status: "archived" },
    })
  })

  test("決済履歴が無い商品は物理削除する", async () => {
    await expect(adminDeleteStoreProduct("product-1")).resolves.toEqual({ success: true, data: { mode: "deleted" } })
    expect(mocks.productDeleteMany).toHaveBeenCalledWith({ where: { id: "product-1", purchases: { none: {} } } })
    expect(mocks.productUpdateMany).not.toHaveBeenCalled()
  })

  test("決済履歴がある商品は、履歴を残したまま削除済みにして一覧から外す", async () => {
    mocks.productDeleteMany.mockResolvedValue({ count: 0 })
    await expect(adminDeleteStoreProduct("product-1")).resolves.toEqual({ success: true, data: { mode: "hidden" } })
    expect(mocks.productUpdateMany).toHaveBeenCalledWith({
      where: { id: "product-1", status: { not: "deleted" } },
      data: { status: "deleted" },
    })
  })

  test("見つからない商品や削除済みの商品はエラーにする", async () => {
    mocks.productDeleteMany.mockResolvedValue({ count: 0 })
    mocks.productUpdateMany.mockResolvedValue({ count: 0 })
    await expect(adminDeleteStoreProduct("missing")).resolves.toEqual({ success: false, error: "商品が見つかりません" })
  })
})

describe("要見積りの商品", () => {
  test("要見積りは価格0で作り、固定価格は1pt以上が必要", async () => {
    mocks.roomFindMany.mockResolvedValue([{ id: "room-1" }])
    await expect(
      adminCreateStoreProducts({ target: "all" }, { ...input, priceType: "quote", pricePoints: 999 }),
    ).resolves.toEqual({ success: true, data: { count: 1 } })
    // 要見積りは価格 0 で保存する（DB に専用の列は持たない）。
    expect(mocks.productCreateMany.mock.calls[0][0].data[0]).toMatchObject({ pricePoints: 0 })
    expect(mocks.productCreateMany.mock.calls[0][0].data[0]).not.toHaveProperty("priceType")

    await expect(
      adminCreateStoreProducts({ target: "all" }, { ...input, priceType: "fixed", pricePoints: 0 }),
    ).resolves.toEqual({ success: false, error: "価格は1ポイント以上で入力してください" })
  })
})
