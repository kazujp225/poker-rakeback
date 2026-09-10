import { afterEach, beforeEach, expect, test, vi } from "vitest";
const remove = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase-storage", () => ({ removeStorageObjects: remove }));
import { uploadWithCleanup } from "./upload-with-cleanup";

const key = "qa-player/new-unpublished-image.png";
beforeEach(() => { remove.mockReset().mockResolvedValue(true); });
afterEach(() => { vi.restoreAllMocks(); });

test("successful upload is returned untouched without cleanup", async () => {
  const result = { data: { path: key }, error: null };
  expect(await uploadWithCleanup(key, async () => result)).toBe(result);
  expect(remove).not.toHaveBeenCalled();
});

test.each([
  { statusCode: "409" },
  { status: 400, statusCode: "Duplicate" },
  { status: 403, statusCode: "AccessDenied" },
])("a thrown definitive rejection preserves the existing key: %j", async error => {
  await expect(uploadWithCleanup(key, async () => { throw error; })).rejects.toBe(error);
  expect(remove).not.toHaveBeenCalled();
});

for (const error of [
  new TypeError("connection interrupted"),
  { name: "SupabaseTimeoutError", code: "SUPABASE_REQUEST_TIMEOUT" },
  { status: 408, statusCode: "RequestTimeout" },
  { status: 504, statusCode: "GatewayTimeout" },
]) {
  for (const throws of [false, true]) {
    test("uncertain upload cleans its key and preserves " + JSON.stringify(error) + (throws ? " throw" : " result"), async () => {
      const result = { data: null, error };
      const operation = uploadWithCleanup(key, async () => { if (throws) throw error; return result; });
      if (throws) await expect(operation).rejects.toBe(error);
      else expect(await operation).toBe(result);
      expect(remove).toHaveBeenCalledExactlyOnceWith([key]);
    });
  }
}

for (const throws of [false, true]) {
  test("cleanup rejection does not replace the upload " + (throws ? "exception" : "result"), async () => {
    const error = new Error("original upload error");
    remove.mockRejectedValue(new Error("cleanup unavailable"));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = { error };
    const operation = uploadWithCleanup(key, async () => { if (throws) throw error; return result; });
    if (throws) await expect(operation).rejects.toBe(error);
    else expect(await operation).toBe(result);
    expect(log).toHaveBeenCalledExactlyOnceWith("[uploads] unconfirmed upload cleanup requires reconciliation");
  });
}

test("a cleanup failure result keeps the original upload error", async () => {
  remove.mockResolvedValue(false);
  const result = { error: new Error("upload failed") };
  expect(await uploadWithCleanup(key, async () => result)).toBe(result);
  expect(remove).toHaveBeenCalledExactlyOnceWith([key]);
});
