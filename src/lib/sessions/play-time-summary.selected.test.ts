import { expect, test } from "vitest"
import {
  buildPlayerPlayTimeSummary,
  type PlayTimePromoApplication,
  type PlayTimeRoom,
  type PlayTimeSession,
} from "./play-time-summary"

const room: PlayTimeRoom = {
  id: "prime",
  name: "PrimePokerClub",
  countryId: "ph",
  timezone: "Asia/Manila",
}

function session(promoApplicationId: string | null, status = "completed"): PlayTimeSession {
  return {
    id: promoApplicationId ?? "legacy",
    roomId: room.id,
    status,
    startedAt: "2026-11-03T09:01:00Z",
    endedAt: "2026-11-03T10:01:00Z",
    totalPlayMinutes: 60,
    promoApplicationId,
    events: [
      { eventType: "start", occurredAt: "2026-11-03T09:01:00Z", rateLabel: "1/2" },
      { eventType: "end", occurredAt: "2026-11-03T10:01:00Z" },
    ],
  }
}

function application(id: string): PlayTimePromoApplication {
  return {
    id,
    promotionId: id,
    promotionTitle: id,
    countryId: "ph",
    visitStartDate: "2026-11-01",
    visitEndDate: "2026-11-05",
    targetAllRooms: true,
    targetRoomIds: [],
  }
}

const now = new Date("2026-11-04T00:00:00Z")

test("指定した特典だけに分数を載せ、全期間の合計からは落とさない", () => {
  const summary = buildPlayerPlayTimeSummary({
    playerId: "kenya",
    applications: [application("house"), application("banana")],
    sessions: [session("house")],
    rooms: [room],
    now,
  })

  expect(summary.promotions.find((promo) => promo.applicationId === "house")?.totalMinutes).toBeGreaterThan(0)
  expect(summary.promotions.find((promo) => promo.applicationId === "banana")?.totalMinutes).toBe(0)
  expect(summary.overall.totalMinutes).toBeGreaterThan(0)
})

test("特典未指定の既存稼働は、期間が重なる特典の両方に入る", () => {
  const summary = buildPlayerPlayTimeSummary({
    playerId: "kenya",
    applications: [application("house"), application("banana")],
    sessions: [session(null)],
    rooms: [room],
    now,
  })

  expect(summary.promotions.every((promo) => promo.totalMinutes > 0)).toBe(true)
})

test("取り消した稼働は特典にも全期間にも入れない", () => {
  const summary = buildPlayerPlayTimeSummary({
    playerId: "kenya",
    applications: [application("house")],
    sessions: [session(null, "voided")],
    rooms: [room],
    now,
  })

  expect(summary.overall.totalMinutes).toBe(0)
  expect(summary.promotions[0]?.totalMinutes).toBe(0)
})
