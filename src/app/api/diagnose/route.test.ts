import { afterEach, beforeEach, expect, test, vi } from "vitest"

const auth = vi.hoisted(() => vi.fn())
const adminCount = vi.hoisted(() => vi.fn())
const availabilityCount = vi.hoisted(() => vi.fn())
vi.mock("@/lib/auth/require-role", () => ({ requireAdmin: auth }))
vi.mock("@/lib/db", () => ({ db: { admin: { count: adminCount }, playerAvailability: { count: availabilityCount } } }))
import { GET } from "./route"

beforeEach(() => {
  vi.resetAllMocks()
  auth.mockResolvedValue({ id: "admin", role: "admin" })
  adminCount.mockResolvedValue(2)
  availabilityCount.mockResolvedValue(3)
})
afterEach(() => vi.unstubAllEnvs())

test.each([401, 403, 500])("認証の%sを維持しDBには触れない", async status => {
  auth.mockRejectedValue(status === 500 ? new Error("private connection detail") : Object.assign(new Error("private reason"), { name: "AuthError", statusCode: status }))
  const response = await GET()
  expect(response.status).toBe(status)
  expect(await response.text()).not.toContain("private")
  expect(adminCount).not.toHaveBeenCalled()
  expect(availabilityCount).not.toHaveBeenCalled()
})

test.each([
  "postgresql://user:private:password@db.example/db?password=private-query#private-fragment",
  "postgresql://user:private%40%3Apassword@db.example/db",
  "host=db.example user=user password=private-password",
  "private-invalid-url",
])( "接続設定の形式にかかわらず認証情報を返さない: %s", async connection => {
  vi.stubEnv("DATABASE_URL", connection)
  const response = await GET()
  expect(response.status).toBe(200)
  expect(response.headers.get("cache-control")).toContain("no-store")
  const body = await response.json()
  expect(JSON.stringify(body)).not.toContain("private")
  expect(body).toMatchObject({ DATABASE_URL_SET: true, DB_CONNECTION: "SUCCESS", ADMIN_COUNT: 2, AVAILABILITY_COUNT: 3 })
})

test("DB障害を正常な200として返さず、応答にもログにも秘密を出さない", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {})
  adminCount.mockRejectedValue(new Error("private database URL/password"))
  const response = await GET()
  expect(response.status).toBe(503)
  expect(await response.text()).not.toContain("private")
  expect(JSON.stringify(log.mock.calls)).not.toContain("private")
  log.mockRestore()
})
