"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { formatJstDate } from "@/lib/mock-store/selectors";
import {
  getShopBillingSummary,
  type ShopBillingSummary,
} from "@/lib/actions/sessions";
import { LoadErrorBanner } from "@/components/ui/load-error-banner";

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

function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}
function startOfNextMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth() + 1, 1);
}

function dateInputValue(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateInput(value: string, fallback: Date): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return fallback;
  const parsed = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

function getPeriodRange(
  period: Period,
  customFrom: string,
  customTo: string
): { from: Date; to: Date } {
  const now = new Date();
  if (period === "this_month") {
    return { from: startOfMonth(now), to: startOfNextMonth(now) };
  }
  if (period === "last_month") {
    const lm = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return { from: startOfMonth(lm), to: startOfMonth(now) };
  }
  const from = parseDateInput(customFrom, startOfMonth(now));
  const inclusiveTo = parseDateInput(customTo, now);
  const to = new Date(inclusiveTo.getFullYear(), inclusiveTo.getMonth(), inclusiveTo.getDate() + 1);
  return { from, to };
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
  const [customFrom, setCustomFrom] = useState(() => dateInputValue(startOfMonth(new Date())));
  const [customTo, setCustomTo] = useState(() => dateInputValue(new Date()));
  const [summary, setSummary] = useState<ShopBillingSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const range = useMemo(
    () => getPeriodRange(period, customFrom, customTo),
    [period, customFrom, customTo]
  );

  // seed ではなくサーバー集計を使う（mock store だと常に0円になる）。
  const fetchSummary = useCallback(() => {
    if (!roomId) return;
    setLoading(true);
    setLoadError(null);
    // 店舗の暦日境界はサーバー側で店舗の国タイムゾーンから確定するため、
    // ブラウザのタイムゾーンに依存しない日付文字列（Y-M-D）だけを渡す。
    getShopBillingSummary(roomId, dateInputValue(range.from), dateInputValue(range.to))
      .then((result) => setSummary(result))
      .catch((error: unknown) => {
        setLoadError(error instanceof Error ? error.message : "読み込みに失敗しました");
      })
      .finally(() => setLoading(false));
  }, [roomId, range]);

  useEffect(() => {
    if (status === "loading") return;
    fetchSummary();
  }, [status, fetchSummary]);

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
        <LoadErrorBanner message={loadError} onRetry={fetchSummary} disabled={loading} />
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
                <label className="block text-[12px] font-bold text-[color:var(--ink-3)] mb-1">開始</label>
                <Input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
              </div>
              <div className="min-w-0">
                <label className="block text-[12px] font-bold text-[color:var(--ink-3)] mb-1">終了</label>
                <Input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} />
              </div>
            </div>
          )}
          <div className="break-words text-[12px] leading-5 text-[color:var(--ink-3)] md:ml-auto md:text-right">
            集計範囲: {formatJstDate(range.from.toISOString())} 〜 {formatJstDate(new Date(range.to.getTime() - 1).toISOString())}
          </div>
        </div>
      </Card>

      <DataTable paginated>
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
      </DataTable>
    </PageContainer>
  );
}
