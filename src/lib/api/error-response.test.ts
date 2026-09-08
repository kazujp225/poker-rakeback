import { afterEach, describe, expect, test, vi } from "vitest"
import { apiErrorResponse } from "@/lib/api/error-response"

class AuthError extends Error {
  name = "AuthError"
  constructor(message: string, public statusCode: number) {
    super(message)
  }
}

afterEach(() => vi.restoreAllMocks())

describe("apiErrorResponse", () => {
  test("AuthErrorのstatusCodeをそのまま返す", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    const unauthorized = apiErrorResponse("api/test", new AuthError("x", 401))
    const forbidden = apiErrorResponse("api/test", new AuthError("x", 403))

    expect(unauthorized.status).toBe(401)
    expect(forbidden.status).toBe(403)
    expect(await unauthorized.json()).toEqual({ error: "ログインが必要です" })
    expect(await forbidden.json()).toEqual({ error: "この操作を行う権限がありません" })
    expect(spy).not.toHaveBeenCalled()
  })

  test("それ以外は500でログを出す", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})

    const error = new Error("db down")
    const response = apiErrorResponse("api/test", error)

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: "データの取得に失敗しました" })
    expect(spy).toHaveBeenCalledExactlyOnceWith("[api/test]", error)
  })

  test("空配列を200で返さない", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const response = apiErrorResponse("api/test", new Error("x"))
    const body = await response.json()

    expect(Array.isArray(body)).toBe(false)
    expect(response.status).not.toBe(200)
  })
})
