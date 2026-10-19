import { describe, expect, test, vi } from "vitest";
import {
  fetchDashboardPlayerSummary,
  fetchDashboardPromos,
  type DashboardPlayerSummary,
} from "./dashboard-data";

function jsonFetcher(body: unknown, status = 200) {
  return vi.fn(async () => Response.json(body, { status }));
}

describe("dashboard player summary reader", () => {
  test("uses the lightweight endpoint and preserves total independently of the five recent players", async () => {
    const players: DashboardPlayerSummary[] = Array.from({ length: 5 }, (_, index) => ({
      id: `player-${index}`, realNameAlpha: `PLAYER ${index}`, screenName: `Player ${index}`,
      status: "active", registrationStage: "tier1", createdAt: "2026-10-20T00:00:00.000Z",
    }));
    const fetcher = jsonFetcher({ total: 1234, players });
    expect(await fetchDashboardPlayerSummary(fetcher)).toEqual({ total: 1234, players });
    expect(fetcher).toHaveBeenCalledExactlyOnceWith("/api/players/dashboard");
  });

  test("accepts an empty database rather than treating zero as a failed response", async () => {
    expect(await fetchDashboardPlayerSummary(jsonFetcher({ total: 0, players: [] })))
      .toEqual({ total: 0, players: [] });
  });

  test.each([401, 403, 500])("rejects HTTP %i even when its body resembles a valid result", async (status) => {
    await expect(fetchDashboardPlayerSummary(jsonFetcher({ total: 0, players: [] }, status)))
      .rejects.toThrow(`HTTP ${status}`);
  });

  test.each([undefined, null, -1, 1.5, "5", Number.MAX_SAFE_INTEGER + 1])("rejects invalid total %s instead of showing a misleading count", async (total) => {
    await expect(fetchDashboardPlayerSummary(jsonFetcher({ total, players: [] })))
      .rejects.toThrow("player summary response is invalid");
  });

  test.each([undefined, null, {}, "players"])("rejects non-array players %s", async (players) => {
    await expect(fetchDashboardPlayerSummary(jsonFetcher({ total: 5, players })))
      .rejects.toThrow("player summary response is invalid");
  });
});

describe("dashboard promotion reader", () => {
  test("retains the default document-loading contract for existing callers", async () => {
    const body = { records: [{ id: "application" }], promotions: [{ id: "promotion" }] };
    const fetcher = jsonFetcher(body);
    expect(await fetchDashboardPromos(fetcher)).toEqual(body);
    expect(fetcher).toHaveBeenCalledExactlyOnceWith("/api/promo/list");
  });

  test("explicit deferred mode requests records without eager document signing", async () => {
    const body = { records: [{ id: "application", hasPassport: true }], promotions: [] };
    const fetcher = jsonFetcher(body);
    expect(await fetchDashboardPromos(fetcher, { documents: "deferred" })).toEqual(body);
    expect(fetcher).toHaveBeenCalledExactlyOnceWith("/api/promo/list?documents=deferred");
  });

  test.each([
    {}, { records: [], promotions: null }, { records: {}, promotions: [] },
    { records: null, promotions: [] }, { records: [], promotions: {} },
  ])("rejects missing or invalid arrays: %j", async (body) => {
    await expect(fetchDashboardPromos(jsonFetcher(body))).rejects.toThrow("promos response is invalid");
  });

  test("accepts a valid empty response", async () => {
    expect(await fetchDashboardPromos(jsonFetcher({ records: [], promotions: [] })))
      .toEqual({ records: [], promotions: [] });
  });
});

const readers = [fetchDashboardPlayerSummary, fetchDashboardPromos] as const;
for (const reader of readers) {
  describe(reader.name, () => {
    test.each([null, [], "invalid"])("rejects an invalid top-level JSON body %j", async (body) => {
      await expect(reader(jsonFetcher(body))).rejects.toThrow("dashboard response is invalid");
    });
    test("propagates malformed JSON rather than returning an empty success", async () => {
      const fetcher = vi.fn(async () => new Response("{broken", { status: 200 }));
      await expect(reader(fetcher)).rejects.toBeInstanceOf(SyntaxError);
    });
    test("propagates a network failure", async () => {
      const failure = new Error("offline");
      const fetcher = vi.fn(async (): Promise<Response> => { throw failure; });
      await expect(reader(fetcher)).rejects.toBe(failure);
    });
    test("rejects error responses before reading their JSON body", async () => {
      const response = new Response("not JSON", { status: 503 });
      const json = vi.spyOn(response, "json");
      await expect(reader(async () => response)).rejects.toThrow("HTTP 503");
      expect(json).not.toHaveBeenCalled();
    });
  });
}
