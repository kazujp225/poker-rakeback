import { describe, expect, test } from "vitest"
import {
  LINK_CODE_ALPHABET,
  LINK_CODE_LENGTH,
  formatLinkCode,
  generateLinkCode,
  hashLinkCode,
  normalizeLinkCode,
} from "./link-code"

describe("紐づけ用の確認コード", () => {
  test("見間違えやすい文字を含まない8文字を発行する", () => {
    for (const confusing of ["0", "O", "1", "I", "L"]) {
      expect(LINK_CODE_ALPHABET).not.toContain(confusing)
    }
    const codes = new Set<string>()
    for (let index = 0; index < 200; index += 1) {
      const code = generateLinkCode()
      expect(code).toHaveLength(LINK_CODE_LENGTH)
      expect([...code].every((char) => LINK_CODE_ALPHABET.includes(char))).toBe(true)
      codes.add(code)
    }
    expect(codes.size).toBe(200)
  })

  test("画面表示の区切り・空白・小文字で入力されても同じコードとして読む", () => {
    expect(formatLinkCode("ABCD2345")).toBe("ABCD-2345")
    expect(normalizeLinkCode("ABCD-2345")).toBe("ABCD2345")
    expect(normalizeLinkCode(" abcd 2345 ")).toBe("ABCD2345")
  })

  test("形式が合わない入力はコードとして扱わない", () => {
    for (const value of ["", "ABCD234", "ABCD23456", "ABCD234O", "ABCD-234!", "A".repeat(33), 12345678, null, undefined]) {
      expect(normalizeLinkCode(value)).toBeNull()
    }
  })

  test("保存用のハッシュは生のコードを含まず、同じコードなら一致する", () => {
    const hash = hashLinkCode("ABCD2345")
    expect(hash).toMatch(/^[a-f0-9]{64}$/)
    expect(hash).not.toContain("ABCD2345")
    expect(hashLinkCode("ABCD2345")).toBe(hash)
    expect(hashLinkCode("ABCD2346")).not.toBe(hash)
  })
})
