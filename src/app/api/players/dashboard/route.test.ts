import { beforeEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({ admin: vi.fn(), count: vi.fn(), findMany: vi.fn() }));
vi.mock("@/lib/auth/require-role", () => ({ requireAdmin: mocks.admin }));
vi.mock("@/lib/db", () => ({ db: { player: { count: mocks.count, findMany: mocks.findMany } } }));
import { GET } from "./route";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.admin.mockResolvedValue({ id: "admin" });
  mocks.count.mockResolvedValue(120);
  mocks.findMany.mockResolvedValue([{ id: "recent", createdAt: new Date("2026-10-20T00:00:00Z") }]);
});

test("総人数は直近5人の取得件数とは独立し、履歴と残高の問い合わせを行わない", async () => {
  const response = await GET();
  expect(await response.json()).toEqual({ total: 120, players: [{ id: "recent", createdAt: "2026-10-20T00:00:00.000Z" }] });
  expect(mocks.count).toHaveBeenCalledWith({ where: { status: { not: "deleted" } } });
  expect(mocks.findMany).toHaveBeenCalledWith({
    where: { status: { not: "deleted" } }, take: 5,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, screenName: true, realNameAlpha: true, registrationStage: true, status: true, createdAt: true },
  });
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
});

test("管理者以外は履歴や人数を取得できない", async () => {
  mocks.admin.mockRejectedValue(Object.assign(new Error("forbidden"), { name: "AuthError", statusCode: 403 }));
  expect((await GET()).status).toBe(403);
  expect(mocks.findMany).not.toHaveBeenCalled();
  expect(mocks.count).not.toHaveBeenCalled();
});
