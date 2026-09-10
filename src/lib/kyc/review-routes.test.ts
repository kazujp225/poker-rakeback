import { beforeEach, expect, test, vi } from "vitest";
const reviewMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/kyc/review", async importOriginal => ({ ...(await importOriginal<typeof import("./review")>()), reviewKyc: reviewMock }));
vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/supabase-storage", () => ({ removeStorageObjects: vi.fn() }));
vi.mock("@/lib/auth/require-role", () => ({ requireAdmin: vi.fn(async () => ({ id: "admin-1" })), AuthError: class extends Error {} }));
import { KycImageCleanupError } from "./review";
import { POST as approve } from "@/app/api/kyc/approve/route";
import { POST as reject } from "@/app/api/kyc/reject/route";

beforeEach(() => { vi.clearAllMocks(); });
for (const [name, handler] of [["承認", approve], ["却下", reject]] as const) {
  test(`${name}: 審査確定済みの削除失敗を再試行可能な503として返す`, async () => {
    reviewMock.mockRejectedValue(new KycImageCleanupError());
    const response = await handler(new Request("https://example.test/api/kyc", { method: "POST", body: JSON.stringify({ kycId: "kyc-1" }) }) as never);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: expect.stringContaining("審査結果は保存済み"), reviewCommitted: true });
  });
}
