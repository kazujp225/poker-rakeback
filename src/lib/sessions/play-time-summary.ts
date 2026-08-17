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

const dateFormatters = new Map<string, Intl.DateTimeFormat>();

function getDateFormatter(timezone: string) {
  let formatter = dateFormatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    dateFormatters.set(timezone, formatter);
  }
  return formatter;
}

function localParts(timestampMs: number, timezone: string) {
  const values: Record<string, number> = {};
  for (const part of getDateFormatter(timezone).formatToParts(new Date(timestampMs))) {
    if (part.type !== "literal") values[part.type] = Number(part.value);
  }
  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour,
    minute: values.minute,
    second: values.second,
  };
}

function dateKey(timestampMs: number, timezone: string) {
  const parts = localParts(timestampMs, timezone);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

function addDays(value: string, days: number) {
  const [year, month, day] = value.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}-${String(shifted.getUTCDate()).padStart(2, "0")}`;
}

function zonedMidnightUtc(value: string, timezone: string) {
  const [year, month, day] = value.split("-").map(Number);
  const desiredAsUtc = Date.UTC(year, month - 1, day, 0, 0, 0);
  let candidate = desiredAsUtc;

  // 対応国はDSTなしだが、IANA timezoneとして安全に変換できるよう反復補正する。
  for (let index = 0; index < 3; index += 1) {
    const parts = localParts(candidate, timezone);
    const representedAsUtc = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    );
    candidate += desiredAsUtc - representedAsUtc;
  }
  return candidate;
}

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
  const summaries = [overallApplication, ...applications]
    .filter((application) => !scopeRoom || isRoomEligible(application, scopeRoom))
    .map((application): PlayTimePromoSummary => {
      const dailyMap = new Map<
        string,
        PlayTimeDailySummary & { sessionIds: Set<string> }
      >();

      for (const session of visibleSessions) {
        const room = roomById.get(session.roomId);
        if (!room || !isRoomEligible(application, room)) continue;

        const promoStartMs = zonedMidnightUtc(application.visitStartDate, room.timezone);
        const promoEndMs = zonedMidnightUtc(addDays(application.visitEndDate, 1), room.timezone);
        const intervals = buildWeightedIntervals(session, nowMs);

        for (const interval of intervals) {
          let cursor = Math.max(interval.startMs, promoStartMs);
          const clippedEnd = Math.min(interval.endMs, promoEndMs);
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
