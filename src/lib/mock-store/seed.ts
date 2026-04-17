import type { MockState } from "./types";

// 初期シードデータ。モック用にリアルっぽい量を用意。
// IDは固定文字列でURLブックマーク可能にする。

const now = new Date();
const iso = (d: Date) => d.toISOString();
const daysAgo = (n: number) => new Date(now.getTime() - n * 24 * 3600 * 1000);
const daysFromNow = (n: number) => new Date(now.getTime() + n * 24 * 3600 * 1000);

export function buildSeed(): MockState {
  return {
    countries: [
      { id: "c-jp", code: "JP", name: "日本", timezone: "Asia/Tokyo", currencyCode: "JPY", status: "active" },
      { id: "c-ph", code: "PH", name: "フィリピン", timezone: "Asia/Manila", currencyCode: "PHP", status: "active" },
      { id: "c-kr", code: "KR", name: "韓国", timezone: "Asia/Seoul", currencyCode: "KRW", status: "active" },
      { id: "c-tw", code: "TW", name: "台湾", timezone: "Asia/Taipei", currencyCode: "TWD", status: "active" },
      { id: "c-cn", code: "CN", name: "中国", timezone: "Asia/Shanghai", currencyCode: "CNY", status: "active" },
      { id: "c-vn", code: "VN", name: "ベトナム", timezone: "Asia/Ho_Chi_Minh", currencyCode: "VND", status: "active" },
    ],
    rooms: [
      { id: "r-ph-1", countryId: "c-ph", name: "Metro Card Club", address: "Makati, Manila", status: "active" },
      { id: "r-ph-2", countryId: "c-ph", name: "Solaire Poker Room", address: "Parañaque, Manila", status: "active" },
      { id: "r-ph-3", countryId: "c-ph", name: "Resorts World Manila", address: "Pasay, Manila", status: "active" },
      { id: "r-jp-1", countryId: "c-jp", name: "GGポーカー東京 (仮)", address: "東京", status: "active" },
      { id: "r-kr-1", countryId: "c-kr", name: "Paradise Casino Walkerhill", address: "Seoul", status: "active" },
    ],
    tables: [
      { id: "t-ph1-1", roomId: "r-ph-1", name: "Table 1", seatCount: 9, sortOrder: 1, status: "active" },
      { id: "t-ph1-2", roomId: "r-ph-1", name: "Table 2", seatCount: 9, sortOrder: 2, status: "active" },
      { id: "t-ph1-3", roomId: "r-ph-1", name: "Table 3", seatCount: 9, sortOrder: 3, status: "active" },
      { id: "t-ph2-1", roomId: "r-ph-2", name: "Table A", seatCount: 9, sortOrder: 1, status: "active" },
      { id: "t-ph2-2", roomId: "r-ph-2", name: "Table B", seatCount: 9, sortOrder: 2, status: "active" },
      { id: "t-ph3-1", roomId: "r-ph-3", name: "Table 01", seatCount: 9, sortOrder: 1, status: "active" },
      { id: "t-jp1-1", roomId: "r-jp-1", name: "卓1", seatCount: 9, sortOrder: 1, status: "active" },
      { id: "t-kr1-1", roomId: "r-kr-1", name: "Table 1", seatCount: 9, sortOrder: 1, status: "active" },
    ],
    players: [
      {
        id: "p-taro",
        email: "taro@example.com",
        realNameAlpha: "TARO YAMADA",
        screenName: "taro_poker",
        phone: "090-1234-5678",
        status: "active",
        registrationStage: "tier3",
        lastActiveAt: iso(daysAgo(1)),
        createdAt: iso(daysAgo(60)),
      },
      {
        id: "p-hanako",
        email: "hanako@example.com",
        realNameAlpha: "HANAKO SATO",
        screenName: "hanako_aces",
        status: "active",
        registrationStage: "tier2_approved",
        createdAt: iso(daysAgo(30)),
      },
      {
        id: "p-kenta",
        email: "kenta@example.com",
        realNameAlpha: "KENTA SUZUKI",
        screenName: "kenta_bluff",
        status: "active",
        registrationStage: "tier2_applied",
        createdAt: iso(daysAgo(10)),
      },
      {
        id: "p-newbie",
        email: "newbie@example.com",
        realNameAlpha: "ICHIRO TANAKA",
        screenName: "new_player",
        status: "active",
        registrationStage: "tier1",
        createdAt: iso(daysAgo(2)),
      },
    ],
    admins: [
      { id: "a-admin", email: "admin@example.com", name: "管理者 一郎", status: "active", createdAt: iso(daysAgo(90)) },
    ],
    shopStaffs: [
      { id: "s-ph1-staff", email: "staff@metrocard.ph", name: "Juan (Metro)", roomId: "r-ph-1", mustChangePassword: false, status: "active", createdAt: iso(daysAgo(60)) },
      { id: "s-ph2-staff", email: "staff@solaire.ph", name: "Maria (Solaire)", roomId: "r-ph-2", mustChangePassword: false, status: "active", createdAt: iso(daysAgo(60)) },
      { id: "s-ph3-staff", email: "staff@rwm.ph", name: "Pedro (RWM)", roomId: "r-ph-3", mustChangePassword: true, status: "active", createdAt: iso(daysAgo(5)) },
    ],
    promoApplications: [
      {
        id: "pa-taro-1",
        playerId: "p-taro",
        countryId: "c-ph",
        passportImageKey: "mock/passport/taro.jpg",
        flightTicketImageKey: "mock/flight/taro.jpg",
        visitStartDate: iso(daysAgo(15)).slice(0, 10),
        visitEndDate: iso(daysAgo(5)).slice(0, 10),
        adminStatus: "approved",
        adminReviewedAt: iso(daysAgo(20)),
        adminReviewedByAdminId: "a-admin",
        createdAt: iso(daysAgo(25)),
      },
      {
        id: "pa-hanako-1",
        playerId: "p-hanako",
        countryId: "c-ph",
        passportImageKey: "mock/passport/hanako.jpg",
        flightTicketImageKey: "mock/flight/hanako.jpg",
        visitStartDate: iso(daysFromNow(7)).slice(0, 10),
        visitEndDate: iso(daysFromNow(14)).slice(0, 10),
        adminStatus: "approved",
        adminReviewedAt: iso(daysAgo(3)),
        adminReviewedByAdminId: "a-admin",
        createdAt: iso(daysAgo(5)),
      },
      {
        id: "pa-kenta-1",
        playerId: "p-kenta",
        countryId: "c-ph",
        passportImageKey: "mock/passport/kenta.jpg",
        flightTicketImageKey: "mock/flight/kenta.jpg",
        visitStartDate: iso(daysFromNow(14)).slice(0, 10),
        visitEndDate: iso(daysFromNow(21)).slice(0, 10),
        adminStatus: "pending",
        createdAt: iso(daysAgo(2)),
      },
    ],
    shopApprovals: [
      // taroは過去申込、承認済
      { id: "sa-1", promoApplicationId: "pa-taro-1", roomId: "r-ph-1", shopStatus: "approved", shopReviewedAt: iso(daysAgo(19)), shopReviewedByStaffId: "s-ph1-staff", createdAt: iso(daysAgo(20)) },
      { id: "sa-2", promoApplicationId: "pa-taro-1", roomId: "r-ph-2", shopStatus: "approved", shopReviewedAt: iso(daysAgo(19)), shopReviewedByStaffId: "s-ph2-staff", createdAt: iso(daysAgo(20)) },
      { id: "sa-3", promoApplicationId: "pa-taro-1", roomId: "r-ph-3", shopStatus: "rejected", rejectReason: "満席予約のため", shopReviewedAt: iso(daysAgo(18)), shopReviewedByStaffId: "s-ph3-staff", createdAt: iso(daysAgo(20)) },
      // hanako: 1件承認済 + 2件pending
      { id: "sa-4", promoApplicationId: "pa-hanako-1", roomId: "r-ph-1", shopStatus: "approved", shopReviewedAt: iso(daysAgo(2)), shopReviewedByStaffId: "s-ph1-staff", createdAt: iso(daysAgo(3)) },
      { id: "sa-5", promoApplicationId: "pa-hanako-1", roomId: "r-ph-2", shopStatus: "pending", createdAt: iso(daysAgo(3)) },
      { id: "sa-6", promoApplicationId: "pa-hanako-1", roomId: "r-ph-3", shopStatus: "pending", createdAt: iso(daysAgo(3)) },
    ],
    playerCards: [
      { id: "pc-taro-ph1", playerId: "p-taro", roomId: "r-ph-1", cardNumber: "12345678", registeredByActorType: "player", registeredByActorId: "p-taro", createdAt: iso(daysAgo(14)) },
      { id: "pc-taro-ph2", playerId: "p-taro", roomId: "r-ph-2", cardNumber: "87654321", registeredByActorType: "shop_staff", registeredByActorId: "s-ph2-staff", createdAt: iso(daysAgo(13)) },
    ],
    availabilities: [
      { id: "av-1", playerId: "p-hanako", countryId: "c-ph", startDate: iso(daysFromNow(7)).slice(0, 10), endDate: iso(daysFromNow(14)).slice(0, 10), timeSlot: "evening", createdAt: iso(daysAgo(4)) },
      { id: "av-2", playerId: "p-hanako", countryId: "c-ph", startDate: iso(daysFromNow(7)).slice(0, 10), endDate: iso(daysFromNow(14)).slice(0, 10), timeSlot: "night", createdAt: iso(daysAgo(4)) },
    ],
    sessions: [
      // taroの過去セッション1
      {
        id: "ses-taro-1",
        playerId: "p-taro",
        roomId: "r-ph-1",
        status: "completed",
        startedAt: iso(daysAgo(10)),
        endedAt: iso(new Date(daysAgo(10).getTime() + 4 * 3600 * 1000)),
        totalPlayMinutes: 215,
        totalBreakMinutes: 25,
        currentTableId: "t-ph1-1",
        currentRateLabel: "1/2 NL",
        currentRateAmountMinor: 200,
        currentCurrencyCode: "PHP",
        currentSeatNo: 3,
        createdAt: iso(daysAgo(10)),
      },
      // taroの現在アクティブセッション（デモ用: 2時間前開始）
      {
        id: "ses-taro-active",
        playerId: "p-taro",
        roomId: "r-ph-1",
        status: "active",
        startedAt: iso(new Date(now.getTime() - 2 * 3600 * 1000)),
        currentTableId: "t-ph1-2",
        currentRateLabel: "2/5 NL",
        currentRateAmountMinor: 500,
        currentCurrencyCode: "PHP",
        currentSeatNo: 5,
        createdAt: iso(new Date(now.getTime() - 2 * 3600 * 1000)),
      },
      // hanakoの未来セッション（デモ用: 別プレイヤーが別卓でアクティブ）
      {
        id: "ses-hanako-active",
        playerId: "p-hanako",
        roomId: "r-ph-1",
        status: "on_break",
        startedAt: iso(new Date(now.getTime() - 1 * 3600 * 1000)),
        currentTableId: "t-ph1-1",
        currentRateLabel: "1/2 NL",
        currentRateAmountMinor: 200,
        currentCurrencyCode: "PHP",
        currentSeatNo: 2,
        createdAt: iso(new Date(now.getTime() - 1 * 3600 * 1000)),
      },
    ],
    sessionEvents: [
      { id: "se-1", sessionId: "ses-taro-1", eventType: "start", occurredAt: iso(daysAgo(10)), tableId: "t-ph1-1", rateLabel: "1/2 NL", rateAmountMinor: 200, currencyCode: "PHP", seatNo: 3, performedByActorType: "player", performedByActorId: "p-taro" },
      { id: "se-2", sessionId: "ses-taro-1", eventType: "break", occurredAt: iso(new Date(daysAgo(10).getTime() + 2 * 3600 * 1000)), performedByActorType: "player", performedByActorId: "p-taro" },
      { id: "se-3", sessionId: "ses-taro-1", eventType: "resume", occurredAt: iso(new Date(daysAgo(10).getTime() + 2.4 * 3600 * 1000)), performedByActorType: "player", performedByActorId: "p-taro" },
      { id: "se-4", sessionId: "ses-taro-1", eventType: "end", occurredAt: iso(new Date(daysAgo(10).getTime() + 4 * 3600 * 1000)), performedByActorType: "player", performedByActorId: "p-taro" },
      { id: "se-5", sessionId: "ses-taro-active", eventType: "start", occurredAt: iso(new Date(now.getTime() - 2 * 3600 * 1000)), tableId: "t-ph1-2", rateLabel: "2/5 NL", rateAmountMinor: 500, currencyCode: "PHP", seatNo: 5, performedByActorType: "player", performedByActorId: "p-taro" },
      { id: "se-6", sessionId: "ses-hanako-active", eventType: "start", occurredAt: iso(new Date(now.getTime() - 1 * 3600 * 1000)), tableId: "t-ph1-1", rateLabel: "1/2 NL", rateAmountMinor: 200, currencyCode: "PHP", seatNo: 2, performedByActorType: "player", performedByActorId: "p-hanako" },
      { id: "se-7", sessionId: "ses-hanako-active", eventType: "break", occurredAt: iso(new Date(now.getTime() - 10 * 60 * 1000)), performedByActorType: "player", performedByActorId: "p-hanako" },
    ],
    exchangeRates: [
      { id: "er-ph", countryId: "c-ph", currencyCode: "PHP", pointsPerCurrencyUnit: 1.5, effectiveFrom: iso(daysAgo(30)), createdByAdminId: "a-admin", createdAt: iso(daysAgo(30)) },
      { id: "er-kr", countryId: "c-kr", currencyCode: "KRW", pointsPerCurrencyUnit: 0.08, effectiveFrom: iso(daysAgo(30)), createdByAdminId: "a-admin", createdAt: iso(daysAgo(30)) },
      { id: "er-jp", countryId: "c-jp", currencyCode: "JPY", pointsPerCurrencyUnit: 1, effectiveFrom: iso(daysAgo(30)), createdByAdminId: "a-admin", createdAt: iso(daysAgo(30)) },
    ],
    campaigns: [
      { id: "cp-1", name: "基本キャンペーン", description: "通常稼働に対する標準付与", startDate: iso(daysAgo(60)).slice(0, 10), endDate: iso(daysFromNow(300)).slice(0, 10), status: "active", createdAt: iso(daysAgo(60)) },
      { id: "cp-2", name: "春キャンペーン 2026", description: "春期限定の達成ボーナス", startDate: iso(daysAgo(10)).slice(0, 10), endDate: iso(daysFromNow(60)).slice(0, 10), status: "active", createdAt: iso(daysAgo(10)) },
    ],
    pointRules: [
      { id: "pr-1", campaignId: "cp-1", type: "continuous", params: { minutesPerPoint: 6, pointsPerUnit: 1 }, status: "active", createdAt: iso(daysAgo(60)) },
      { id: "pr-2", campaignId: "cp-2", type: "achievement", targetRateLabel: "2/5 NL", params: { thresholdMinutes: 600, bonusPoints: 500 }, status: "active", createdAt: iso(daysAgo(10)) },
    ],
    ledger: [
      { id: "le-1", playerId: "p-taro", entryType: "grant", pointsDelta: 1200, balanceAfter: 1200, relatedSessionId: "ses-taro-1", relatedRuleId: "pr-1", status: "applied", approvedByActorType: "shop_staff", approvedByActorId: "s-ph1-staff", approvedAt: iso(daysAgo(9)), effectiveAt: iso(daysAgo(9)), expiresAt: iso(daysFromNow(356)), sourceCurrencyCode: "PHP", sourceAmountMinor: 800, appliedExchangeRate: 1.5, createdAt: iso(daysAgo(9)) },
      { id: "le-2", playerId: "p-taro", entryType: "grant", pointsDelta: 300, balanceAfter: 1500, relatedRuleId: "pr-1", status: "pending", effectiveAt: iso(daysAgo(1)), createdAt: iso(daysAgo(1)) },
    ],
    exchangeMenus: [
      { id: "em-1", name: "ホテル・デラックスルーム 1泊", description: "Solaire系列のデラックスルーム 1泊", pricePoints: 30000, category: "lodging", status: "active", sortOrder: 1, updatedAt: iso(daysAgo(30)) },
      { id: "em-2", name: "ホテル・スタンダードルーム 1泊", description: "マニラ市内のスタンダードホテル 1泊", pricePoints: 15000, category: "lodging", status: "active", sortOrder: 2, updatedAt: iso(daysAgo(30)) },
      { id: "em-3", name: "ホテル・バックパッカー 1泊", description: "安宿 1泊", pricePoints: 5000, category: "lodging", status: "active", sortOrder: 3, updatedAt: iso(daysAgo(30)) },
      { id: "em-4", name: "食事券 2,000円相当", description: "現地レストランで利用可", pricePoints: 1500, category: "meal", status: "active", sortOrder: 4, updatedAt: iso(daysAgo(30)) },
      { id: "em-5", name: "食事券 1,000円相当", description: "現地レストランで利用可", pricePoints: 800, category: "meal", status: "active", sortOrder: 5, updatedAt: iso(daysAgo(30)) },
    ],
    exchangeRequests: [],
    promotions: [
      { id: "pr-promo-1", kind: "promo", title: "フィリピン渡航サポート", body: "フライト+ホテルをポイントでゲット", imageKey: "", placement: "top_hero", displayStart: iso(daysAgo(30)).slice(0, 10), displayEnd: iso(daysFromNow(90)).slice(0, 10), sortOrder: 1, status: "active", createdAt: iso(daysAgo(30)) },
      { id: "pr-promo-2", kind: "promo", title: "マニラ 2026 春シーズン", body: "ピークタイム限定ボーナス開催中", placement: "inline", displayStart: iso(daysAgo(10)).slice(0, 10), displayEnd: iso(daysFromNow(60)).slice(0, 10), sortOrder: 2, status: "active", createdAt: iso(daysAgo(10)) },
      { id: "pr-ad-1", kind: "ad", title: "JOPT Manila 2026", body: "アジア最大級のトーナメント", sponsorName: "JOPT", placement: "top_hero", displayStart: iso(daysAgo(5)).slice(0, 10), displayEnd: iso(daysFromNow(30)).slice(0, 10), sortOrder: 3, status: "active", createdAt: iso(daysAgo(5)) },
      { id: "pr-ad-2", kind: "ad", title: "APT Taipei 2026", body: "アジアポーカーツアー 台北大会", sponsorName: "APT", placement: "inline", displayStart: iso(daysAgo(3)).slice(0, 10), displayEnd: iso(daysFromNow(60)).slice(0, 10), sortOrder: 4, status: "active", createdAt: iso(daysAgo(3)) },
    ],
    auth: { role: null },
  };
}
