import { beforeEach, describe, expect, test, vi } from "vitest"

const countMock = vi.hoisted(() => vi.fn())
const createMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/db", () => ({
  db: { contactInquiry: { count: countMock, create: createMock } },
}))
vi.mock("@/lib/auth/require-role", () => ({
  requireAuth: vi.fn(),
  requireAdmin: vi.fn(),
  requireRole: vi.fn(),
  requireShopStaff: vi.fn(),
  requireShopContext: vi.fn(),
}))

import { submitContact } from "@/lib/actions/contact"

const input = {
  name: "山田",
  email: "user@example.com",
  message: "問い合わせの本文です。よろしくお願いします。",
}

beforeEach(() => {
  vi.resetAllMocks()
  countMock.mockResolvedValue(0)
  createMock.mockResolvedValue({ id: "inquiry-1" })
})

describe("submitContact rate limit", () => {
  test("直近15分の件数が上限未満なら受け付ける", async () => {
    await expect(submitContact(input)).resolves.toEqual({
      success: true,
      data: { id: "inquiry-1" },
    })
  })

  test("上限に達したら書き込まずに拒否する", async () => {
    countMock.mockResolvedValue(10)

    const result = await submitContact(input)

    expect(result.success).toBe(false)
    expect(createMock).not.toHaveBeenCalled()
  })

  test("メール単位・15分ウィンドウで数える", async () => {
    await submitContact(input)

    expect(countMock).toHaveBeenCalledWith({
      where: {
        email: "user@example.com",
        createdAt: { gt: expect.any(Date) },
      },
    })
  })
})
