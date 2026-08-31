import { beforeEach, describe, expect, test, vi } from "vitest"

const requireAdminMock = vi.hoisted(() => vi.fn())
const contentUpdateManyMock = vi.hoisted(() => vi.fn())
const contentDeleteMock = vi.hoisted(() => vi.fn())
const contentFindUniqueMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/db", () => ({
  db: {
    contentItem: {
      updateMany: contentUpdateManyMock,
      delete: contentDeleteMock,
      findUnique: contentFindUniqueMock,
    },
  },
}))
vi.mock("@/lib/auth/require-role", () => ({
  requireAdmin: requireAdminMock,
  requireAuth: vi.fn(),
  requireRole: vi.fn(),
  requireShopStaff: vi.fn(),
  requireShopContext: vi.fn(),
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))

import { deleteContent } from "@/lib/actions/content"

beforeEach(() => {
  vi.resetAllMocks()
  requireAdminMock.mockResolvedValue({ id: "admin-1", role: "admin" })
  contentUpdateManyMock.mockResolvedValue({ count: 1 })
  contentFindUniqueMock.mockResolvedValue({ id: "content-1" })
})

describe("deleteContent", () => {
  test("物理削除せずarchivedへ論理削除する", async () => {
    await expect(deleteContent("content-1")).resolves.toEqual({
      success: true,
      data: undefined,
    })

    expect(contentDeleteMock).not.toHaveBeenCalled()
    expect(contentUpdateManyMock).toHaveBeenCalledWith({
      where: { id: "content-1", status: { not: "archived" } },
      data: { status: "archived" },
    })
  })

  test("すでにarchivedなら成功として扱う", async () => {
    contentUpdateManyMock.mockResolvedValue({ count: 0 })

    await expect(deleteContent("content-1")).resolves.toEqual({
      success: true,
      data: undefined,
    })
    expect(contentDeleteMock).not.toHaveBeenCalled()
  })

  test("存在しないIDは失敗を返す", async () => {
    contentUpdateManyMock.mockResolvedValue({ count: 0 })
    contentFindUniqueMock.mockResolvedValue(null)

    await expect(deleteContent("missing")).resolves.toEqual({
      success: false,
      error: "対象のコンテンツが見つかりません",
    })
  })
})
