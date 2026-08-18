"use client";

import { useMemo, useState } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import {
  formatJstDate,
  getPlayerById,
  getRoomById,
  getSessionEvents,
} from "@/lib/mock-store/selectors";
import type { MockState, Session, SessionEvent } from "@/lib/mock-store/types";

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
function computeRateBuckets(
  state: MockState,
  session: Session,
  rangeFrom: Date,
  rangeTo: Date
): RateBucket[] {
  const events = getSessionEvents(state, session.id);
  if (events.length === 0) return [];

  // セグメントを作る: 連続する区間を eventType に応じて play/break に分類。
  // 途中で transfer / seat_change / start があればレート情報を更新。
  type Seg = { from: Date; to: Date; isPlay: boolean; rateLabel: string; rateAmountMinor: number };
  const segments: Seg[] = [];
  let currentRateLabel = session.currentRateLabel ?? "";
  let currentRateAmount = session.currentRateAmountMinor ?? 0;
  let isPlay = true;
  let segStart = new Date(events[0].occurredAt);

  // 初期イベント（start）からレート情報を取得
  const first = events[0];
  if (first.rateLabel) currentRateLabel = first.rateLabel;
  if (first.rateAmountMinor !== undefined) currentRateAmount = first.rateAmountMinor;

  for (let i = 1; i < events.length; i++) {
    const ev = events[i];
    const segEnd = new Date(ev.occurredAt);
    segments.push({
      from: segStart,
      to: segEnd,
      isPlay,
      rateLabel: currentRateLabel,
      rateAmountMinor: currentRateAmount,
    });
    // 次セグメント
    if (ev.eventType === "break") isPlay = false;
    else if (ev.eventType === "resume") isPlay = true;
    if (ev.rateLabel) currentRateLabel = ev.rateLabel;
    if (ev.rateAmountMinor !== undefined) currentRateAmount = ev.rateAmountMinor;
    segStart = segEnd;
  }

  // completedの場合はendedAtまで必要だが、eventsにend/force_endが入っているはずなので上で終端される
  // 集計
  const bucketMap = new Map<string, RateBucket>();
  for (const seg of segments) {
    if (!seg.isPlay) continue;
    const segFrom = seg.from.getTime();
    const segTo = seg.to.getTime();
    const clippedFrom = Math.max(segFrom, rangeFrom.getTime());
    const clippedTo = Math.min(segTo, rangeTo.getTime());
    if (clippedTo <= clippedFrom) continue;
    const minutes = (clippedTo - clippedFrom) / 60000;
    const key = `${seg.rateLabel}__${seg.rateAmountMinor}`;
    const existing = bucketMap.get(key);
    if (existing) {
      bucketMap.set(key, {
        ...existing,
        minutes: existing.minutes + minutes,
      });
    } else {
      bucketMap.set(key, {
        rateLabel: seg.rateLabel,
        rateAmountMinor: seg.rateAmountMinor,
        minutes,
      });
    }
  }
  return Array.from(bucketMap.values());
}

function sumBuckets(buckets: RateBucket[]): number {
  return buckets.reduce(
    (sum, b) => sum + Math.round((b.rateAmountMinor * b.minutes) / 60),
    0
  );
}

// 最小単位(minor)を表示用にカンマ区切り整数表示。
function formatMinor(n: number, currencyCode: string | undefined): string {
  return `${n.toLocaleString()} ${currencyCode ?? ""}`.trim();
}

export default function ShopBillingPage() {
  const { state } = useMockStore();
  const [period, setPeriod] = useState<Period>("this_month");
  const [customFrom, setCustomFrom] = useState(() => dateInputValue(startOfMonth(new Date())));
  const [customTo, setCustomTo] = useState(() => dateInputValue(new Date()));

  if (state.auth.role !== "shop_staff") return null;
  const roomId = state.auth.roomId;

  const room = getRoomById(state, roomId);
  const country = room ? state.countries.find((c) => c.id === room.countryId) : undefined;
  const currencyCode = country?.currencyCode;

  const range = useMemo(
    () => getPeriodRange(period, customFrom, customTo),
    [period, customFrom, customTo]
  );

  const billingRows: PlayerBilling[] = useMemo(() => {
    // 完了済みセッション（completed / force_closed）を対象
    const targets = state.sessions.filter(
      (s) => s.roomId === roomId && (s.status === "completed" || s.status === "force_closed")
    );

    const perPlayer = new Map<string, PlayerBilling>();
    for (const s of targets) {
      const buckets = computeRateBuckets(state, s, range.from, range.to);
      if (buckets.length === 0) continue;
      const amount = sumBuckets(buckets);
      if (amount <= 0) continue;
      const existing = perPlayer.get(s.playerId);
      if (existing) {
        const mergedBuckets = buckets.reduce<RateBucket[]>((acc, b) => {
          const idx = acc.findIndex(
            (x) => x.rateLabel === b.rateLabel && x.rateAmountMinor === b.rateAmountMinor
          );
          if (idx >= 0) {
            return [
              ...acc.slice(0, idx),
              { ...acc[idx], minutes: acc[idx].minutes + b.minutes },
              ...acc.slice(idx + 1),
            ];
          }
          return [...acc, b];
        }, existing.buckets);
        perPlayer.set(s.playerId, {
          ...existing,
          totalAmountMinor: existing.totalAmountMinor + amount,
          buckets: mergedBuckets,
        });
      } else {
        const player = getPlayerById(state, s.playerId);
        perPlayer.set(s.playerId, {
          playerId: s.playerId,
          playerName: player?.screenName ?? s.playerId,
          totalAmountMinor: amount,
          buckets,
        });
      }
    }
    return Array.from(perPlayer.values()).sort((a, b) => b.totalAmountMinor - a.totalAmountMinor);
  }, [state, roomId, range]);

  const grandTotal = billingRows.reduce((sum, r) => sum + r.totalAmountMinor, 0);

  return (
    <PageContainer>
      <PageHeader
        title="支払金額"
        description="自店舗が管理側に支払うべき金額（地域通貨）。完了セッションを元に自動計算（モック）"
      />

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
                <label className="block text-[12px] font-bold text-[#9CA3AF] mb-1">開始</label>
                <Input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
              </div>
              <div className="min-w-0">
                <label className="block text-[12px] font-bold text-[#9CA3AF] mb-1">終了</label>
                <Input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} />
              </div>
            </div>
          )}
          <div className="break-words text-[12px] leading-5 text-[#9CA3AF] md:ml-auto md:text-right">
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
                <div className="text-[11px] text-[#6B7280]">ID: {r.playerId}</div>
              </TD>
              <TD>
                <div className="flex flex-wrap gap-2">
                  {r.buckets.map((b, i) => (
                    <span
                      key={`${r.playerId}-${i}`}
                      className="inline-flex items-center gap-1 text-[12px] bg-[#22262E] text-[#93B5FF] rounded-[1px] px-2 h-6"
                    >
                      <span className="font-bold">{b.rateLabel || "-"}</span>
                      <span>×</span>
                      <span className="tabular-nums">{(b.minutes / 60).toFixed(2)}h</span>
                    </span>
                  ))}
                </div>
              </TD>
              <TD className="text-right tabular-nums font-bold text-[#E5E7EB]">
                {formatMinor(r.totalAmountMinor, currencyCode)}
              </TD>
            </TR>
          ))}
        </TBody>
        {billingRows.length > 0 && (
          <tfoot className="bg-[#1E2A4A]">
            <tr className="border-t-2 border-[#3B72E8]">
              <td className="px-3 py-3 font-bold text-[#93B5FF]" colSpan={2}>
                合計
              </td>
              <td className="px-3 py-3 text-right font-bold text-[18px] tabular-nums text-[#93B5FF]">
                {formatMinor(grandTotal, currencyCode)}
              </td>
            </tr>
          </tfoot>
        )}
      </DataTable>
    </PageContainer>
  );
}
