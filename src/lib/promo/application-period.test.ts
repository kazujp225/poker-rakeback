import { describe, expect, test } from "vitest"
import {
  PROMO_APPLICATION_APPROVED_STATUSES,
  isPromoApplicationPeriodOver,
  promoApplicationToday,
  visitCountryToday,
} from "./application-period"

describe("isPromoApplicationPeriodOver", () => {
  const today = "2026-10-19"

  test("承認済みで訪問期間の最終日が昨日以前なら期間終了", () => {
    expect(isPromoApplicationPeriodOver({ adminStatus: "approved", visitEndDate: "2026-10-12" }, today)).toBe(true)
    expect(isPromoApplicationPeriodOver({ adminStatus: "approved", visitEndDate: "2026-10-18" }, today)).toBe(true)
  })

  test("最終日当日と、それ以降はまだ期間中", () => {
    expect(isPromoApplicationPeriodOver({ adminStatus: "approved", visitEndDate: "2026-10-19" }, today)).toBe(false)
    expect(isPromoApplicationPeriodOver({ adminStatus: "approved", visitEndDate: "2026-11-01" }, today)).toBe(false)
  })

  test("審査中・却下・状態なしは日付に関わらず期間終了扱いにしない", () => {
    for (const adminStatus of ["pending", "rejected", null]) {
      expect(isPromoApplicationPeriodOver({ adminStatus, visitEndDate: "2026-01-01" }, today)).toBe(false)
    }
  })
})

test("promoApplicationToday は UTC の YYYY-MM-DD を返す（訪問期間の比較には visitCountryToday を使う）", () => {
  expect(promoApplicationToday(new Date("2026-10-18T23:30:00.000Z"))).toBe("2026-10-18")
  expect(promoApplicationToday(new Date("2026-10-19T00:00:00.000Z"))).toBe("2026-10-19")
})

test("履歴・集計では ended を承認済みと同じに数える", () => {
  expect(PROMO_APPLICATION_APPROVED_STATUSES).toEqual(["approved", "ended"])
})

describe("visitCountryToday", () => {
  test("15:00-16:00 UTC は日本では翌日、マニラではまだ当日", () => {
    const now = new Date("2026-11-01T15:30:00.000Z")
    expect(visitCountryToday("Asia/Manila", now)).toBe("2026-11-01")
    expect(visitCountryToday("Asia/Tokyo", now)).toBe("2026-11-02")
    expect(visitCountryToday("Asia/Manila", now.getTime())).toBe("2026-11-01")
  })

  test("16:00 UTC を過ぎればマニラも翌日", () => {
    expect(visitCountryToday("Asia/Manila", new Date("2026-11-01T16:00:00.000Z"))).toBe("2026-11-02")
  })

  test("タイムゾーン未設定は日本時間にフォールバックする", () => {
    const now = new Date("2026-11-01T15:30:00.000Z")
    expect(visitCountryToday(null, now)).toBe("2026-11-02")
    expect(visitCountryToday(undefined, now)).toBe("2026-11-02")
    expect(visitCountryToday("", now)).toBe("2026-11-02")
  })

  test("訪問国の今日で期間終了を判定する", () => {
    const now = new Date("2026-11-01T15:30:00.000Z")
    const application = { adminStatus: "approved", visitEndDate: "2026-11-01" }
    expect(isPromoApplicationPeriodOver(application, visitCountryToday("Asia/Manila", now))).toBe(false)
    expect(isPromoApplicationPeriodOver(application, visitCountryToday("Asia/Tokyo", now))).toBe(true)
  })
})
