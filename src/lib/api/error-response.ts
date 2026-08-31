import { NextResponse } from "next/server";
import { dashboardApiErrorStatus } from "@/lib/admin/dashboard-data";

/**
 * 認可エラーとDB障害を「0件」に握り潰さず、401 / 403 / 500 で返す。
 *
 * 空配列を200で返すと、権限バグやDB障害が「申請ゼロ」に見えて
 * 承認漏れに直結し、運用上まったく検知できない。
 */
export function apiErrorResponse(scope: string, error: unknown) {
  const status = dashboardApiErrorStatus(error);
  if (status === 500) {
    console.error(`[${scope}]`, error);
  }
  const message =
    status === 401
      ? "ログインが必要です"
      : status === 403
        ? "この操作を行う権限がありません"
        : "データの取得に失敗しました";
  return NextResponse.json({ error: message }, { status });
}
