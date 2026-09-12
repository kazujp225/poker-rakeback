import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requirePlayer: vi.fn(), getActiveSession: vi.fn() }));

vi.mock("@/lib/auth/require-role", () => ({ requirePlayer: mocks.requirePlayer }));
vi.mock("@/lib/actions/sessions", () => ({ getActiveSession: mocks.getActiveSession }));

import { GET } from "./route";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requirePlayer.mockResolvedValue({ id: "signed-in-player", role: "player" });
});

describe("GET /api/player/active-session", () => {
  it.each([401, 403])("rejects unauthenticated or wrong-role requests before loading (%s)", async (statusCode) => {
    mocks.requirePlayer.mockRejectedValue({ name: "AuthError", statusCode });
    const response = await GET();
    expect(response.status).toBe(statusCode);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.getActiveSession).not.toHaveBeenCalled();
  });

  it("returns the signed-in player's active session without caching", async () => {
    mocks.getActiveSession.mockResolvedValue({ id: "session-1", status: "active" });
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.getActiveSession).toHaveBeenCalledWith("signed-in-player");
    expect(await response.json()).toEqual({ session: { id: "session-1", status: "active" } });
  });
});
