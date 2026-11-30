import {
  getPointRuleTargetRoomIds,
  pointRuleAppliesToRoom,
} from "@/lib/points/rule-targets";
import {
  getPointRuleTargetRateLabels,
  pointRuleAppliesToRate,
} from "@/lib/points/rule-rates";

export type RateTimelineEvent = {
  eventType: string;
  occurredAt: Date;
  rateLabel?: string | null;
};

export type RatePlaySegment = {
  rateLabel: string | null;
  minutes: number;
};

export type RateScopedRule = {
  id: string;
  targetRoomId?: string | null;
  targetRoomIds?: string[] | null;
  targetRateLabel?: string | null;
  targetRateLabels?: string[] | null;
  params?: unknown;
};

const EPSILON_MINUTES = 1e-9;

function normalizedRateLabel(value: string | null | undefined) {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

function appendSegment(
  segments: RatePlaySegment[],
  rateLabel: string | null,
  minutes: number,
) {
  if (!Number.isFinite(minutes) || minutes <= EPSILON_MINUTES) return;

  const normalizedRate = normalizedRateLabel(rateLabel);
  const previous = segments.at(-1);
  if (previous?.rateLabel === normalizedRate) {
    previous.minutes += minutes;
    return;
  }
  segments.push({ rateLabel: normalizedRate, minutes });
}

/**
 * Reconstruct played time from the session event timeline.
 *
 * Transfers and seat changes switch the active rate without changing play/break
 * state. A rate change recorded during a break takes effect on the next resume.
 */
export function calculateRatePlaySegments(
  events: RateTimelineEvent[],
  endTime: Date,
): RatePlaySegment[] {
  const segments: RatePlaySegment[] = [];
  forEachRatePlayInterval(events, endTime, (rateLabel, fromMs, toMs) => {
    appendSegment(segments, rateLabel, (toMs - fromMs) / (60 * 1000));
  });
  return segments;
}

export type RatePlayPeriod = RatePlaySegment & {
  /** そのレートで最初にプレイした時刻と最後にプレイした時刻（間の休憩は含む）。 */
  startMs: number;
  endMs: number;
};

/**
 * レートごとの「何時から何時まで・何分プレイしたか」を返す（レポート表示用）。
 * 連続した同じレートは休憩をはさんでも1つにまとめ、minutes は休憩を除いたプレイ時間。
 */
export function calculateRatePlayPeriods(
  events: RateTimelineEvent[],
  endTime: Date,
): RatePlayPeriod[] {
  const periods: RatePlayPeriod[] = [];
  forEachRatePlayInterval(events, endTime, (rateLabel, fromMs, toMs) => {
    const minutes = (toMs - fromMs) / (60 * 1000);
    if (!Number.isFinite(minutes) || minutes <= EPSILON_MINUTES) return;
    const previous = periods.at(-1);
    if (previous && previous.rateLabel === rateLabel) {
      previous.minutes += minutes;
      previous.endMs = toMs;
      return;
    }
    periods.push({ rateLabel, minutes, startMs: fromMs, endMs: toMs });
  });
  return periods;
}

function forEachRatePlayInterval(
  events: RateTimelineEvent[],
  endTime: Date,
  onPlay: (rateLabel: string | null, fromMs: number, toMs: number) => void,
): void {
  const endMs = endTime.getTime();
  if (!Number.isFinite(endMs)) return;

  const ordered = events
    .map((event, index) => ({ event, index }))
    .filter(({ event }) => Number.isFinite(event.occurredAt.getTime()))
    .sort(
      (left, right) =>
        left.event.occurredAt.getTime() -
          right.event.occurredAt.getTime() ||
        left.index - right.index,
    );

  let cursorMs: number | null = null;
  let currentRate: string | null = null;
  let hasStarted = false;
  let hasEnded = false;
  let isPlaying = false;

  const recordUntil = (nextMs: number) => {
    if (cursorMs !== null && isPlaying && nextMs > cursorMs) {
      onPlay(currentRate, cursorMs, nextMs);
    }
    cursorMs = nextMs;
  };

  for (const { event } of ordered) {
    if (hasEnded) break;

    const eventMs = event.occurredAt.getTime();
    if (eventMs > endMs) break;

    // Legacy stray events before the canonical start cannot prove a rate.
    if (!hasStarted) {
      if (event.eventType !== "start") continue;
      hasStarted = true;
      cursorMs = eventMs;
      currentRate = normalizedRateLabel(event.rateLabel);
      isPlaying = true;
      continue;
    }

    recordUntil(eventMs);

    switch (event.eventType) {
      case "start":
        // A session has one canonical start. Duplicate starts cannot reopen it
        // or silently change its rate.
        break;
      case "resume":
        currentRate = normalizedRateLabel(event.rateLabel) ?? currentRate;
        isPlaying = true;
        break;
      case "break":
        isPlaying = false;
        break;
      case "transfer":
      case "seat_change":
        // A transfer is a rate boundary. If legacy data omitted the new rate,
        // the following time is unproven rather than attributable to the old
        // targeted rate.
        currentRate = normalizedRateLabel(event.rateLabel);
        break;
      case "end":
      case "force_end":
        isPlaying = false;
        hasEnded = true;
        break;
    }
  }

  if (cursorMs !== null && !hasEnded) recordUntil(endMs);
}

/**
 * Reconcile event-derived segments with the authoritative stored play total.
 *
 * Event history can be incomplete after legacy/manual edits. Excess event time
 * is trimmed from the end; missing time is retained as an unknown-rate segment
 * so global rules still work while target-rate rules cannot claim unproven time.
 */
export function reconcileRatePlaySegments(
  segments: RatePlaySegment[],
  totalPlayMinutes: number,
): RatePlaySegment[] {
  if (!Number.isFinite(totalPlayMinutes) || totalPlayMinutes <= 0) return [];

  let remaining = Math.max(0, totalPlayMinutes);
  const reconciled: RatePlaySegment[] = [];

  for (const segment of segments) {
    if (remaining <= EPSILON_MINUTES) break;
    if (!Number.isFinite(segment.minutes)) continue;
    const used = Math.min(Math.max(0, segment.minutes), remaining);
    appendSegment(reconciled, segment.rateLabel, used);
    remaining -= used;
  }

  if (remaining > EPSILON_MINUTES) {
    appendSegment(reconciled, null, remaining);
  }
  return reconciled;
}

/** Remove the earliest played minutes, used by global FIFO mission consumption. */
export function dropLeadingPlayMinutes(
  segments: RatePlaySegment[],
  minutesToDrop: number,
): RatePlaySegment[] {
  // An invalid mission total must never leak time into regular awards.
  if (!Number.isFinite(minutesToDrop)) return [];

  let remainingToDrop = Math.max(0, minutesToDrop);
  const remainingSegments: RatePlaySegment[] = [];

  for (const segment of segments) {
    if (!Number.isFinite(segment.minutes)) continue;
    const segmentMinutes = Math.max(0, segment.minutes);
    if (remainingToDrop >= segmentMinutes - EPSILON_MINUTES) {
      remainingToDrop = Math.max(0, remainingToDrop - segmentMinutes);
      continue;
    }

    appendSegment(
      remainingSegments,
      segment.rateLabel,
      segmentMinutes - remainingToDrop,
    );
    remainingToDrop = 0;
  }

  return remainingSegments;
}

export function minutesAtRate(
  segments: RatePlaySegment[],
  rateLabel: string,
) {
  const normalizedTarget = normalizedRateLabel(rateLabel);
  if (!normalizedTarget) return 0;

  return segments.reduce(
    (total, segment) =>
      normalizedRateLabel(segment.rateLabel) === normalizedTarget &&
      Number.isFinite(segment.minutes) &&
      segment.minutes > 0
        ? total + segment.minutes
        : total,
    0,
  );
}

export function minutesAtRates(
  segments: RatePlaySegment[],
  rateLabels: string[],
) {
  const normalizedTargets = new Set(
    rateLabels.flatMap((rateLabel) => {
      const normalized = normalizedRateLabel(rateLabel);
      return normalized ? [normalized] : [];
    }),
  );
  if (normalizedTargets.size === 0) return 0;

  return segments.reduce(
    (total, segment) =>
      segment.rateLabel &&
      normalizedTargets.has(segment.rateLabel) &&
      Number.isFinite(segment.minutes) &&
      segment.minutes > 0
        ? total + segment.minutes
        : total,
    0,
  );
}

export function rateLabelsMatch(
  rateLabel: string | null | undefined,
  targetRateLabel: string | null | undefined,
) {
  const normalizedTarget = normalizedRateLabel(targetRateLabel);
  return normalizedTarget !== null &&
    normalizedRateLabel(rateLabel) === normalizedTarget;
}

/**
 * Pick one continuous rule for a played segment.
 *
 * Explicit rate targeting wins over a room-only fallback, then an exact room
 * target wins within the same rate tier. IDs are only a deterministic final
 * tie-breaker, never the source of business precedence.
 */
export function selectRateScopedRule<T extends RateScopedRule>(
  rules: T[],
  roomId: string,
  rateLabel: string | null,
): T | null {
  const applicable = rules.filter(
    (rule) =>
      pointRuleAppliesToRoom(rule, roomId) &&
      pointRuleAppliesToRate(rule, rateLabel),
  );

  applicable.sort((left, right) => {
    const leftRates = getPointRuleTargetRateLabels(left);
    const rightRates = getPointRuleTargetRateLabels(right);
    const rateSpecificity =
      Number(rightRates.length > 0) - Number(leftRates.length > 0);
    if (rateSpecificity !== 0) return rateSpecificity;

    // どちらもレート指定なら、対象数が少ない方をより具体的な設定とする。
    if (leftRates.length > 0 && rightRates.length > 0) {
      const targetRateCountSpecificity = leftRates.length - rightRates.length;
      if (targetRateCountSpecificity !== 0) return targetRateCountSpecificity;
    }

    const leftRooms = getPointRuleTargetRoomIds(left);
    const rightRooms = getPointRuleTargetRoomIds(right);
    const roomSpecificity =
      Number(rightRooms.length > 0) - Number(leftRooms.length > 0);
    if (roomSpecificity !== 0) return roomSpecificity;

    // 同じ店舗・レートに複数ルールが一致する場合は、対象店舗が少ない
    // ルールほど具体的な設定として優先する。
    if (leftRooms.length > 0 && rightRooms.length > 0) {
      const targetCountSpecificity = leftRooms.length - rightRooms.length;
      if (targetCountSpecificity !== 0) return targetCountSpecificity;
    }

    return left.id.localeCompare(right.id);
  });

  return applicable[0] ?? null;
}
