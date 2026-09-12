import { beforeEach, describe, expect, test, vi } from "vitest"
import { ALL_FEATURES } from "@/lib/estimate/catalog"

const countMock = vi.hoisted(() => vi.fn())
const createMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/db", () => ({
  db: { estimateResponse: { count: countMock, create: createMock } },
}))

import { submitEstimate } from "@/lib/actions/estimate"

const input = { selections: { [ALL_FEATURES[0].id]: "need" as const } }

beforeEach(() => {
  vi.resetAllMocks()
  countMock.mockResolvedValue(0)
  createMock.mockResolvedValue({ id: "estimate-1" })
})

describe("submitEstimate rate limit", () => {
  test("直近15分の件数が上限未満なら受け付ける", async () => {
    await expect(submitEstimate(input)).resolves.toEqual({ success: true, data: { id: "estimate-1" } })
  })

  test("上限に達したら書き込まずに拒否する", async () => {
    countMock.mockResolvedValue(30)

    const result = await submitEstimate(input)

    expect(result.success).toBe(false)
    expect(createMock).not.toHaveBeenCalled()
  })

  test("15分ウィンドウで数える", async () => {
    await submitEstimate(input)

    expect(countMock).toHaveBeenCalledWith({ where: { createdAt: { gt: expect.any(Date) } } })
  })

  test("DB の内部エラー文言を画面へ出さずログに残す", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    createMock.mockRejectedValue(Object.assign(new Error('relation "EstimateResponse" does not exist'), { code: "42P01" }))

    await expect(submitEstimate(input)).resolves.toEqual({
      success: false,
      error: "保存に失敗しました。しばらく経ってからお試しください。",
    })
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })
})
