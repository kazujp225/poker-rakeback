import { describe, expect, test } from "vitest"

import { formatLedgerNoteForDisplay } from "./ledger-note"

describe("formatLedgerNoteForDisplay", () => {
  test("達成報酬の識別子行を消して説明文だけを残す", () => {
    const note =
      "[application:cmtczfj2e000229oaokb9gm6g] [reward:milestone:12000] [session:cmtfqm9fl001229oa0rslwrv9]\n" +
      "プロモーション「Newport World Resorts」達成報酬: 200時間到達"
    expect(formatLedgerNoteForDisplay(note)).toBe(
      "プロモーション「Newport World Resorts」達成報酬: 200時間到達",
    )
  })

  test("末尾の監査行（再計算・操作者）も表示しない", () => {
    const note = "会員限定特典「PrimePoker」の稼働ポイント\n[system-recalc:abc] [actor:admin-1]"
    expect(formatLedgerNoteForDisplay(note)).toBe("会員限定特典「PrimePoker」の稼働ポイント")
  })

  test("文中の識別子だけを消し、手入力の角括弧は残す", () => {
    expect(formatLedgerNoteForDisplay("[重要] 調整 [session:s1] 分")).toBe("[重要] 調整 分")
  })

  test.each([null, undefined, "", "[session:s1]", "  \n "])("表示する文がなければ - を返す: %j", (note) => {
    expect(formatLedgerNoteForDisplay(note)).toBe("-")
  })
})
