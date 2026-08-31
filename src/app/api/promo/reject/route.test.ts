import { beforeEach, describe, expect, test, vi } from "vitest"

const requireAdminMock = vi.hoisted(() => vi.fn())
const updateManyMock = vi.hoisted(() => vi.fn())
const updateMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/auth/require-role", () => {
  class AuthError extends Error {
    constructor(message: string, public readonly statusCode = 401) {
      super(message)
      this.name = "AuthError"
    }
  }
  return { AuthError, requireAdmin: requireAdminMock }
})
vi.mock("@/lib/db", () => ({
  db: { promoApplication: { updateMany: updateManyMock, update: updateMock } },
}))

import { AuthError } from "@/lib/auth/require-role"
import { POST } from "@/app/api/promo/reject/route"

function request(body: unknown) {
  return new Request("https://example.test/api/promo/reject", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  requireAdminMock.mockResolvedValue({ id: "admin-1", role: "admin" })
  updateManyMock.mockResolvedValue({ count: 1 })
})

describe("POST /api/promo/reject", () => {
  test("live admin拒否は書込み前にstatusを維持する", async () => {
    requireAdminMock.mockRejectedValue(new AuthError("管理者アカウントが無効です", 403))

    const response = await POST(request({ applicationId: "application-1" }) as never)

    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({ error: "管理者アカウントが無効です" })
    expect(updateManyMock).not.toHaveBeenCalled()
    expect(updateMock).not.toHaveBeenCalled()
  })

  test("pending条件付きupdateManyで1件だけ却下する", async () => {
    const response = await POST(request({
      applicationId: "application-1",
      reason: "reason",
    }) as never)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ success: true })
    expect(updateManyMock).toHaveBeenCalledWith({
      where: { id: "application-1", adminStatus: "pending" },
      data: {
        adminStatus: "rejected",
        adminReviewedAt: expect.any(Date),
        adminReviewedByAdminId: "admin-1",
        adminRejectReason: "reason",
      },
    })
    expect(updateMock).not.toHaveBeenCalled()
  })

  test("already-processedまたはconcurrent loserは409で上書きしない", async () => {
    updateManyMock.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 })

    const [first, second] = await Promise.all([
      POST(request({ applicationId: "application-1" }) as never),
      POST(request({ applicationId: "application-1" }) as never),
    ])

    expect(first.status).toBe(200)
    expect(second.status).toBe(409)
    expect(await second.json()).toEqual({ error: "この申込はすでに処理されています" })
    expect(updateMock).not.toHaveBeenCalled()
  })

  test("database detailを500 responseへ露出しない", async () => {
    updateManyMock.mockRejectedValue(new Error("private database detail"))

    const response = await POST(request({ applicationId: "application-1" }) as never)

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: "却下処理に失敗しました" })
  })
})
