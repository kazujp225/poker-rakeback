import { beforeEach, describe, expect, test, vi } from "vitest"

const requireShopContextMock = vi.hoisted(() => vi.fn())
const roomFindFirstMock = vi.hoisted(() => vi.fn())
const sessionFindManyMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/auth/require-role", () => ({
  requireAuth: vi.fn(),
  requireAdmin: vi.fn(),
  requireRole: vi.fn(),
  requireShopStaff: vi.fn(),
  requireShopContext: requireShopContextMock,
}))
vi.mock("@/lib/db", () => ({
  db: {
    pokerRoom: { findFirst: roomFindFirstMock },
    session: { findMany: sessionFindManyMock },
  },
}))

import { getShopBillingSummary } from "@/lib/actions/sessions"

beforeEach(() => {
  vi.clearAllMocks()
  requireShopContextMock.mockResolvedValue(undefined)
  roomFindFirstMock.mockResolvedValue({ country: { currencyCode: "USD" } })
})

describe("getShopBillingSummary result limit", () => {
  test("5,000件超を黙って切らず期間短縮を要求する", async () => {
    sessionFindManyMock.mockResolvedValue(Array.from({ length: 5_001 }, () => ({})))

    await expect(
      getShopBillingSummary(
        "room-1",
        "2026-08-01T00:00:00.000Z",
        "2026-08-31T23:59:59.999Z",
      ),
    ).rejects.toThrow("指定期間のセッション件数が上限を超えています")

    expect(sessionFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ startedAt: "asc" }, { id: "asc" }],
        take: 5_001,
      }),
    )
  })
})
