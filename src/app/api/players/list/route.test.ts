import { NextRequest } from "next/server";
import { beforeEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireAdmin: vi.fn(), count: vi.fn(), findMany: vi.fn() }));
vi.mock("@/lib/auth/require-role", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("@/lib/db", () => ({ db: { player: { count: mocks.count, findMany: mocks.findMany } } }));

import { GET } from "./route";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireAdmin.mockResolvedValue({ id: "admin-1" });
  mocks.count.mockResolvedValue(0);
  mocks.findMany.mockResolvedValue([]);
});

test("管理者の検索語を本名の部分一致・大文字小文字を区別しない検索にも適用する", async () => {
  const response = await GET(new NextRequest("http://localhost/api/players/list?q=taro"));
  expect(response.status).toBe(200);
  const where = mocks.findMany.mock.calls[0][0].where;
  expect(where.OR).toContainEqual({ realNameAlpha: { contains: "taro", mode: "insensitive" } });
  expect(mocks.count).toHaveBeenCalledWith({ where });
});

test("管理者以外は検索できない", async () => {
  mocks.requireAdmin.mockRejectedValue(Object.assign(new Error("denied"), { statusCode: 403 }));
  const response = await GET(new NextRequest("http://localhost/api/players/list?q=taro"));
  expect(response.status).toBeGreaterThanOrEqual(400);
  expect(mocks.findMany).not.toHaveBeenCalled();
});
