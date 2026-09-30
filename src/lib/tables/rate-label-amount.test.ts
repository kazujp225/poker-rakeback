import { expect, test } from "vitest"
import { amountFromRateLabel } from "./rate-label-amount"

test("レート名の「/」の右側の数字を金額にする", () => {
  expect(amountFromRateLabel("25/50")).toBe(50)
  expect(amountFromRateLabel("50/100")).toBe(100)
  expect(amountFromRateLabel("1,000/2,000")).toBe(2000)
  expect(amountFromRateLabel("1/2 NL")).toBe(2)
  expect(amountFromRateLabel(" 100 / 200 ")).toBe(200)
})

test("数字だけのレート名は、その数字を金額にする", () => {
  expect(amountFromRateLabel("1000")).toBe(1000)
  expect(amountFromRateLabel(" 33,000 ")).toBe(33000)
  expect(amountFromRateLabel("0")).toBeNull()
  expect(amountFromRateLabel("1000 NL")).toBeNull()
})

test("数字が読めないレート名は金額を決めない", () => {
  expect(amountFromRateLabel("NL Hold'em")).toBeNull()
  expect(amountFromRateLabel("25/0")).toBeNull()
  expect(amountFromRateLabel("")).toBeNull()
})
