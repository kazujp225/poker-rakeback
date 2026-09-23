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

describe("purgeContent", () => {
  const tx = {
    $queryRaw: vi.fn(),
    contentItem: { findUnique: vi.fn(), delete: vi.fn() },
    pointLedgerEntry: { count: vi.fn() },
    pointRule: { deleteMany: vi.fn() },
    campaign: { delete: vi.fn() },
  }

  async function purge(id: string) {
    const { db } = await import("@/lib/db")
    ;(db as unknown as { $transaction: unknown }).$transaction = (fn: (t: typeof tx) => unknown) => fn(tx)
    const { purgeContent } = await import("@/lib/actions/content")
    return purgeContent(id)
  }

  function row(status: string, apps = 0, allocs = 0, campaign: { id: string } | null = { id: "camp-1" }) {
    return { status, pointCampaign: campaign, _count: { promoApplications: apps, pointAllocations: allocs } }
  }

  beforeEach(() => {
    tx.pointLedgerEntry.count.mockResolvedValue(0)
  })

  test("終了済みで履歴がなければキャンペーンごと物理削除する", async () => {
    tx.contentItem.findUnique.mockResolvedValue(row("archived"))

    await expect(purge("content-1")).resolves.toEqual({ success: true, data: undefined })
    expect(tx.pointRule.deleteMany).toHaveBeenCalledWith({ where: { campaignId: "camp-1" } })
    expect(tx.campaign.delete).toHaveBeenCalledWith({ where: { id: "camp-1" } })
    expect(tx.contentItem.delete).toHaveBeenCalledWith({ where: { id: "content-1" } })
  })

  test("終了済み以外は削除しない", async () => {
    tx.contentItem.findUnique.mockResolvedValue(row("active"))

    await expect(purge("content-1")).resolves.toMatchObject({ success: false })
    expect(tx.contentItem.delete).not.toHaveBeenCalled()
  })

  test.each([
    ["申込", row("archived", 1)],
    ["未承認ポイント", row("archived", 0, 1)],
  ])("%sがあれば削除しない", async (_label, r) => {
    tx.contentItem.findUnique.mockResolvedValue(r)

    await expect(purge("content-1")).resolves.toMatchObject({ success: false })
    expect(tx.contentItem.delete).not.toHaveBeenCalled()
  })

  test("ポイント付与履歴があれば削除しない", async () => {
    tx.contentItem.findUnique.mockResolvedValue(row("archived"))
    tx.pointLedgerEntry.count.mockResolvedValue(3)

    await expect(purge("content-1")).resolves.toMatchObject({ success: false })
    expect(tx.campaign.delete).not.toHaveBeenCalled()
    expect(tx.contentItem.delete).not.toHaveBeenCalled()
  })
})
