import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireShopStaff: vi.fn(), getRoomFloorStatus: vi.fn() }));

vi.mock("@/lib/auth/require-role", () => ({ requireShopStaff: mocks.requireShopStaff }));
vi.mock("@/lib/actions/sessions", () => ({ getRoomFloorStatus: mocks.getRoomFloorStatus }));

import { GET } from "./route";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireShopStaff.mockResolvedValue({ id: "staff-1", role: "shop_staff", scopeId: "room-1" });
});

describe("GET /api/shop/floor-status", () => {
  it.each([401, 403])("rejects unauthenticated or wrong-role requests before loading (%s)", async (statusCode) => {
    mocks.requireShopStaff.mockRejectedValue({ name: "AuthError", statusCode });
    const response = await GET();
    expect(response.status).toBe(statusCode);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.getRoomFloorStatus).not.toHaveBeenCalled();
  });

  it("returns the floor of the staff's own room without caching", async () => {
    mocks.getRoomFloorStatus.mockResolvedValue([{ id: "table-1" }]);
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.getRoomFloorStatus).toHaveBeenCalledWith("room-1");
    expect(await response.json()).toEqual({ tables: [{ id: "table-1" }] });
  });
});
