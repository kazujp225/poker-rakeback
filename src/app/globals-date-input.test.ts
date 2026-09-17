import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, test } from "vitest"

// iOS Safari の日付・時刻入力は既定の見た目のままだと width:100% を無視し、
// スマホでフォームの枠からはみ出す（管理者のセッション編集、訪問予定、店舗の稼働履歴など）。
const css = readFileSync(resolve(__dirname, "globals.css"), "utf8")
const DATE_TYPES = ["date", "datetime-local", "time", "month"]

function blockFor(selectorStart: number) {
  const open = css.indexOf("{", selectorStart)
  return css.slice(open, css.indexOf("}", open))
}

describe("globals.css の日付・時刻入力", () => {
  test("全ブラウザで親の幅を超えない", () => {
    const start = css.indexOf('input[type="date"],\ninput[type="datetime-local"]')
    expect(start).toBeGreaterThanOrEqual(0)
    const selector = css.slice(start, css.indexOf("{", start))
    for (const type of DATE_TYPES) expect(selector).toContain(`input[type="${type}"]`)
    const block = blockFor(start)
    expect(block).toContain("min-width: 0")
    expect(block).toContain("max-width: 100%")
  })

  test("iOS だけ既定の見た目を外し、値を左寄せにする", () => {
    const start = css.indexOf("@supports (-webkit-touch-callout: none)")
    expect(start).toBeGreaterThanOrEqual(0)
    const scoped = css.slice(start, css.indexOf("\n}\n", start))
    for (const type of DATE_TYPES) expect(scoped).toContain(`input[type="${type}"]`)
    expect(scoped).toContain("-webkit-appearance: none")
    expect(scoped).toContain("appearance: none")
    expect(scoped).toMatch(/::-webkit-date-and-time-value\s*\{\s*text-align: left;/)
  })
})
