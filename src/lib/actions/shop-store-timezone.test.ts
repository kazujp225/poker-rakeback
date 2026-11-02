import { beforeEach, expect, test, vi } from "vitest"

const { staff, roomFind } = vi.hoisted(() => ({ staff: vi.fn(), roomFind: vi.fn() }))
vi.mock("@/lib/auth/require-role", () => ({ requireShopStaff: staff }))
vi.mock("@/lib/db", () => ({ db: { pokerRoom: { findUnique: roomFind } } }))
import { getShopStoreTimezone } from "./shop-store-timezone"

beforeEach(() => {
  vi.clearAllMocks()
  staff.mockResolvedValue({ id: "staff-own", role: "shop_staff", scopeId: "room-own" })
})

test("returns the authenticated shop's store timezone", async () => {
  roomFind.mockResolvedValue({ country: { timezone: "Asia/Manila" } })
  await expect(getShopStoreTimezone()).resolves.toBe("Asia/Manila")
  expect(roomFind).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "room-own" } }))
})

test("missing room yields null (callers fall back)", async () => {
  roomFind.mockResolvedValue(null)
  await expect(getShopStoreTimezone()).resolves.toBeNull()
})

test("auth failure never reads the room", async () => {
  staff.mockRejectedValue(new Error("denied"))
  await expect(getShopStoreTimezone()).rejects.toThrow("denied")
  expect(roomFind).not.toHaveBeenCalled()
})
