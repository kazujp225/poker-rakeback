import { beforeEach, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";

const query = vi.hoisted(() => vi.fn());
const sign = vi.hoisted(() => vi.fn());
const variant = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db", () => ({ db: { $queryRaw: query } }));
vi.mock("@/lib/storage/local-content-images", () => ({ usesLocalContentImageStorage: () => false }));
vi.mock("@/lib/supabase-storage", () => ({
  getSupabaseAdmin: () => ({ storage: { from: () => ({ createSignedUrl: sign }) } }),
  isSupabaseTimeoutError: () => false,
  KYC_BUCKET: "kyc",
  SUPABASE_TIMEOUT_USER_MESSAGE: "timeout",
}));
vi.mock("@/lib/storage/public-image-variants", () => ({
  publicImageVariant: variant,
  publicImageSource: vi.fn(),
  PublicImageBusyError: class extends Error {},
}));
import { GET } from "./route";
const request = (query = "key=content%2Fadmin%2Fa.png") => new NextRequest(`https://example.test/api/content/image?${query}`);
beforeEach(() => {
  vi.clearAllMocks();
  query.mockResolvedValue([{ registered: true }]);
  sign.mockResolvedValue({ data: { signedUrl: "https://project.supabase.co/storage/v1/object/sign/kyc/content/admin/a.png?token=secret" } });
  variant.mockResolvedValue(Buffer.from("thumbnail"));
});

test("uses one parameterized, exact registration query for all public image sources", async () => {
  const response = await GET(request());
  expect(response.status).toBe(307);
  expect(query).toHaveBeenCalledTimes(1);
  const [sql, ...parameters] = query.mock.calls[0];
  expect(sql.join("?")).toContain("store_products");
  expect(sql.join("?")).not.toMatch(/LIKE|contains/i);
  expect(parameters).toEqual(Array.from({ length: 4 }, () => ["/api/content/image?key=content%2Fadmin%2Fa.png", "/api/content/image?key=content/admin/a.png"]).flat());
  expect(response.headers.get("cache-control")).toBe("private, max-age=300");
});

test("thumbnails recheck registration even after the same key was previously served", async () => {
  expect((await GET(request("key=content%2Fadmin%2Fa.png&w=480"))).status).toBe(200);
  query.mockResolvedValueOnce([{ registered: false }]);
  expect((await GET(request("key=content%2Fadmin%2Fa.png&w=480"))).status).toBe(404);
  expect(variant).toHaveBeenCalledTimes(1);
  expect(sign).not.toHaveBeenCalled();
});

test.each(["", "&w=480"])("registration DB failure is a non-cacheable 500, not a missing image: %s", async (variantQuery) => {
  const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
  query.mockRejectedValueOnce(new Error("private database host and query details"));
  try {
    const response = await GET(request(`key=content%2Fadmin%2Fa.png${variantQuery}`));
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "画像の取得に失敗しました" });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(variant).not.toHaveBeenCalled();
    expect(sign).not.toHaveBeenCalled();
    expect(errorLog).toHaveBeenCalledExactlyOnceWith("[api/content/image] image delivery failed");
  } finally {
    errorLog.mockRestore();
  }
});

test("storage service errors and missing signed URLs retain the original 404 behavior", async () => {
  sign.mockResolvedValueOnce({ data: null, error: { name: "StorageServiceError", message: "storage unavailable" } });
  expect((await GET(request())).status).toBe(404);
  sign.mockResolvedValueOnce({ data: null, error: null });
  expect((await GET(request())).status).toBe(404);
});

test.each(["key=passport%2Fa.png&w=480", "key=content%2F..%2Fa.png&w=480", "key=content%2Fadmin%2Fa.svg&w=480", "key=content%2Fadmin%2Fa.png&w=999999", "key=content%2Fadmin%2Fa.png&w=0480"])("invalid keys and arbitrary widths never read DB/storage: %s", async (input) => {
  expect((await GET(request(input))).status).toBeGreaterThanOrEqual(400);
  expect(query).not.toHaveBeenCalled();
  expect(variant).not.toHaveBeenCalled();
  expect(sign).not.toHaveBeenCalled();
});

test("returns a private, bounded-size WebP variant without a signed URL redirect", async () => {
  const response = await GET(request("key=content%2Fadmin%2Fa.png&w=160"));
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("image/webp");
  expect(response.headers.get("cache-control")).toBe("private, max-age=300");
  expect(response.headers.has("location")).toBe(false);
  expect(variant).toHaveBeenCalledWith("content/admin/a.png", 160, expect.any(Function));
});

test("thumbnail/cache failure falls back to the original image instead of breaking its display", async () => {
  const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
  variant.mockRejectedValueOnce(new Error("Disk unavailable"));
  const response = await GET(request("key=content%2Fadmin%2Fa.png&w=160"));
  expect(response.status).toBe(307);
  expect(sign).toHaveBeenCalledTimes(1);
  expect(query).toHaveBeenCalledTimes(1);
  expect(response.headers.get("cache-control")).toBe("private, max-age=300");
  warning.mockRestore();
});
