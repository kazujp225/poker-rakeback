import { beforeEach, describe, expect, test, vi } from "vitest"

const findManyMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/auth/require-role", () => ({
  requireShopStaff: vi.fn(async () => ({ id: "staff-1", role: "shop_staff", scopeId: "room-own" })),
}))
vi.mock("@/lib/db", () => ({ db: { pointLedgerEntry: { findMany: findManyMock } } }))

import { GET } from "@/app/api/points/shop-pending/route"
import { APPROVABLE_ENTRY_TYPES } from "@/lib/points/ledger-status"

beforeEach(() => {
  vi.clearAllMocks()
  findManyMock.mockResolvedValue([])
})

describe("GET /api/points/shop-pending", () => {
  test("承認画面と同じく、承認できる種類の承認待ちだけを自店舗分で数える", async () => {
    const response = await GET()

    expect(response.status).toBe(200)
    expect(findManyMock).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        status: "pending",
        entryType: { in: APPROVABLE_ENTRY_TYPES },
        relatedSession: { roomId: "room-own" },
      },
    }))
  })
})
