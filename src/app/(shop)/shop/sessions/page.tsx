"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Input, Select } from "@/components/ui/input";
import { formatMinutes } from "@/lib/time/format";
import { formatStoreDateTimeYmd } from "@/lib/time/store-time";
import { fetchJson } from "@/lib/api/fetch-json";
import { FALLBACK_TIMEZONE, addDays, dateKey } from "@/lib/time/zoned-date";
import { LoadErrorBanner } from "@/components/ui/load-error-banner";

type SessionRow = {
  id: string;
  playerName: string;
  playerRealName: string;
  status: string;
  startedAt: string;
  endedAt: string | null;
  totalPlayMinutes: number | null;
  totalBreakMinutes: number | null;
  currentRateLabel: string | null;
  endRequestAt: string | null;
};

type SessionList = { sessions?: SessionRow[]; total?: number; hasMore?: boolean; roomTimezone?: string | null };

const statusTone: Record<string, "info" | "warning" | "success" | "danger"> = {
  active: "info", on_break: "warning", completed: "success", force_closed: "danger",
};
const statusLabel: Record<string, string> = {
  active: "稼働中", on_break: "休憩中", completed: "完了", force_closed: "強制終了", voided: "取消",
};

type PeriodPreset = "all" | "this_month" | "last_month";

const PERIOD_PRESETS: ReadonlyArray<readonly [PeriodPreset, string]> = [
  ["all", "全期間"],
  ["this_month", "今月"],
  ["last_month", "先月"],
];

function monthStart(value: string): string {
  return `${value.slice(0, 8)}01`;
}

// 一覧 API は日付を店舗の国の暦日として扱うため、月の範囲も店舗の国の時刻で決める。
function presetRange(preset: PeriodPreset, timezone: string): { from: string; to: string } {
  if (preset === "all") return { from: "", to: "" };
  const thisMonthStart = monthStart(dateKey(Date.now(), timezone));
  if (preset === "this_month") {
    const nextMonthStart = monthStart(addDays(thisMonthStart, 31));
    return { from: thisMonthStart, to: addDays(nextMonthStart, -1) };
  }
  const lastMonthEnd = addDays(thisMonthStart, -1);
  return { from: monthStart(lastMonthEnd), to: lastMonthEnd };
}

export default function ShopSessionsPage() {
  const { data: sessionData, status } = useSession();
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ key: string; data: SessionList | null; error: string | null } | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  // 店舗の国のタイムゾーン。API がログイン中の店舗から決めて返す。
  const [roomTimezone, setRoomTimezone] = useState<string | null>(null);
  const periodTimezone = roomTimezone || FALLBACK_TIMEZONE;

  function changeDateFrom(value: string) {
    setDateFrom(value);
    if (value && dateTo && value > dateTo) setDateTo(value);
  }

  function changeDateTo(value: string) {
    setDateTo(value);
    if (value && dateFrom && value < dateFrom) setDateFrom(value);
  }

  function applyPreset(preset: PeriodPreset) {
    const range = presetRange(preset, periodTimezone);
    setDateFrom(range.from);
    setDateTo(range.to);
  }

  const activePreset = PERIOD_PRESETS.find(([preset]) => {
    const range = presetRange(preset, periodTimezone);
    return range.from === dateFrom && range.to === dateTo;
  })?.[0];

  const params = new URLSearchParams();
  if (statusFilter !== "all") params.set("status", statusFilter);
  if (dateFrom) params.set("from", dateFrom);
  if (dateTo) params.set("to", dateTo);
  const query = params.toString();
  const queryKey = status === "authenticated" && sessionData?.user?.role === "shop_staff"
    ? JSON.stringify([sessionData.user.id, sessionData.user.scopeId, query, retry]) : null;

  // 絞り込みはサーバー側で行い、条件・利用者が変わった後の応答を破棄する。
  useEffect(() => {
    if (!queryKey) return;
    let cancelled = false;
    fetchJson<SessionList>(
      `/api/sessions/shop-list${query ? `?${query}` : ""}`,
    )
      .then((data) => {
        if (cancelled) return;
        setResult({ key: queryKey, data, error: null });
        if (data?.roomTimezone !== undefined) setRoomTimezone(data.roomTimezone ?? null);
      })
      .catch((error: unknown) => {
        if (!cancelled) setResult({ key: queryKey, data: null, error: error instanceof Error ? error.message : "読み込みに失敗しました" });
      });
    return () => { cancelled = true; };
  }, [queryKey, query]);

  const currentResult = queryKey && result?.key === queryKey ? result : null;
  const loading = status === "loading" || Boolean(queryKey && !currentResult);
  const loadError = currentResult?.error;
  const sessions = currentResult?.data?.sessions ?? [];
  const total = currentResult?.data?.total ?? sessions.length;
  const hasMore = Boolean(currentResult?.data?.hasMore);

  if (sessionData?.user?.role !== "shop_staff") return null;

  return (
    <PageContainer>
      <PageHeader title="稼働履歴" description="自店舗で発生したセッションの一覧。詳細から稼働情報とタイムラインを確認できます" />

      <Card className="mb-5 border-[color:var(--line)] bg-[color:var(--surface-1)] !p-4 sm:!p-5">
        <div className="grid grid-cols-1 items-end gap-4 md:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_auto]">
          <div className="min-w-0">
            <label className="block text-[12px] font-bold text-[color:var(--ink-3)] mb-1">ステータス</label>
            <Select aria-label="ステータス" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">全て</option>
              <option value="active">稼働中</option>
              <option value="on_break">休憩中</option>
              <option value="completed">完了</option>
              <option value="force_closed">強制終了</option>
              <option value="voided">取消</option>
            </Select>
          </div>
          <fieldset className="min-w-0">
            <legend className="mb-1 text-[12px] font-bold text-[color:var(--ink-3)]">期間（セッションの開始日・店舗の現地時刻）</legend>
            <div className="mb-2 flex flex-wrap gap-2">
              {PERIOD_PRESETS.map(([preset, label]) => (
                <Button
                  key={preset}
                  size="sm"
                  variant={activePreset === preset ? "primary" : "secondary"}
                  aria-pressed={activePreset === preset}
                  onClick={() => applyPreset(preset)}
                >
                  {label}
                </Button>
              ))}
            </div>
            {/* スマホでは日付欄を縦に並べ、1 欄の幅を確保する（横並びだと 320px で値が欠ける）。 */}
            <div className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
              <div className="min-w-0">
                <label htmlFor="session-period-from" className="mb-1 block text-[11px] text-[color:var(--ink-4)]">開始日</label>
                <Input
                  id="session-period-from"
                  type="date"
                  value={dateFrom}
                  max={dateTo || undefined}
                  onChange={(e) => changeDateFrom(e.target.value)}
                  aria-label="期間（開始日）"
                />
              </div>
              <span aria-hidden="true" className="hidden h-11 items-center text-[color:var(--ink-3)] sm:flex">〜</span>
              <div className="min-w-0">
                <label htmlFor="session-period-to" className="mb-1 block text-[11px] text-[color:var(--ink-4)]">終了日</label>
                <Input
                  id="session-period-to"
                  type="date"
                  value={dateTo}
                  min={dateFrom || undefined}
                  onChange={(e) => changeDateTo(e.target.value)}
                  aria-label="期間（終了日）"
                />
              </div>
            </div>
          </fieldset>
          <div>
            <Button variant="ghost" onClick={() => { setStatusFilter("all"); applyPreset("all"); }}>
              条件クリア
            </Button>
          </div>
        </div>
      </Card>

      {loadError && (
        <LoadErrorBanner message={loadError} onRetry={() => setRetry(value => value + 1)} disabled={loading} />
      )}

      {!loading && !loadError && (
        <p className="mb-3 text-[12px] text-[color:var(--ink-3)]">
          {`該当 ${total.toLocaleString()} 件`}
          {hasMore && `（新しい順に ${sessions.length} 件を表示しています。期間を絞り込んでください）`}
        </p>
      )}

      {loading ? (
        <p className="text-[13px] text-[color:var(--ink-4)] py-8 text-center">読み込み中...</p>
      ) : !loadError && currentResult?.data ? (
        <DataTable paginated stickyActions>
          <THead>
            <TR>
              <TH><span className="relative top-0.5">プレイヤー</span></TH>
              <TH><span className="relative top-0.5">レート</span></TH>
              <TH title="店舗の現地時刻"><span className="relative top-0.5">開始（現地時刻）</span></TH>
              <TH><span className="relative top-0.5">合計時間（稼働 / 休憩）</span></TH>
              <TH><span className="relative top-0.5">ステータス</span></TH>
              <TH className="text-right"><span className="relative top-0.5">操作</span></TH>
            </TR>
          </THead>
          <TBody>
            {sessions.length === 0 && <EmptyRow colSpan={6}>該当するセッションがありません</EmptyRow>}
            {sessions.map((s) => (
              <TR key={s.id}>
                <TD>
                  <div className="font-bold">{s.playerName}</div>
                  <div className="text-[11px] text-[color:var(--ink-4)]">{s.playerRealName}</div>
                </TD>
                <TD>{s.currentRateLabel ?? "-"}</TD>
                <TD>{formatStoreDateTimeYmd(s.startedAt, roomTimezone)}</TD>
                <TD className="tabular-nums">
                  {formatMinutes(s.totalPlayMinutes ?? 0)} / {formatMinutes(s.totalBreakMinutes ?? 0)}
                </TD>
                <TD>
                  <StatusTag tone={statusTone[s.status] ?? "neutral"}>{statusLabel[s.status] ?? s.status}</StatusTag>
                  {s.endRequestAt && (
                    <div className="mt-1 text-[10px] font-bold text-[#D97706]">
                      時刻修正依頼: {formatStoreDateTimeYmd(s.endRequestAt, roomTimezone)}
                    </div>
                  )}
                </TD>
                <TD className="text-right">
                  {/* インラインのままだと a のタップ領域が 52×17px しかないため、ボタンと同じ箱にする。 */}
                  <Link href={`/shop/sessions/${s.id}`} className="inline-flex items-stretch" style={{ minHeight: 44 }}>
                    <Button size="sm" variant="secondary">詳細</Button>
                  </Link>
                </TD>
              </TR>
            ))}
          </TBody>
        </DataTable>
      ) : null}
    </PageContainer>
  );
}
