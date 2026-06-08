import type { MockState, PointLedgerEntry, PointRule, UnapprovedPointAllocation } from "@/lib/mock-store/types";
import { nanoid } from "nanoid";

/** フォールバック: ルールが見つからない場合のデフォルト値 */
const DEFAULT_MINUTES_PER_POINT = 10;

// ---------------------------------------------------------------------------
// 型定義
// ---------------------------------------------------------------------------

/** 1つのミッション消化結果 */
export type MissionConsumption = {
  allocationId: string;
  hoursConsumed: number;
  pointsConsumed: number;
  missionCompleted: boolean;
};

/** 通常ポイント付与結果 */
export type RegularGrant = {
  playMinutes: number;
  points: number;
  ruleId: string | null;
};

/** セッション終了時のポイント計算結果 */
export type PointCalculationResult = {
  /** 未承認ポイント消化（複数ミッションをFIFO順で処理） */
  missionConsumptions: MissionConsumption[];
  /** 通常ポイント付与（ミッション消化後の残り時間分） */
  regularGrant: RegularGrant | null;
  /** ミッション消化に使った合計分数 */
  totalMissionMinutes: number;
  /** 通常ポイント計算に使った分数 */
  totalRegularMinutes: number;
};

// ---------------------------------------------------------------------------
// メイン計算関数（純粋関数）
// ---------------------------------------------------------------------------

/**
 * 時間スライス方式でポイントを計算する。
 *
 * 1. アクティブなミッションをFIFO順で取得
 * 2. 稼働時間をミッション残り時間で切り分け（複数ミッション対応）
 * 3. ミッション消化後の残り時間で通常ポイントを計算
 */
export function calculateSessionPointsV2(
  playMinutes: number,
  activeMissions: UnapprovedPointAllocation[],
  pointRules: PointRule[],
): PointCalculationResult {
  let remainingMinutes = playMinutes;
  const missionConsumptions: MissionConsumption[] = [];

  // 呼び出し元がフィルタ・ソート済みの配列を渡す前提
  const sorted = activeMissions;

  for (const mission of sorted) {
    if (remainingMinutes <= 0) break;

    const missionRemainingHours = mission.requiredHours - mission.completedHours;
    const missionRemainingMinutes = missionRemainingHours * 60;

    if (missionRemainingMinutes <= 0) continue;

    const minutesToConsume = Math.min(remainingMinutes, missionRemainingMinutes);
    const hoursConsumed = minutesToConsume / 60;
    const pointsConsumed = hoursConsumed * mission.pointsPerHour;
    const missionCompleted = minutesToConsume >= missionRemainingMinutes;

    missionConsumptions.push({
      allocationId: mission.id,
      hoursConsumed,
      pointsConsumed: Math.round(pointsConsumed),
      missionCompleted,
    });

    remainingMinutes -= minutesToConsume;
  }

  const totalMissionMinutes = playMinutes - remainingMinutes;

  // 残り時間で通常ポイント計算
  let regularGrant: RegularGrant | null = null;
  if (remainingMinutes > 0) {
    regularGrant = calculateRegularPoints(remainingMinutes, pointRules);
  }

  return {
    missionConsumptions,
    regularGrant,
    totalMissionMinutes,
    totalRegularMinutes: remainingMinutes,
  };
}

// ---------------------------------------------------------------------------
// 通常ポイント計算（内部関数）
// ---------------------------------------------------------------------------

function calculateRegularPoints(
  playMinutes: number,
  pointRules: PointRule[],
): RegularGrant {
  const rules = pointRules.filter((r) => r.type === "continuous" && r.status === "active");
  if (rules.length === 0) {
    return {
      playMinutes,
      points: Math.floor(playMinutes / DEFAULT_MINUTES_PER_POINT),
      ruleId: null,
    };
  }
  const rule = rules[0];
  const params = rule.params as { minutesPerPoint?: number };
  const minutesPerPoint = params.minutesPerPoint ?? DEFAULT_MINUTES_PER_POINT;
  return {
    playMinutes,
    points: Math.floor(playMinutes / minutesPerPoint),
    ruleId: rule.id,
  };
}

// ---------------------------------------------------------------------------
// 後方互換: 旧API（通常ポイントのみの単純計算）
// ---------------------------------------------------------------------------

/** @deprecated calculateSessionPointsV2 を使用してください */
export function calculateSessionPoints(
  state: MockState,
  playMinutes: number,
  _sessionId: string,
): number {
  return calculateSessionPointsV2(
    playMinutes,
    [],
    state.pointRules,
  ).regularGrant?.points ?? 0;
}

/** プレイヤーの現在残高を取得（applied のみ） */
export function getCurrentBalance(state: MockState, playerId: string): number {
  const entries = state.ledger
    .filter((e) => e.playerId === playerId && e.status === "applied")
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  if (entries.length === 0) return 0;
  return entries[entries.length - 1].balanceAfter;
}

// ---------------------------------------------------------------------------
// セッション終了時の state 更新ヘルパー（onEnd / forceEnd 共通）
// ---------------------------------------------------------------------------

export type ApplySessionEndParams = {
  playerId: string;
  sessionId: string;
  now: string;
};

/**
 * 計算結果を MockState に反映するための差分を返す。
 * setState(prev => ...) のコールバック内で prev を渡して使う。
 */
export function buildSessionEndUpdates(
  prev: MockState,
  params: ApplySessionEndParams,
): { result: PointCalculationResult; newLedger: PointLedgerEntry[]; newAllocations: UnapprovedPointAllocation[] } {
  const { playerId, sessionId, now } = params;

  // prev（最新 state）からミッション・ルールを取得して計算
  const activeMissions = (prev.unapprovedPointAllocations ?? [])
    .filter((a) => a.playerId === playerId && a.status === "active")
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));

  const { playMinutes } = computePlayMinutesFromEvents(prev, sessionId);
  const result = calculateSessionPointsV2(playMinutes, activeMissions, prev.pointRules);

  const newLedger = [...prev.ledger];

  // ミッション消化分の台帳エントリ
  for (const mc of result.missionConsumptions) {
    const mission = activeMissions.find((a) => a.id === mc.allocationId);
    newLedger.push({
      id: `le-${nanoid(8)}`,
      playerId,
      entryType: "point2_activate",
      pointsDelta: mc.missionCompleted ? (mission?.totalPoints ?? 0) : 0,
      balanceAfter: 0,
      relatedSessionId: sessionId,
      status: "applied",
      effectiveAt: now,
      createdAt: now,
      note: mc.missionCompleted
        ? `ミッション完了特典: ${mission?.totalPoints ?? 0}pt 一括反映`
        : `ミッション進捗: ${mc.hoursConsumed.toFixed(1)}h消化 (${mc.pointsConsumed}pt)`,
    });
  }

  // 通常ポイント付与分
  if (result.regularGrant && result.regularGrant.points > 0) {
    newLedger.push({
      id: `le-${nanoid(8)}`,
      playerId,
      entryType: "grant",
      pointsDelta: result.regularGrant.points,
      balanceAfter: 0, // pending のため承認時に確定
      relatedSessionId: sessionId,
      relatedRuleId: result.regularGrant.ruleId ?? undefined,
      status: "pending",
      effectiveAt: now,
      createdAt: now,
    });
  }

  // ミッション進捗を更新（丸め誤差ガード付き）
  const newAllocations = prev.unapprovedPointAllocations.map((a) => {
    const consumption = result.missionConsumptions.find((mc) => mc.allocationId === a.id);
    if (!consumption) return a;
    return {
      ...a,
      completedHours: a.completedHours + consumption.hoursConsumed,
      remainingPoints: consumption.missionCompleted
        ? 0
        : Math.max(0, a.remainingPoints - consumption.pointsConsumed),
      status: consumption.missionCompleted ? "completed" as const : a.status,
      activatedAt: consumption.missionCompleted ? now : a.activatedAt,
    };
  });

  return { result, newLedger, newAllocations };
}

/** イベントベースで実稼働時間を算出（selectors の computePlayMinutes と同等の純粋関数版） */
function computePlayMinutesFromEvents(
  state: MockState,
  sessionId: string,
): { playMinutes: number; breakMinutes: number } {
  const events = state.sessionEvents
    .filter((e) => e.sessionId === sessionId)
    .sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : 1));
  if (events.length === 0) return { playMinutes: 0, breakMinutes: 0 };
  let playMs = 0;
  let breakMs = 0;
  let currentStart = events[0].occurredAt;
  let inBreak = false;
  for (let i = 1; i < events.length; i++) {
    const ev = events[i];
    const durMs = new Date(ev.occurredAt).getTime() - new Date(currentStart).getTime();
    if (inBreak) breakMs += durMs;
    else playMs += durMs;
    if (ev.eventType === "break") inBreak = true;
    else if (ev.eventType === "resume") inBreak = false;
    currentStart = ev.occurredAt;
  }
  const last = events[events.length - 1];
  if (last.eventType !== "end" && last.eventType !== "force_end") {
    const durMs = Date.now() - new Date(last.occurredAt).getTime();
    if (inBreak) breakMs += durMs;
    else playMs += durMs;
  }
  return {
    playMinutes: Math.max(0, Math.floor(playMs / 60000)),
    breakMinutes: Math.max(0, Math.floor(breakMs / 60000)),
  };
}
