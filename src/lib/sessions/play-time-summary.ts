export type PlayTimeRoom = {
  id: string;
  name: string;
  countryId: string;
  timezone: string;
};

export type PlayTimeEvent = {
  eventType: string;
  occurredAt: string | Date;
  rateLabel?: string | null;
};

export type PlayTimeSession = {
  id: string;
  roomId: string;
  status: string;
  startedAt: string | Date;
  endedAt?: string | Date | null;
  totalPlayMinutes?: number | null;
  currentRateLabel?: string | null;
  // 開始時に選んだ特典。未指定の既存稼働は、重なる申込すべてに計上する。
  promoApplicationId?: string | null;
  excludedApplicationIds?: Iterable<string> | null;
  events: PlayTimeEvent[];
};

export type PlayTimePromoApplication = {
  id: string;
  promotionId?: string | null;
  promotionTitle: string;
  countryId: string;
  countryName?: string;
  visitStartDate: string;
  visitEndDate: string;
  targetAllRooms: boolean;
  targetRoomIds: string[];
};

export type PlayTimeDailySummary = {
  date: string;
  roomId: string;
  roomName: string;
  rateLabel: string;
  minutes: number;
  sessionCount: number;
  includesActive: boolean;
};

export type PlayTimeMonthlySummary = {
  month: string;
  minutes: number;
};

export type PlayTimePromoSummary = {
  applicationId: string;
  promotionId: string | null;
  promotionTitle: string;
  venue: string;
  visitStartDate: string;
  visitEndDate: string;
  totalMinutes: number;
  includesActive: boolean;
  monthly: PlayTimeMonthlySummary[];
  daily: PlayTimeDailySummary[];
  // 稼働中のセッションがある時だけ付く。その稼働がこの特典のポイント付与の対象か、
  // 対象なら今のレートに適用される稼働ポイントの設定（無ければ null）。
  activeGrant?: { eligible: boolean; continuousParams: unknown | null };
};

export type PlayTimeOverallSummary = Pick<
  PlayTimePromoSummary,
  "totalMinutes" | "includesActive" | "monthly" | "daily"
>;

export type PlayerPlayTimeSummary = {
  playerId: string;
  scope: "all_target_rooms" | "own_room";
  scopeRoomName: string | null;
  generatedAt: string;
  overall: PlayTimeOverallSummary;
  promotions: PlayTimePromoSummary[];
};

type WeightedInterval = {
  startMs: number;
  endMs: number;
  rateLabel: string;
  scale: number;
};

import { addDays, dateKey, localParts, zonedMidnightUtc } from "@/lib/time/zoned-date";
import { sessionLocalDays, visitOverlapsSession } from "@/lib/promo/visit-overlap";
import { sessionVisibleOnApplication } from "@/lib/sessions/selected-promo";

function isActiveStatus(status: string) {
  return status === "active" || status === "on_break";
}

function buildWeightedIntervals(session: PlayTimeSession, nowMs: number): WeightedInterval[] {
  const startedAtMs = new Date(session.startedAt).getTime();
  const rawEndMs = isActiveStatus(session.status)
    ? nowMs
    : session.endedAt
      ? new Date(session.endedAt).getTime()
      : nowMs;
  const endedAtMs = Math.min(rawEndMs, nowMs);
  if (!Number.isFinite(startedAtMs) || !Number.isFinite(endedAtMs) || endedAtMs <= startedAtMs) {
    return [];
  }

  const events = [...session.events].sort(
    (left, right) => new Date(left.occurredAt).getTime() - new Date(right.occurredAt).getTime(),
  );
  const initialRate =
    events.find((event) => event.eventType === "start" && event.rateLabel)?.rateLabel ??
    session.currentRateLabel ??
    "レート未設定";
  let rateLabel = initialRate;
  let playing = true;
  let playStartedAt = startedAtMs;
  const rawIntervals: Array<Omit<WeightedInterval, "scale">> = [];

  const closePlayInterval = (atMs: number) => {
    if (playing && atMs > playStartedAt) {
      rawIntervals.push({ startMs: playStartedAt, endMs: atMs, rateLabel });
    }
  };

  for (const event of events) {
    const atMs = new Date(event.occurredAt).getTime();
    if (!Number.isFinite(atMs) || atMs >= endedAtMs) break;

    if (atMs <= startedAtMs) {
      if (event.rateLabel) rateLabel = event.rateLabel;
      if (event.eventType === "break") playing = false;
      if (event.eventType === "start" || event.eventType === "resume") playing = true;
      playStartedAt = startedAtMs;
      continue;
    }

    if (event.eventType === "break") {
      closePlayInterval(atMs);
      playing = false;
    } else if (event.eventType === "start" || event.eventType === "resume") {
      if (!playing) {
        playing = true;
        playStartedAt = atMs;
      }
      if (event.rateLabel) rateLabel = event.rateLabel;
    } else if (event.eventType === "transfer" || event.eventType === "seat_change") {
      if (playing) closePlayInterval(atMs);
      if (event.rateLabel) rateLabel = event.rateLabel;
      if (playing) playStartedAt = atMs;
    }
    // end/force_end は編集後のSession.endedAtを正とするため、ここでは使用しない。
  }

  closePlayInterval(endedAtMs);

  let intervals = rawIntervals;
  let derivedMs = intervals.reduce((sum, interval) => sum + interval.endMs - interval.startMs, 0);
  const authoritativeMinutes = isActiveStatus(session.status)
    ? null
    : Math.max(0, session.totalPlayMinutes ?? Math.floor(derivedMs / 60_000));

  if (derivedMs === 0 && authoritativeMinutes && authoritativeMinutes > 0) {
    intervals = [{ startMs: startedAtMs, endMs: endedAtMs, rateLabel }];
    derivedMs = endedAtMs - startedAtMs;
  }
  if (derivedMs <= 0) return [];

  const scale = authoritativeMinutes === null
    ? 1
    : (authoritativeMinutes * 60_000) / derivedMs;
  if (scale <= 0) return [];

  return intervals.map((interval) => ({ ...interval, scale }));
}

function isRoomEligible(
  application: PlayTimePromoApplication,
  room: PlayTimeRoom,
) {
  if (application.targetAllRooms) return true;
  if (application.targetRoomIds.length > 0) {
    return application.targetRoomIds.includes(room.id);
  }
  return room.countryId === application.countryId;
}

function roundMinutes(value: number) {
  return Math.round(value * 100) / 100;
}

export function buildPlayerPlayTimeSummary({
  playerId,
  applications,
  sessions,
  rooms,
  now = new Date(),
  scopeRoomId,
}: {
  playerId: string;
  applications: PlayTimePromoApplication[];
  sessions: PlayTimeSession[];
  rooms: PlayTimeRoom[];
  now?: Date;
  scopeRoomId?: string;
}): PlayerPlayTimeSummary {
  const nowMs = now.getTime();
  const roomById = new Map(rooms.map((room) => [room.id, room]));
  const scopeRoom = scopeRoomId ? roomById.get(scopeRoomId) : undefined;
  const visibleSessions = sessions.filter(
    (session) => !scopeRoomId || session.roomId === scopeRoomId,
  );

  // 集計用の仮想申請を加え、プロモ申込がなくても全稼働を返す。
  const overallApplication: PlayTimePromoApplication = {
    id: "__all_play_time__",
    promotionTitle: "全期間の稼働",
    countryId: "",
    visitStartDate: "1970-01-01",
    visitEndDate: "9999-12-31",
    targetAllRooms: true,
    targetRoomIds: [],
  };
  // 申請 × セッションで再計算しないよう、区間分解は1セッション1回だけ行う。
  const intervalsBySession = new Map(
    visibleSessions.map((session) => [session.id, buildWeightedIntervals(session, nowMs)]),
  );
  const summaries = [overallApplication, ...applications]
    .filter((application) => !scopeRoom || isRoomEligible(application, scopeRoom))
    .map((application): PlayTimePromoSummary => {
      const dailyMap = new Map<
        string,
        PlayTimeDailySummary & { sessionIds: Set<string> }
      >();

      for (const session of visibleSessions) {
        if (session.status === "voided") continue;
        // 全期間の合計は特典の選択で割らない。特典ごとの行だけ、選んだ申込に限る。
        if (
          application.id !== overallApplication.id &&
          !sessionVisibleOnApplication(session.promoApplicationId, application.id, session.excludedApplicationIds)
        ) continue;
        const room = roomById.get(session.roomId);
        if (!room || !isRoomEligible(application, room)) continue;

        // 訪問期間に少しでもかかる稼働は、稼働全体を数える（ポイント付与・稼働レポートと同じ基準）。
        // 例: 訪問期間 11/02〜 で、前夜 11/01 23:16 に始めて 11/02 02:28 に終えた稼働は全時間が対象。
        const days = sessionLocalDays(
          session.startedAt,
          isActiveStatus(session.status) ? nowMs : session.endedAt,
          room.timezone,
        );
        if (!visitOverlapsSession(application, days)) continue;
        const intervals = intervalsBySession.get(session.id) ?? [];

        for (const interval of intervals) {
          let cursor = interval.startMs;
          const clippedEnd = interval.endMs;
          while (cursor < clippedEnd) {
            const localDate = dateKey(cursor, room.timezone);
            const nextDayMs = zonedMidnightUtc(addDays(localDate, 1), room.timezone);
            const sliceEnd = Math.min(clippedEnd, nextDayMs);
            if (sliceEnd <= cursor) break;
            const minutes = ((sliceEnd - cursor) * interval.scale) / 60_000;
            const key = `${localDate}\u0000${room.id}\u0000${interval.rateLabel}`;
            const current = dailyMap.get(key) ?? {
              date: localDate,
              roomId: room.id,
              roomName: room.name,
              rateLabel: interval.rateLabel,
              minutes: 0,
              sessionCount: 0,
              includesActive: false,
              sessionIds: new Set<string>(),
            };
            current.minutes += minutes;
            current.includesActive ||= isActiveStatus(session.status);
            current.sessionIds.add(session.id);
            dailyMap.set(key, current);
            cursor = sliceEnd;
          }
        }
      }

      const daily = Array.from(dailyMap.values())
        .map(({ sessionIds, ...item }) => ({
          ...item,
          minutes: roundMinutes(item.minutes),
          sessionCount: sessionIds.size,
        }))
        .sort((left, right) =>
          right.date.localeCompare(left.date) || left.roomName.localeCompare(right.roomName),
        );
      const monthlyMap = new Map<string, number>();
      for (const item of daily) {
        const month = item.date.slice(0, 7);
        monthlyMap.set(month, (monthlyMap.get(month) ?? 0) + item.minutes);
      }
      const monthly = Array.from(monthlyMap, ([month, minutes]) => ({
        month,
        minutes: roundMinutes(minutes),
      })).sort((left, right) => right.month.localeCompare(left.month));
      const totalMinutes = roundMinutes(daily.reduce((sum, item) => sum + item.minutes, 0));

      let venue: string;
      if (scopeRoom) {
        venue = scopeRoom.name;
      } else if (application.targetAllRooms) {
        venue = "全店舗";
      } else if (application.targetRoomIds.length > 0) {
        venue = application.targetRoomIds
          .map((roomId) => roomById.get(roomId)?.name)
          .filter((name): name is string => Boolean(name))
          .join("、") || "対象店舗";
      } else {
        venue = `${application.countryName ?? "申請国"}の対象店舗`;
      }

      return {
        applicationId: application.id,
        promotionId: application.promotionId ?? null,
        promotionTitle: application.promotionTitle,
        venue,
        visitStartDate: application.visitStartDate,
        visitEndDate: application.visitEndDate,
        totalMinutes,
        includesActive: daily.some((item) => item.includesActive),
        monthly,
        daily,
      };
    })
    .sort((left, right) =>
      right.visitStartDate.localeCompare(left.visitStartDate) ||
      left.promotionTitle.localeCompare(right.promotionTitle),
    );
  const overallSummary = summaries.find(
    (summary) => summary.applicationId === overallApplication.id,
  );
  const promotions = summaries.filter(
    (summary) => summary.applicationId !== overallApplication.id,
  );

  return {
    playerId,
    scope: scopeRoomId ? "own_room" : "all_target_rooms",
    scopeRoomName: scopeRoom?.name ?? null,
    generatedAt: now.toISOString(),
    overall: {
      totalMinutes: overallSummary?.totalMinutes ?? 0,
      includesActive: overallSummary?.includesActive ?? false,
      monthly: overallSummary?.monthly ?? [],
      daily: overallSummary?.daily ?? [],
    },
    promotions,
  };
}
