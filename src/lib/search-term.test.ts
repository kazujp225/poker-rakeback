import { expect, test } from "vitest"
import { escapeLikePattern, hasControlChars } from "@/lib/search-term"

test("LIKE のワイルドカードとエスケープ文字をリテラル化する", () => {
  expect(escapeLikePattern("50%_off\\x")).toBe("50\\%\\_off\\\\x")
  expect(escapeLikePattern("山田 taro")).toBe("山田 taro")
})

test("NUL などの制御文字を検出する", () => {
  expect(hasControlChars("a\u0000b")).toBe(true)
  expect(hasControlChars("a\u007fb")).toBe(true)
  expect(hasControlChars("山田 taro@example.com")).toBe(false)
})
