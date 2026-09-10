import { beforeEach, describe, expect, test, vi } from "vitest"

const requireAuthMock = vi.hoisted(() => vi.fn())
const applicationFindManyMock = vi.hoisted(() => vi.fn())
const roomFindManyMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/auth/require-role", () => ({
  requireAuth: requireAuthMock,
  requireAdmin: vi.fn(),
  requireRole: vi.fn(),
  requireShopStaff: vi.fn(),
  requireShopContext: vi.fn(),
}))
vi.mock("@/lib/db", () => ({
  db: {
    promoApplication: { findMany: applicationFindManyMock },
    pokerRoom: { findMany: roomFindManyMock },
  },
}))

import { getApprovedRoomsForPlayer } from "@/lib/actions/sessions"

beforeEach(() => {
  vi.clearAllMocks()
  requireAuthMock.mockResolvedValue({ id: "player-1", role: "player" })
  roomFindManyMock.mockResolvedValue([])
})

describe("getApprovedRoomsForPlayer promotion scope", () => {
  test("全店舗対象は申込国だけ、個別対象は明示店舗だけを返す", async () => {
    applicationFindManyMock.mockResolvedValue([
      {
        countryId: "country-1",
        promotion: { targetAllRooms: true, targetRoomIds: [] },
      },
      {
        countryId: "country-2",
        promotion: { targetAllRooms: false, targetRoomIds: ["room-2"] },
      },
    ])

    await getApprovedRoomsForPlayer("player-1")

    expect(roomFindManyMock).toHaveBeenCalledWith({
      where: {
        status: "active",
        country: { status: "active" },
        OR: [
          { id: { in: ["room-2"] } },
          { countryId: { in: ["country-1"] } },
        ],
      },
      include: { country: true },
      orderBy: { name: "asc" },
    })
  })

  test("対象店舗を解決できない申込では全店舗へfallbackしない", async () => {
    applicationFindManyMock.mockResolvedValue([
      { countryId: "country-1", promotion: null },
    ])

    await expect(getApprovedRoomsForPlayer("player-1")).resolves.toEqual([])
    expect(roomFindManyMock).not.toHaveBeenCalled()
  })
})
