import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const { queryRaw } = vi.hoisted(() => ({ queryRaw: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { $queryRaw: queryRaw } }));
import { GET } from "./route";

beforeEach(() => {
  queryRaw.mockReset();
  queryRaw.mockResolvedValue([]);
  queryRaw.mockResolvedValueOnce([{ migration_name: "20260913000000_login_attempt_pending_compat" }]);
  vi.stubEnv("RENDER_GIT_COMMIT", undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("health deployment evidence", () => {
  test.each([
    ["a".repeat(40), "a".repeat(40)],
    ["A1".repeat(20), "a1".repeat(20)],
    [undefined, null],
    ["", null],
    ["a".repeat(39), null],
    ["a".repeat(41), null],
    ["g".repeat(40), null],
    [" " + "a".repeat(40), null],
    ["a".repeat(40) + "\n", null],
    ["private-env-value", null],
  ] as const)("40hex以外のrevisionは公開しない (%#)", async (commit, revision) => {
    vi.stubEnv("RENDER_GIT_COMMIT", commit);
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({
      status: "ok",
      migration: "20260913000000_login_attempt_pending_compat",
      authProtocol: "pending-aware-serial-v1",
      revision,
    });
    expect(queryRaw).toHaveBeenCalledTimes(2);
    expect(queryRaw.mock.calls[1]?.[0].join("")).toBe('SELECT "pending" FROM "login_attempts" LIMIT 0');
    expect(queryRaw.mock.calls[1]).toHaveLength(1);
  });

  test("migration行なしは従来のnullを保持する", async () => {
    queryRaw.mockReset().mockResolvedValue([]);
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({
      status: "ok", migration: null, authProtocol: "pending-aware-serial-v1", revision: null,
    });
  });

  test("DB障害は既存の503/error/no-storeを保持する", async () => {
    const failure = new Error("database unavailable");
    queryRaw.mockReset().mockRejectedValue(failure);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubEnv("RENDER_GIT_COMMIT", "a".repeat(40));
    const response = await GET();
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ status: "error" });
    expect(console.error).toHaveBeenCalledWith("[api/health]", failure);
  });

  test("unavailable pending column returns503 without advertising the protocol", async () => {
    const failure = new Error("column pending unavailable");
    queryRaw.mockReset()
      .mockResolvedValueOnce([{ migration_name: "20260913000000_login_attempt_pending_compat" }])
      .mockRejectedValueOnce(failure);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubEnv("RENDER_GIT_COMMIT", "a".repeat(40));
    const response = await GET();
    expect(queryRaw).toHaveBeenCalledTimes(2);
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ status: "error" });
    expect(console.error).toHaveBeenCalledWith("[api/health]", failure);
  });
});
