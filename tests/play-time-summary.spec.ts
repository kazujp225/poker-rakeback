import { expect, test } from "@playwright/test";
import {
  buildPlayerPlayTimeSummary,
  type PlayTimePromoApplication,
  type PlayTimeRoom,
  type PlayTimeSession,
} from "../src/lib/sessions/play-time-summary";

const tokyo: PlayTimeRoom = {
  id: "room-tokyo",
  name: "Tokyo Room",
  countryId: "jp",
  timezone: "Asia/Tokyo",
};

const basePromo: PlayTimePromoApplication = {
  id: "application-1",
  promotionId: "promotion-1",
  promotionTitle: "時間達成プロモ",
  countryId: "jp",
  countryName: "日本",
  visitStartDate: "2026-01-01",
  visitEndDate: "2026-02-28",
  targetAllRooms: false,
  targetRoomIds: [tokyo.id],
};

test("日・月をまたぐ稼働を店舗現地時間で分割し休憩を除外する", () => {
  const session: PlayTimeSession = {
    id: "session-1",
    roomId: tokyo.id,
    status: "completed",
    startedAt: "2026-01-31T14:30:00.000Z", // 23:30 JST
    endedAt: "2026-01-31T16:30:00.000Z", // 01:30 JST
    totalPlayMinutes: 90,
    currentRateLabel: "2/5 NL",
    events: [
      { eventType: "start", occurredAt: "2026-01-31T14:30:00.000Z", rateLabel: "2/5 NL" },
      { eventType: "break", occurredAt: "2026-01-31T15:30:00.000Z" },
      { eventType: "resume", occurredAt: "2026-01-31T16:00:00.000Z" },
      { eventType: "end", occurredAt: "2026-01-31T16:30:00.000Z" },
    ],
  };

  const result = buildPlayerPlayTimeSummary({
    playerId: "player-1",
    applications: [basePromo],
    sessions: [session],
    rooms: [tokyo],
    now: new Date("2026-02-01T00:00:00.000Z"),
  });
  const promotion = result.promotions[0];

  expect(promotion.totalMinutes).toBe(90);
  expect(promotion.daily.map((day) => [day.date, day.minutes])).toEqual([
    ["2026-02-01", 60],
    ["2026-01-31", 30],
  ]);
  expect(promotion.monthly.map((month) => [month.month, month.minutes])).toEqual([
    ["2026-02", 60],
    ["2026-01", 30],
  ]);
});

test("承認済みプロモーションがなくても全稼働を月別・日別に集計する", () => {
  const session: PlayTimeSession = {
    id: "session-without-promo",
    roomId: tokyo.id,
    status: "completed",
    startedAt: "2026-03-02T01:00:00.000Z",
    endedAt: "2026-03-02T02:30:00.000Z",
    totalPlayMinutes: 90,
    currentRateLabel: "1/2 NL",
    events: [],
  };
  const result = buildPlayerPlayTimeSummary({
    playerId: "player-1",
    applications: [],
    sessions: [session],
    rooms: [tokyo],
    now: new Date("2026-03-03T00:00:00.000Z"),
  });

  expect(result.promotions).toEqual([]);
  expect(result.overall.totalMinutes).toBe(90);
  expect(result.overall.monthly).toEqual([{ month: "2026-03", minutes: 90 }]);
  expect(result.overall.daily).toHaveLength(1);
});

test("確定済みセッションは修正後のtotalPlayMinutesを正として再集計する", () => {
  const session: PlayTimeSession = {
    id: "session-corrected",
    roomId: tokyo.id,
    status: "completed",
    startedAt: "2026-01-10T01:00:00.000Z",
    endedAt: "2026-01-10T03:00:00.000Z",
    totalPlayMinutes: 60,
    currentRateLabel: "1/2 NL",
    events: [
      { eventType: "start", occurredAt: "2026-01-10T01:00:00.000Z", rateLabel: "1/2 NL" },
      { eventType: "end", occurredAt: "2026-01-10T03:00:00.000Z" },
    ],
  };
  const result = buildPlayerPlayTimeSummary({
    playerId: "player-1",
    applications: [basePromo],
    sessions: [session],
    rooms: [tokyo],
    now: new Date("2026-02-01T00:00:00.000Z"),
  });

  expect(result.promotions[0].totalMinutes).toBe(60);
});

test("同じセッションを期間と店舗が一致する複数プロモへそれぞれ加算する", () => {
  const session: PlayTimeSession = {
    id: "session-overlap",
    roomId: tokyo.id,
    status: "completed",
    startedAt: "2026-01-10T01:00:00.000Z",
    endedAt: "2026-01-10T02:00:00.000Z",
    totalPlayMinutes: 60,
    currentRateLabel: "1/2 NL",
    events: [],
  };
  const result = buildPlayerPlayTimeSummary({
    playerId: "player-1",
    applications: [
      basePromo,
      { ...basePromo, id: "application-2", promotionId: "promotion-2", promotionTitle: "重複プロモ" },
    ],
    sessions: [session],
    rooms: [tokyo],
    now: new Date("2026-02-01T00:00:00.000Z"),
  });

  expect(result.promotions).toHaveLength(2);
  expect(result.promotions.map((promotion) => promotion.totalMinutes)).toEqual([60, 60]);
});

test("プロモ訪問開始前と終了後の稼働を集計対象から除外する", () => {
  const application = {
    ...basePromo,
    visitStartDate: "2026-01-11",
    visitEndDate: "2026-01-11",
  };
  const session: PlayTimeSession = {
    id: "session-window",
    roomId: tokyo.id,
    status: "completed",
    startedAt: "2026-01-10T14:00:00.000Z", // 01/10 23:00 JST
    endedAt: "2026-01-10T17:00:00.000Z", // 01/11 02:00 JST
    totalPlayMinutes: 180,
    currentRateLabel: "1/2 NL",
    events: [],
  };
  const result = buildPlayerPlayTimeSummary({
    playerId: "player-1",
    applications: [application],
    sessions: [session],
    rooms: [tokyo],
    now: new Date("2026-01-12T00:00:00.000Z"),
  });

  expect(result.promotions[0].totalMinutes).toBe(120);
  expect(result.promotions[0].daily.map((day) => day.date)).toEqual(["2026-01-11"]);
});

test("同じ日のレート変更を別明細として集計する", () => {
  const session: PlayTimeSession = {
    id: "session-rate-change",
    roomId: tokyo.id,
    status: "completed",
    startedAt: "2026-01-10T01:00:00.000Z",
    endedAt: "2026-01-10T03:00:00.000Z",
    totalPlayMinutes: 120,
    currentRateLabel: "2/5 NL",
    events: [
      { eventType: "start", occurredAt: "2026-01-10T01:00:00.000Z", rateLabel: "1/2 NL" },
      { eventType: "transfer", occurredAt: "2026-01-10T02:00:00.000Z", rateLabel: "2/5 NL" },
    ],
  };
  const result = buildPlayerPlayTimeSummary({
    playerId: "player-1",
    applications: [basePromo],
    sessions: [session],
    rooms: [tokyo],
    now: new Date("2026-02-01T00:00:00.000Z"),
  });

  expect(result.promotions[0].daily.map((day) => [day.rateLabel, day.minutes])).toEqual([
    ["1/2 NL", 60],
    ["2/5 NL", 60],
  ]);
});

test("稼働中セッションを現在時刻までリアルタイム集計し休憩時間を除外する", () => {
  const session: PlayTimeSession = {
    id: "session-active",
    roomId: tokyo.id,
    status: "active",
    startedAt: "2026-01-10T00:00:00.000Z",
    endedAt: null,
    totalPlayMinutes: null,
    currentRateLabel: "5/10 NL",
    events: [
      { eventType: "start", occurredAt: "2026-01-10T00:00:00.000Z", rateLabel: "5/10 NL" },
      { eventType: "break", occurredAt: "2026-01-10T00:30:00.000Z" },
      { eventType: "resume", occurredAt: "2026-01-10T01:00:00.000Z" },
    ],
  };
  const result = buildPlayerPlayTimeSummary({
    playerId: "player-1",
    applications: [basePromo],
    sessions: [session],
    rooms: [tokyo],
    now: new Date("2026-01-10T02:00:00.000Z"),
  });

  expect(result.promotions[0].totalMinutes).toBe(90);
  expect(result.promotions[0].includesActive).toBe(true);
  expect(result.promotions[0].daily[0].includesActive).toBe(true);
});

test("店舗スコープでは他店舗の稼働を集計結果へ一切含めない", () => {
  const osaka: PlayTimeRoom = {
    id: "room-osaka",
    name: "Osaka Room",
    countryId: "jp",
    timezone: "Asia/Tokyo",
  };
  const application = {
    ...basePromo,
    targetRoomIds: [tokyo.id, osaka.id],
  };
  const sessions: PlayTimeSession[] = [tokyo, osaka].map((room) => ({
    id: `session-${room.id}`,
    roomId: room.id,
    status: "completed",
    startedAt: "2026-01-10T01:00:00.000Z",
    endedAt: "2026-01-10T02:00:00.000Z",
    totalPlayMinutes: 60,
    currentRateLabel: "1/2 NL",
    events: [],
  }));

  const result = buildPlayerPlayTimeSummary({
    playerId: "player-1",
    applications: [application],
    sessions,
    rooms: [tokyo, osaka],
    scopeRoomId: tokyo.id,
    now: new Date("2026-02-01T00:00:00.000Z"),
  });

  expect(result.scope).toBe("own_room");
  expect(result.promotions[0].totalMinutes).toBe(60);
  expect(result.promotions[0].venue).toBe(tokyo.name);
  expect(new Set(result.promotions[0].daily.map((day) => day.roomId))).toEqual(new Set([tokyo.id]));
});
