"use client";

import { useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { isRealIsoDate } from "@/lib/validations/date-range";
import {
  getShopBillingSummary,
  type ShopBillingSummary,
} from "@/lib/actions/sessions";
import { LoadErrorBanner } from "@/components/ui/load-error-banner";
import { getShopStoreTimezone } from "@/lib/actions/shop-store-timezone";
import { storeMonthRange, storeToday } from "@/lib/time/store-month-range";

type RateBucket = {
  rateLabel: string;
  rateAmountMinor: number;
  minutes: number;
};

type PlayerBilling = {
  playerId: string;
  playerName: string;
  totalAmountMinor: number;
  buckets: RateBucket[];
};

type Period = "this_month" | "last_month" | "custom";

function nextCalendarDay(value: string): string {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

function customRangeError(from: string, to: string): string | null {
  if (!from || !to) return "開始日と終了日を入力してください";
  if (!isRealIsoDate(from) || !isRealIsoDate(to)) return "実在する日付を入力してください";
  if (from > to) return "開始日は終了日以前にしてください";
  if (!isRealIsoDate(nextCalendarDay(to))) return "終了日を短くしてください";
  return null;
}

// 月の範囲は端末の時刻ではなく、店舗の国の暦日で決める（サーバーも店舗の国の暦日で集計する）。
function getPeriodRange(
  period: Period,
  customFrom: string,
  customTo: string,
  timezone: string | null,
): { from: string; to: string; inclusiveTo: string } | null {
  if (period === "this_month") return storeMonthRange(Date.now(), timezone);
  if (period === "last_month") return storeMonthRange(Date.now(), timezone, -1);
  if (customRangeError(customFrom, customTo)) return null;
  return { from: customFrom, to: nextCalendarDay(customTo), inclusiveTo: customTo };
}

// 指定セッションの完了イベントを、期間内だけクリップしてレート別の稼働分数を返す
// 最小単位(minor)を表示用にカンマ区切り整数表示。
function formatMinor(n: number, currencyCode: string | undefined): string {
  return `${n.toLocaleString()} ${currencyCode ?? ""}`.trim();
}

export default function ShopBillingPage() {
  const { data: sessionData, status } = useSession();
  const isShopStaff = sessionData?.user?.role === "shop_staff";
  const roomId = sessionData?.user?.scopeId ?? "";
  const [period, setPeriod] = useState<Period>("this_month");
  // 店舗の国のタイムゾーン。読み込むまで期間を確定しない（undefined = 未取得）。
  const [roomTimezone, setRoomTimezone] = useState<string | null | undefined>(undefined);
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    summary: ShopBillingSummary | null;
    error: string | null;
  } | null>(null);

  useEffect(() => {
    if (status !== "authenticated" || !isShopStaff) return;
    let cancelled = false;
    getShopStoreTimezone()
      .catch(() => null)
      .then((timezone) => {
        if (cancelled) return;
        setRoomTimezone(timezone);
        // カスタム期間の初期値も店舗の国の「今月1日〜今日」にする。
        const today = storeToday(Date.now(), timezone);
        setCustomFrom((value) => value || `${today.slice(0, 8)}01`);
        setCustomTo((value) => value || today);
      });
    return () => { cancelled = true; };
  }, [status, isShopStaff, roomId]);

  const timezoneReady = roomTimezone !== undefined;
  const range = useMemo(
    () => (timezoneReady ? getPeriodRange(period, customFrom, customTo, roomTimezone ?? null) : null),
    [timezoneReady, period, customFrom, customTo, roomTimezone]
  );

  const inputError = period === "custom" && timezoneReady ? customRangeError(customFrom, customTo) : null;
  const from = range?.from;
  const to = range?.to;
  const queryKey = status === "authenticated" && isShopStaff && roomId && from && to
    ? JSON.stringify([sessionData?.user?.id, roomId, from, to, retry]) : null;

  useEffect(() => {
    if (!queryKey || !from || !to) return;
    let cancelled = false;
    // 店舗の暦日境界はサーバー側で確定する。古い期間の応答は表示しない。
    getShopBillingSummary(roomId, from, to)
      .then((summary) => {
        if (!cancelled) setResult({ key: queryKey, summary, error: null });
      })
      .catch(() => {
        if (!cancelled) setResult({ key: queryKey, summary: null, error: "支払金額を取得できませんでした。期間を短くするか、再試行してください。" });
      });
    return () => { cancelled = true; };
  }, [queryKey, roomId, from, to]);

  const currentResult = queryKey && result?.key === queryKey ? result : null;
  const summary = currentResult?.summary;
  const loadError = currentResult?.error;
  const loading = Boolean(queryKey && !currentResult) || (isShopStaff && !timezoneReady);

  const currencyCode = summary?.currencyCode ?? undefined;
  const billingRows: PlayerBilling[] = summary?.rows ?? [];

  const grandTotal = summary?.totalAmountMinor ?? 0;

  if (!isShopStaff) return null;

  return (
    <PageContainer>
      <PageHeader
        title="支払金額"
        description="自店舗が管理側に支払うべき金額（地域通貨）。完了セッションを元に自動計算"
      />

      {loadError && (
        <LoadErrorBanner message={loadError} onRetry={() => setRetry(value => value + 1)} disabled={loading} />
      )}

      <Card className="mb-4 !p-3">
        <div className="flex flex-col gap-3 md:flex-row md:items-end">
          <div className="grid grid-cols-3 gap-2">
            <Button
              size="sm"
              variant={period === "this_month" ? "primary" : "secondary"}
              onClick={() => setPeriod("this_month")}
            >
              今月
            </Button>
            <Button
              size="sm"
              variant={period === "last_month" ? "primary" : "secondary"}
              onClick={() => setPeriod("last_month")}
            >
              先月
            </Button>
            <Button
              size="sm"
              variant={period === "custom" ? "primary" : "secondary"}
              onClick={() => setPeriod("custom")}
            >
              カスタム
            </Button>
          </div>
          {period === "custom" && (
            <div className="grid w-full grid-cols-1 items-end gap-3 sm:grid-cols-2 md:w-auto">
              <div className="min-w-0">
                <label htmlFor="billing-from" className="block text-[12px] font-bold text-[color:var(--ink-3)] mb-1">開始</label>
                <Input id="billing-from" type="date" value={customFrom} aria-invalid={Boolean(inputError)} aria-describedby={inputError ? "billing-period-error" : undefined} onChange={(e) => setCustomFrom(e.target.value)} />
              </div>
              <div className="min-w-0">
                <label htmlFor="billing-to" className="block text-[12px] font-bold text-[color:var(--ink-3)] mb-1">終了</label>
                <Input id="billing-to" type="date" value={customTo} aria-invalid={Boolean(inputError)} aria-describedby={inputError ? "billing-period-error" : undefined} onChange={(e) => setCustomTo(e.target.value)} />
              </div>
            </div>
          )}
          {range && <div className="break-words text-[12px] leading-5 text-[color:var(--ink-3)] md:ml-auto md:text-right">
            集計範囲: {range.from.replaceAll("-", "/")} 〜 {range.inclusiveTo.replaceAll("-", "/")}（店舗の現地時刻）
          </div>}
        </div>
      </Card>

      {inputError && <p id="billing-period-error" role="alert" className="mb-4 text-sm text-[color:var(--danger-ink)]">{inputError}</p>}
      {loading && <p role="status" className="py-4 text-sm">支払金額を読み込み中…</p>}
      {summary && <DataTable paginated>
        <THead>
          <TR>
            <TH>プレイヤー</TH>
            <TH>レート別稼働（時間）</TH>
            <TH className="text-right">金額</TH>
          </TR>
        </THead>
        <TBody>
          {billingRows.length === 0 && (
            <EmptyRow colSpan={3}>期間内に対象となる稼働がありません</EmptyRow>
          )}
          {billingRows.map((r) => (
            <TR key={r.playerId}>
              <TD>
                <div className="font-bold">{r.playerName}</div>
                <div className="text-[11px] text-[color:var(--ink-4)]">ID: {r.playerId}</div>
              </TD>
              <TD>
                <div className="flex flex-wrap gap-2">
                  {r.buckets.map((b, i) => (
                    <span
                      key={`${r.playerId}-${i}`}
                      className="inline-flex items-center gap-1 text-[12px] bg-[color:var(--surface-4)] text-[color:var(--info-ink)] rounded-[1px] px-2 h-6"
                    >
                      <span className="font-bold">{b.rateLabel || "-"}</span>
                      <span>×</span>
                      <span className="tabular-nums">{(b.minutes / 60).toFixed(2)}h</span>
                    </span>
                  ))}
                </div>
              </TD>
              <TD className="text-right tabular-nums font-bold text-[color:var(--ink-1)]">
                {formatMinor(r.totalAmountMinor, currencyCode)}
              </TD>
            </TR>
          ))}
        </TBody>
        {billingRows.length > 0 && (
          <tfoot className="bg-[color:var(--tone-info-bg)]">
            <tr className="border-t-2 border-[#3B72E8]">
              <td className="px-3 py-3 font-bold text-[color:var(--info-ink)]" colSpan={2}>
                合計
              </td>
              <td className="px-3 py-3 text-right font-bold text-[18px] tabular-nums text-[color:var(--info-ink)]">
                {formatMinor(grandTotal, currencyCode)}
              </td>
            </tr>
          </tfoot>
        )}
      </DataTable>}
    </PageContainer>
  );
}
