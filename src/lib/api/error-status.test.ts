import { describe, expect, test } from "vitest"
import { apiErrorStatus } from "@/lib/api/error-status"
import { dashboardApiErrorStatus } from "@/lib/admin/dashboard-data"

describe("API error status contract", () => {
  test("keeps the dashboard export compatible", () => {
    expect(dashboardApiErrorStatus).toBe(apiErrorStatus)
  })

  test.each([401, 403] as const)("accepts a structural AuthError with status %s", (statusCode) => {
    expect(apiErrorStatus({ name: "AuthError", statusCode })).toBe(statusCode)
    expect(apiErrorStatus(Object.create({ name: "AuthError", statusCode }))).toBe(statusCode)
  })

  test.each([
    null,
    undefined,
    "AuthError",
    401,
    new Error("private database details"),
    { name: "AuthError" },
    { statusCode: 401 },
    { name: "Error", statusCode: 403 },
    { name: "AuthError", statusCode: "401" },
    { name: "AuthError", statusCode: 418 },
  ])("keeps unknown or malformed errors private: %j", (error) => {
    expect(apiErrorStatus(error)).toBe(500)
  })
})
