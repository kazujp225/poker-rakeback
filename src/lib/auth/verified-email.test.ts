import { beforeEach, expect, test, vi } from "vitest"
import { verifiedEmailForAuth } from "./verified-email"

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), getClaims: vi.fn() }))
vi.mock("@/lib/supabase-storage", () => ({ getSupabaseAdmin: () => ({ auth: mocks }) }))

beforeEach(() => {
  vi.resetAllMocks()
  mocks.getUser.mockResolvedValue({ data: { user: { id: "verified-user", email: " Member@Example.com ", email_confirmed_at: "2026-09-01" } }, error: null })
  mocks.getClaims.mockResolvedValue({ data: { claims: { sub: "verified-user", amr: [{ method: "otp" }] } }, error: null })
})

test.each(["otp", "magiclink", "recovery", "email/signup", "password"])("accepts verified email method %s and normalizes the address", async method => {
  mocks.getClaims.mockResolvedValue({ data: { claims: { sub: "verified-user", amr: [{ method }] } }, error: null })
  await expect(verifiedEmailForAuth("access-token")).resolves.toBe("member@example.com")
  expect(mocks.getUser).toHaveBeenCalledWith("access-token")
  expect(mocks.getClaims).toHaveBeenCalledWith("access-token")
})

test.each([
  { amr: [{ method: "oauth" }] }, { amr: [{ method: "oauth" }, { method: "otp" }] },
  { amr: [{ method: "token_refresh" }] }, { amr: [] }, { amr: undefined },
])("rejects unproven email ownership: $amr", async ({ amr }) => {
  mocks.getClaims.mockResolvedValue({ data: { claims: { sub: "verified-user", amr } }, error: null })
  await expect(verifiedEmailForAuth("access-token")).resolves.toBeNull()
})

test("accepts string AMR entries", async () => {
  mocks.getClaims.mockResolvedValue({ data: { claims: { sub: "verified-user", amr: ["otp"] } }, error: null })
  await expect(verifiedEmailForAuth("access-token")).resolves.toBe("member@example.com")
})

test.each([
  { data: null, error: new Error("invalid signature") },
  { data: { claims: { sub: "different-user", amr: ["otp"] } }, error: null },
])("rejects invalid claims or a different subject", async result => {
  mocks.getClaims.mockResolvedValue(result)
  await expect(verifiedEmailForAuth("access-token")).resolves.toBeNull()
})

test.each([
  { data: { user: null }, error: new Error("invalid user") },
  { data: { user: { id: "verified-user", email: "member@example.com", email_confirmed_at: null } }, error: null },
  { data: { user: { id: "verified-user", email: "", email_confirmed_at: "2026-09-01" } }, error: null },
])("rejects absent or unconfirmed users", async result => {
  mocks.getUser.mockResolvedValue(result)
  await expect(verifiedEmailForAuth("access-token")).resolves.toBeNull()
})
