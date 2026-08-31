import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "vitest";

const storageRoutes = [
  "src/app/api/content/upload/route.ts",
  "src/app/api/kyc/upload/route.ts",
  "src/app/api/promo/submit/route.ts",
  "src/app/api/content/image/route.ts",
  "src/app/api/kyc/image/route.ts",
  "src/app/api/promo/document/route.ts",
];

describe("Storage API timeout response contract", () => {
  test.each(storageRoutes)("%s はSupabase timeoutだけを504へ変換する", (route) => {
    const source = readFileSync(resolve(route), "utf8");

    expect(source).toContain("isSupabaseTimeoutError");
    expect(source).toContain("SUPABASE_TIMEOUT_USER_MESSAGE");
    expect(source).toMatch(/status:\s*504/);
  });
});
