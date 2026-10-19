import { beforeEach, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({ admin: vi.fn(), findMany: vi.fn(), updateMany: vi.fn(), lock: vi.fn(), query: vi.fn() }))
vi.mock("@/lib/auth/require-role", () => ({ requireAdmin: mocks.admin, requireRole: vi.fn(), requireShopStaff: vi.fn() }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/db", () => ({ db: { $transaction: async (work: (tx: unknown) => unknown) => work({
  $executeRaw: mocks.lock,
  $queryRaw: mocks.query,
  storeProduct: { findMany: mocks.findMany, updateMany: mocks.updateMany },
}) } }))

import { adminReorderStoreProducts } from "./store-products"

const base = { description: null, category: "other", pricePoints: 100, sortOrder: 1 }
beforeEach(() => {
  vi.resetAllMocks()
  mocks.query.mockRejectedValue(new Error("Failed to deserialize column of type 'void'"))
  mocks.admin.mockResolvedValue({ id: "admin-1" })
  mocks.findMany.mockResolvedValue([
    { ...base, id: "a1", name: "商品A" }, { ...base, id: "a2", name: "商品A" },
    { ...base, id: "b1", name: "商品B" },
  ])
  mocks.updateMany.mockImplementation(async ({ where }) => ({ count: where.id.in.length }))
})

test("商品グループの全店舗分を同じ並び順に更新する", async () => {
  expect(await adminReorderStoreProducts({ previousIds: ["a1", "b1"], orderedIds: ["b1", "a1"] })).toEqual({ success: true, data: undefined })
  expect(mocks.lock).toHaveBeenCalled()
  expect(mocks.query).not.toHaveBeenCalled()
  expect(mocks.updateMany).toHaveBeenNthCalledWith(1, { where: { id: { in: ["b1"] }, status: { not: "deleted" } }, data: { sortOrder: 1 } })
  expect(mocks.updateMany).toHaveBeenNthCalledWith(2, { where: { id: { in: ["a1", "a2"] }, status: { not: "deleted" } }, data: { sortOrder: 2 } })
})

test("古い一覧からの変更を拒否する", async () => {
  expect((await adminReorderStoreProducts({ previousIds: ["b1", "a1"], orderedIds: ["a1", "b1"] })).success).toBe(false)
  expect(mocks.updateMany).not.toHaveBeenCalled()
})

test.each([{ orderedIds: ["a1", "a1"] }, { orderedIds: ["a1"] }, { orderedIds: ["a1", "unknown"] }])("重複・欠落・未知のグループを拒否する", async ({ orderedIds }) => {
  expect((await adminReorderStoreProducts({ previousIds: ["a1", "b1"], orderedIds })).success).toBe(false)
  expect(mocks.updateMany).not.toHaveBeenCalled()
})

test("管理者以外は変更できない", async () => {
  mocks.admin.mockRejectedValue(new Error("denied"))
  expect((await adminReorderStoreProducts({ previousIds: ["a1", "b1"], orderedIds: ["b1", "a1"] })).success).toBe(false)
  expect(mocks.findMany).not.toHaveBeenCalled()
})
