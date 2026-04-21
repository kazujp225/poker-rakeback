import type { MockState } from "@/lib/mock-store/types";

/** フォールバック: ルールが見つからない場合のデフォルト値 */
const DEFAULT_MINUTES_PER_POINT = 10;

/** 1セッションの継続付与ポイントを計算（純粋関数） */
export function calculateSessionPoints(
  state: MockState,
  playMinutes: number,
  _sessionId: string,
): number {
  // ポイントルールから継続付与型を検索
  const rules = state.pointRules.filter((r) => r.type === "continuous");
  if (rules.length === 0) {
    // フォールバック: デフォルト分数で1ポイント
    return Math.floor(playMinutes / DEFAULT_MINUTES_PER_POINT);
  }
  // 最初のルールを使用（MVP簡易版）
  const rule = rules[0];
  const params = rule.params as { minutesPerPoint?: number };
  const minutesPerPoint = params.minutesPerPoint ?? DEFAULT_MINUTES_PER_POINT;
  return Math.floor(playMinutes / minutesPerPoint);
}

/** プレイヤーの現在残高を取得（applied のみ） */
export function getCurrentBalance(state: MockState, playerId: string): number {
  const entries = state.ledger
    .filter((e) => e.playerId === playerId && e.status === "applied")
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  if (entries.length === 0) return 0;
  return entries[entries.length - 1].balanceAfter;
}
