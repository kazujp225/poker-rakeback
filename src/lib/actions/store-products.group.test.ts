import { beforeEach, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  roomFindMany: vi.fn(),
  productFindMany: vi.fn(),
  productCreateMany: vi.fn(),
  productUpdateMany: vi.fn(),
  productDeleteMany: vi.fn(),
}))

vi.mock("@/lib/db", () => {
  const client = {
    pokerRoom: { findMany: mocks.roomFindMany },
    storeProduct: {
      findMany: mocks.productFindMany,
      createMany: mocks.productCreateMany,
      updateMany: mocks.productUpdateMany,
      deleteMany: mocks.productDeleteMany,
    },
  }
  return { db: { ...client, $transaction: (fn: (tx: typeof client) => unknown) => fn(client) } }
})
vi.mock("@/lib/auth/require-role", () => ({
  requireAdmin: mocks.requireAdmin,
  requireRole: vi.fn(),
  requireShopStaff: vi.fn(),
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))

import {
  adminDeleteStoreProductGroup,
  adminSaveStoreProductGroup,
  adminUpdateStoreProductGroupStatus,
} from "@/lib/actions/store-products"

const input = {
  name: "Trip.com 1,000円分",
  description: "説明",
  pricePoints: 1100,
  stockQuantity: null,
  category: "other" as const,
  status: "active" as const,
  sortOrder: 10,
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
  mocks.requireAdmin.mockResolvedValue({ id: "admin-1", role: "admin" })
  mocks.productFindMany.mockResolvedValue([
    { id: "p-a", roomId: "room-a" },
    { id: "p-b", roomId: "room-b" },
    { id: "p-c", roomId: "room-c" },
  ])
  mocks.productUpdateMany.mockImplementation(({ where }: { where: { id: { in: string[] } } }) =>
    Promise.resolve({ count: where.id.in.length }))
  mocks.productCreateMany.mockImplementation(({ data }: { data: unknown[] }) => Promise.resolve({ count: data.length }))
  mocks.productDeleteMany.mockResolvedValue({ count: 0 })
})

test("まとめて編集すると、残す店舗は同じ内容に更新し、足した店舗に作り、外した店舗から削除する", async () => {
  mocks.roomFindMany.mockResolvedValue([{ id: "room-a" }, { id: "room-b" }, { id: "room-d" }])
  // 外した room-c の商品は決済履歴なしで物理削除される
  mocks.productDeleteMany.mockResolvedValue({ count: 1 })
  mocks.productUpdateMany
    .mockResolvedValueOnce({ count: 2 }) // 残す店舗の更新
    .mockResolvedValueOnce({ count: 0 }) // 外した店舗の論理削除（残りなし）

  await expect(
    adminSaveStoreProductGroup(["p-a", "p-b", "p-c"], { target: "selected", roomIds: ["room-a", "room-b", "room-d"] }, { ...input, pricePoints: 1200 }),
  ).resolves.toEqual({ success: true, data: { updated: 2, created: 1, removed: 1 } })

  expect(mocks.productUpdateMany.mock.calls[0][0]).toMatchObject({
    where: { id: { in: ["p-a", "p-b"] } },
    data: { pricePoints: 1200, name: input.name },
  })
  expect(mocks.productCreateMany.mock.calls[0][0].data).toEqual([
    expect.objectContaining({ roomId: "room-d", pricePoints: 1200, createdByStaffId: "admin-1" }),
  ])
  expect(mocks.productDeleteMany).toHaveBeenCalledWith({ where: { id: { in: ["p-c"] }, purchases: { none: {} } } })
  expect(mocks.productUpdateMany.mock.calls[1][0]).toEqual({
    where: { id: { in: ["p-c"] }, status: { not: "deleted" } },
    data: { status: "deleted" },
  })
})

test("全店舗を選ぶと、商品の無い有効な店舗にも作る", async () => {
  mocks.roomFindMany.mockResolvedValue([{ id: "room-a" }, { id: "room-b" }, { id: "room-c" }, { id: "room-e" }])
  const result = await adminSaveStoreProductGroup(["p-a", "p-b", "p-c"], { target: "all" }, input)
  expect(result).toEqual({ success: true, data: { updated: 3, created: 1, removed: 0 } })
  expect(mocks.roomFindMany).toHaveBeenCalledWith({ where: { status: "active" }, select: { id: true } })
  expect(mocks.productDeleteMany).not.toHaveBeenCalled()
})

test("無効な店舗が混じっていれば何も変えない", async () => {
  mocks.roomFindMany.mockResolvedValue([{ id: "room-a" }])
  await expect(
    adminSaveStoreProductGroup(["p-a"], { target: "selected", roomIds: ["room-a", "room-archived"] }, input),
  ).resolves.toEqual({ success: false, error: "選んだ店舗に、見つからないか無効な店舗があります" })
  expect(mocks.productUpdateMany).not.toHaveBeenCalled()
  expect(mocks.productCreateMany).not.toHaveBeenCalled()
})

test("まとめて公開停止・削除する（決済履歴がある分は一覧から外すだけ）", async () => {
  await expect(adminUpdateStoreProductGroupStatus(["p-a", "p-b"], "archived")).resolves.toEqual({ success: true, data: { count: 2 } })
  expect(mocks.productUpdateMany).toHaveBeenCalledWith({
    where: { id: { in: ["p-a", "p-b"] }, status: { not: "deleted" } },
    data: { status: "archived" },
  })

  mocks.productDeleteMany.mockResolvedValue({ count: 1 })
  mocks.productUpdateMany.mockResolvedValue({ count: 1 })
  await expect(adminDeleteStoreProductGroup(["p-a", "p-b"])).resolves.toEqual({ success: true, data: { deleted: 1, hidden: 1 } })
})

test("管理者でなければ権限エラーになる", async () => {
  mocks.requireAdmin.mockRejectedValue(new Error("この操作の権限がありません"))
  await expect(adminDeleteStoreProductGroup(["p-a"])).rejects.toThrow("この操作の権限がありません")
  expect(mocks.productDeleteMany).not.toHaveBeenCalled()
})
