import { describe, expect, test } from "vitest"
import { formatTournamentAmount } from "@/lib/news"

describe("formatTournamentAmount", () => {
  test("桁区切りの無い生値に区切りを入れる", () => {
    expect(formatTournamentAmount("55000")).toBe("55,000")
    expect(formatTournamentAmount("5000000000")).toBe("5,000,000,000")
  })

  test("通貨が無くても勝手に補わない", () => {
    expect(formatTournamentAmount("55000")).not.toMatch(/[A-Z]{3}/)
  })

  test("通貨や補足の表記はそのまま残す", () => {
    expect(formatTournamentAmount("PHP 55000")).toBe("PHP 55,000")
    expect(formatTournamentAmount("55000 PHP GTD")).toBe("55,000 PHP GTD")
  })

  test("整形済みの値は二重に区切らない", () => {
    expect(formatTournamentAmount("PHP 55,000")).toBe("PHP 55,000")
    expect(formatTournamentAmount("PHP 50,000,000 GTD")).toBe("PHP 50,000,000 GTD")
  })

  test("4桁以下と小数はそのまま（年号をカンマ区切りにしない）", () => {
    expect(formatTournamentAmount("500")).toBe("500")
    expect(formatTournamentAmount("1.5M")).toBe("1.5M")
    expect(formatTournamentAmount("5500")).toBe("5500")
    expect(formatTournamentAmount("2026 WSOP")).toBe("2026 WSOP")
    expect(formatTournamentAmount("2026 WSOP Main Event PHP 55000")).toBe("2026 WSOP Main Event PHP 55,000")
  })

  test("長い桁でも数値に丸めない", () => {
    expect(formatTournamentAmount("1234567890123")).toBe("1,234,567,890,123")
    expect(formatTournamentAmount("123456789012345678")).toBe("123,456,789,012,345,678")
  })

  test("null / 空文字はそのまま返す", () => {
    expect(formatTournamentAmount(null)).toBeNull()
    expect(formatTournamentAmount("")).toBe("")
  })
})
