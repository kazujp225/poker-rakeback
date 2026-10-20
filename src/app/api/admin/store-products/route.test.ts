import { beforeEach, expect, test, vi } from "vitest";
const mocks = vi.hoisted(() => ({ admin: vi.fn(), products: vi.fn(), rooms: vi.fn() }));
vi.mock("@/lib/auth/require-role", () => ({ requireAdmin: mocks.admin }));
vi.mock("@/lib/actions/store-products", () => ({ getStoreProducts: mocks.products }));
vi.mock("@/lib/actions/master", () => ({ getRooms: mocks.rooms }));
import { GET } from "./route";
beforeEach(() => { vi.resetAllMocks(); mocks.admin.mockResolvedValue({ id: "admin" }); });

test("管理者認可後に両方の既存読取を並列開始し、非キャッシュ応答に束ねる", async () => {
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => { finish = resolve; });
  mocks.products.mockImplementation(async () => { await pending; return [{ id: "product" }]; });
  mocks.rooms.mockResolvedValue([{ id: "room" }]);
  const request = GET();
  await vi.waitFor(() => expect(mocks.rooms).toHaveBeenCalledTimes(1));
  expect(mocks.products).toHaveBeenCalledTimes(1);
  finish();
  const response = await request;
  expect(await response.json()).toEqual({ products: [{ id: "product" }], rooms: [{ id: "room" }] });
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
});

test("非管理者はどちらの一覧も取得できない", async () => {
  mocks.admin.mockRejectedValue(Object.assign(new Error("forbidden"), { name: "AuthError", statusCode: 403 }));
  expect((await GET()).status).toBe(403);
  expect(mocks.products).not.toHaveBeenCalled();
  expect(mocks.rooms).not.toHaveBeenCalled();
});

test("片方の取得失敗を正常な空一覧にしない", async () => {
  mocks.products.mockResolvedValue([]);
  mocks.rooms.mockRejectedValue(new Error("database unavailable"));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try { expect((await GET()).status).toBe(500); } finally { log.mockRestore(); }
});
