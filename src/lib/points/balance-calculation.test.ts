import { describe, expect, test } from "vitest"

import {
  calculateAvailableBalance,
  calculateBalanceDetail,
  type BalanceEntry,
} from "@/lib/points/balance-calculation"

const day = (offset: number) =>
  new Date(Date.UTC(2026, 0, 1 + offset, 0, 0, 0))

function entry(
  id: string,
  pointsDelta: number,
  effectiveDay: number,
  expiresDay: number | null = null,
): BalanceEntry {
  return {
    id,
    entryType: pointsDelta >= 0 ? "grant" : "purchase",
    pointsDelta,
    effectiveAt: day(effectiveDay),
    expiresAt: expiresDay === null ? null : day(expiresDay),
    createdAt: day(effectiveDay),
  }
}

describe("calculateAvailableBalance", () => {
  test("未使用の期限切れクレジットを現在残高から除外する", () => {
    expect(
      calculateAvailableBalance(
        [entry("expired-credit", 100, 0, 5)],
        day(10),
      ),
    ).toBe(0)
  })

  test("有効期限が現在時刻と一致したクレジットを残高から除外する", () => {
    expect(
      calculateAvailableBalance(
        [entry("expires-now", 100, 0, 5)],
        day(5),
      ),
    ).toBe(0)
  })

  test("期限が近いクレジットから先に消費する", () => {
    const balance = calculateAvailableBalance(
      [
        entry("later-expiry", 100, 0, 20),
        entry("soon-expiry", 80, 1, 5),
        entry("purchase", -100, 2),
      ],
      day(10),
    )

    expect(balance).toBe(80)
  })

  test("消費済みクレジットの失効時に残高を二重で差し引かない", () => {
    const balance = calculateAvailableBalance(
      [
        entry("expiring-credit", 100, 0, 5),
        entry("purchase", -60, 1),
        entry("new-credit", 50, 6),
      ],
      day(10),
    )

    expect(balance).toBe(50)
  })

  test("未返済の52,294ポイントをdetailとsigned残高へ保持する", () => {
    const entries = [entry("unpaid-debt", -52_294, 0)]

    expect(calculateBalanceDetail(entries, day(1))).toMatchObject({ available: 0, debt: 52_294 })
    expect(calculateAvailableBalance(entries, day(1))).toBe(-52_294)
  })

  test("通常の正エントリはdebtを解消せず、期限切れ後にdebt全額が再表示される", () => {
    const entries: BalanceEntry[] = [
      entry("debt", -300, 0),
      { ...entry("grant", 60, 1, 2), entryType: "grant" },
      { ...entry("refund", 70, 1, 2), entryType: "refund" },
      { ...entry("bonus", 80, 1, 2), entryType: "grant_bonus" },
    ]

    expect(calculateBalanceDetail(entries, day(1))).toMatchObject({ available: 210, debt: 300 })
    expect(calculateAvailableBalance(entries, day(1))).toBe(-90)
    expect(calculateBalanceDetail(entries, day(2))).toMatchObject({ available: 0, debt: 300 })
    expect(calculateAvailableBalance(entries, day(2))).toBe(-300)
  })

  test.each([
    [40, { available: 0, debt: 60 }, -60],
    [100, { available: 0, debt: 0 }, 0],
    [130, { available: 30, debt: 0 }, 30],
  ])("正のadjust %iだけがdebtを先に解消する", (points, detail, signed) => {
    const adjustment: BalanceEntry = {
      ...entry("adjust", points, 1),
      entryType: "adjust",
    }
    const entries = [entry("debt", -100, 0), adjustment]

    expect(calculateBalanceDetail(entries, day(2))).toMatchObject(detail)
    expect(calculateAvailableBalance(entries, day(2))).toBe(signed)
  })

  test("負のadjustは通常のdebitとしてbucketを消費し不足をdebtにする", () => {
    const debit: BalanceEntry = {
      ...entry("negative-adjust", -75, 1),
      entryType: "adjust",
    }

    expect(calculateBalanceDetail([
      entry("credit", 50, 0),
      debit,
    ], day(2))).toMatchObject({ available: 0, debt: 25  })
  })

  test("旧データの明示的な失効行を期限判定と二重計上しない", () => {
    const legacyExpiration: BalanceEntry = {
      ...entry("legacy-expire", -40, 5),
      entryType: "expire",
    }

    const balance = calculateAvailableBalance(
      [
        entry("expiring-credit", 100, 0, 5),
        entry("purchase", -60, 1),
        legacyExpiration,
        entry("new-credit", 50, 6),
      ],
      day(10),
    )

    expect(balance).toBe(50)
  })

  test("増減ゼロの台帳行は残高へ影響しない", () => {
    const zeroEntry: BalanceEntry = {
      ...entry("zero-adjustment", 0, 1),
      entryType: "adjust",
    }

    expect(
      calculateAvailableBalance(
        [entry("credit", 75, 0), zeroEntry],
        day(2),
      ),
    ).toBe(75)
  })

  test("無期限クレジットより期限付きクレジットを先に消費する", () => {
    const balance = calculateAvailableBalance(
      [
        entry("never-expires", 100, 0),
        entry("expires-soon", 80, 1, 5),
        entry("purchase", -100, 2),
      ],
      day(10),
    )

    expect(balance).toBe(80)
  })

  test("future effective entryを除外し、expiresAtがnowより1ms後なら有効", () => {
    const now = day(5)
    const active: BalanceEntry = {
      ...entry("active-plus-one", 40, 0),
      expiresAt: new Date(now.getTime() + 1),
    }

    expect(calculateBalanceDetail([
      active,
      entry("future", 100, 6),
    ], now)).toMatchObject({ available: 40, debt: 0  })
  })

  test("effectiveAtとcreatedAtが同じ行はid昇順で処理する", () => {
    const grant = entry("a-grant", 100, 0)
    const purchase = entry("z-purchase", -100, 0)

    expect(calculateBalanceDetail([purchase, grant], day(1))).toMatchObject({ available: 0, debt: 0 })
  })

  test("effectiveAtが同じ行はcreatedAt昇順をidより優先する", () => {
    const earlyPurchase = {
      ...entry("z-purchase", -100, 0),
      createdAt: day(0),
    }
    const laterGrant = {
      ...entry("a-grant", 100, 0),
      createdAt: day(1),
    }

    expect(calculateBalanceDetail([laterGrant, earlyPurchase], day(2))).toMatchObject({ available: 100, debt: 100 })
  })

  test("canonical sortとbucket消費は入力配列・入力rowを変更しない", () => {
    const later = entry("later", -30, 1)
    const earlier = entry("earlier", 50, 0)
    const entries = [later, earlier]
    const snapshot = entries.map((item) => ({ ...item }))

    calculateBalanceDetail(entries, day(2))

    expect(entries).toEqual(snapshot)
    expect(entries[0]).toBe(later)
    expect(entries[1]).toBe(earlier)
  })

  test("由来ごとの内訳を返し、合計がavailableと一致する", () => {
    const promoCredit: BalanceEntry = {
      ...entry("promo", 300, 0),
      entryType: "point2_activate",
    }
    const normalCredit = entry("normal", 200, 1)
    const spend = entry("spend", -400, 2)

    const detail = calculateBalanceDetail([promoCredit, normalCredit, spend], day(3))

    expect(detail.available).toBe(100)
    expect(detail.availableByOrigin.promo + detail.availableByOrigin.normal).toBe(
      detail.available,
    )
  })

  test("プロモを使い切っても通常残高が塗り潰されない", () => {
    const promoCredit: BalanceEntry = {
      ...entry("promo", 100, 0),
      entryType: "point2_activate",
    }
    const normalCredit = entry("normal", 500, 1)
    const spend = entry("spend", -100, 2)

    const detail = calculateBalanceDetail([promoCredit, normalCredit, spend], day(3))

    expect(detail.available).toBe(500)
    expect(detail.availableByOrigin.normal).toBeGreaterThan(0)
  })
})
