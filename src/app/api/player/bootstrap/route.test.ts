import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requirePlayer: vi.fn(),
  profile: vi.fn(),
  points: vi.fn(),
  allocations: vi.fn(),
  cards: vi.fn(),
  availability: vi.fn(),
  active: vi.fn(),
  history: vi.fn(),
  menus: vi.fn(),
  requests: vi.fn(),
}));

vi.mock("@/lib/auth/require-role", () => ({ requirePlayer: mocks.requirePlayer }));
vi.mock("@/lib/player/profile-data", () => ({ loadPlayerProfile: mocks.profile }));
vi.mock("@/lib/actions/points", () => ({ getPointHistory: mocks.points, getMyUnapprovedAllocations: mocks.allocations }));
vi.mock("@/lib/actions/player-cards", () => ({ getMyPlayerCards: mocks.cards }));
vi.mock("@/lib/actions/availability", () => ({ getMyAvailabilities: mocks.availability }));
vi.mock("@/lib/actions/sessions", () => ({ getActiveSessionWithDetails: mocks.active, getPlayerSessionHistory: mocks.history }));
vi.mock("@/lib/actions/exchange", () => ({ getExchangeMenus: mocks.menus, getMyExchangeRequests: mocks.requests }));

import { GET as getBootstrap } from "./route";
import { NextRequest } from "next/server";

function GET(section = "") {
  return getBootstrap(new NextRequest(`http://localhost/api/player/bootstrap?section=${section}`));
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requirePlayer.mockResolvedValue({ id: "signed-in-player", role: "player" });
  mocks.profile.mockResolvedValue({ id: "signed-in-player" });
  mocks.active.mockResolvedValue(null);
  for (const key of ["points", "allocations", "cards", "availability", "history", "menus", "requests"] as const) {
    mocks[key].mockResolvedValue([]);
  }
});
afterEach(() => vi.restoreAllMocks());

describe("GET /api/player/bootstrap", () => {
  it.each([401, 403])("rejects unauthenticated or forbidden requests before loading data (%s)", async (statusCode) => {
    mocks.requirePlayer.mockRejectedValue({ name: "AuthError", statusCode });
    const response = await GET();
    expect(response.status).toBe(statusCode);
    expect((await GET("profile")).status).toBe(statusCode);
    expect(mocks.profile).not.toHaveBeenCalled();
    expect(mocks.points).not.toHaveBeenCalled();
  });

  it("scopes data to the authenticated player and prevents private response caching", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(mocks.points).toHaveBeenCalledWith("signed-in-player");
    expect(mocks.active).toHaveBeenCalledWith("signed-in-player");
    expect(mocks.history).toHaveBeenCalledWith("signed-in-player", 30);
    expect(mocks.availability.mock.calls).toEqual([[]]);
  });

  it("starts independent reads before a slow points request completes", async () => {
    let resolvePoints!: (value: unknown[]) => void;
    mocks.points.mockReturnValue(new Promise((resolve) => { resolvePoints = resolve; }));
    const pending = GET();
    await Promise.resolve();
    for (const key of ["points", "cards", "availability", "active", "history", "menus", "requests", "allocations"] as const) {
      expect(mocks[key]).toHaveBeenCalledOnce();
    }
    const profile = await GET("profile");
    expect(await profile.json()).toEqual({ id: "signed-in-player" });
    expect(profile.headers.get("Cache-Control")).toBe("private, no-store");
    resolvePoints([]);
    expect((await pending).status).toBe(200);
  });

  it("keeps a failed section distinct from an empty result while other reads succeed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.points.mockRejectedValue(new Error("database unavailable"));
    mocks.cards.mockResolvedValue([{ id: "card" }]);
    const data = await (await GET()).json();
    expect(data.pointHistory).toBeNull();
    expect(data.playerCards).toEqual([{ id: "card" }]);
    expect(data.sessions).toEqual([]);
  });

  it("serializes session dates once and removes the active session from history", async () => {
    const now = new Date("2026-09-08T00:00:00.000Z");
    const active = { id: "active", playerId: "signed-in-player", roomId: "room", status: "active", startedAt: now, endedAt: null, createdAt: now, updatedAt: now };
    const ended = { ...active, id: "ended", status: "ended", endedAt: now };
    mocks.active.mockResolvedValue(active);
    mocks.history.mockResolvedValue([ended, active]);
    const data = await (await GET()).json();
    expect(data.sessions.map((row: { id: string }) => row.id)).toEqual(["active", "ended"]);
    expect(data.sessions[0].startedAt).toBe(now.toISOString());
    expect(data.sessions[0].endedAt).toBeNull();
    expect(data.sessions[1].endedAt).toBe(now.toISOString());
  });

  it("returns an error when the essential profile read fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.profile.mockRejectedValue(new Error("profile failed"));
    expect((await GET("profile")).status).toBe(500);
  });
});
