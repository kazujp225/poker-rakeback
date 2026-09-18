import { describe, expect, test } from "vitest"

import { normalizeNumberInput } from "./input"

function numberInput(value: string, type = "number") {
  return { type, value }
}

describe("normalizeNumberInput", () => {
  test.each([
    ["05", "5"],
    ["007", "7"],
    ["00", "0"],
    ["-05", "-5"],
    ["010.5", "10.5"],
  ])("先頭の余分な 0 を消す: %s → %s", (before, after) => {
    const input = numberInput(before)
    normalizeNumberInput(input)
    expect(input.value).toBe(after)
  })

  test.each(["0", "0.5", "-0", "", "120"])("正規化不要な値は変えない: %s", (value) => {
    const input = numberInput(value)
    normalizeNumberInput(input)
    expect(input.value).toBe(value)
  })

  test("数値以外の入力（受付コードなど）は先頭の 0 を残す", () => {
    const input = numberInput("0012", "text")
    normalizeNumberInput(input)
    expect(input.value).toBe("0012")
  })
})
