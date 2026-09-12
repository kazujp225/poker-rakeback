"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import type {
  PlayerPlayTimeSummary,
  PlayTimePromoSummary,
} from "@/lib/sessions/play-time-summary";

function formatDuration(value: number) {
  const totalMinutes = Math.max(0, Math.round(value));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes}分`;
  return `${hours}時間${minutes > 0 ? `${minutes}分` : ""}`;
}

function formatDate(value: string) {
  return value.replace(/-/g, "/");
}

function PromoSummaryContent({
  promotion,
  overall = false,
}: {
  promotion: PlayTimePromoSummary;
  overall?: boolean;
}) {
  const [view, setView] = useState<"monthly" | "daily">("monthly");

  useEffect(() => {
    setView("monthly");
  }, [promotion.applicationId]);

  return (
    <>
      <div className={`mt-4 grid gap-3 ${overall ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
        <div className="rounded-[4px] border border-[color:var(--surface-5)] bg-[color:var(--surface-1)] p-4">
          <p className="text-[10px] font-bold tracking-[0.12em] text-[color:var(--ink-3)]">
            {overall ? "全期間の累計" : "特典期間の累計"}
          </p>
          <p className="mt-2 text-[26px] font-bold tabular-nums text-[color:var(--success-ink)]">
            {formatDuration(promotion.totalMinutes)}
          </p>
          {promotion.includesActive && (
            <p className="mt-1 text-[10px] font-bold text-[color:var(--tone-warning-ink)]">
              稼働中セッションを含む・1分ごとに更新
            </p>
          )}
        </div>
        {!overall && <div className="rounded-[4px] border border-[color:var(--surface-5)] bg-[color:var(--surface-1)] p-4">
          <p className="text-[10px] font-bold tracking-[0.12em] text-[color:var(--ink-3)]">集計期間</p>
          <p className="mt-2 text-[14px] font-bold text-[color:var(--ink-1)]">
            {formatDate(promotion.visitStartDate)}
          </p>
          <p className="text-[12px] text-[color:var(--ink-3)]">〜 {formatDate(promotion.visitEndDate)}</p>
        </div>}
        <div className="rounded-[4px] border border-[color:var(--surface-5)] bg-[color:var(--surface-1)] p-4">
          <p className="text-[10px] font-bold tracking-[0.12em] text-[color:var(--ink-3)]">対象店舗</p>
          <p className="mt-2 text-[13px] font-bold leading-5 text-[color:var(--info-ink)]">{promotion.venue}</p>
        </div>
      </div>

      <div className="mt-5 flex gap-2 border-b border-[color:var(--line)] pb-2">
        <Button
          type="button"
          size="sm"
          variant={view === "monthly" ? "primary" : "ghost"}
          onClick={() => setView("monthly")}
        >
          月別
        </Button>
        <Button
          type="button"
          size="sm"
          variant={view === "daily" ? "primary" : "ghost"}
          onClick={() => setView("daily")}
        >
          日別・店舗別
        </Button>
      </div>

      <div className="mt-3">
        {view === "monthly" ? (
          <DataTable>
            <THead>
              <TR>
                <TH>月</TH>
                <TH className="text-right">合計稼働時間</TH>
              </TR>
            </THead>
            <TBody>
              {promotion.monthly.length === 0 && (
                <EmptyRow colSpan={2}>{overall ? "稼働記録はまだありません" : "この特典期間の稼働はまだありません"}</EmptyRow>
              )}
              {promotion.monthly.map((month) => (
                <TR key={month.month}>
                  <TD className="font-bold text-[color:var(--ink-1)]">{formatDate(month.month)}</TD>
                  <TD className="text-right font-bold tabular-nums text-[color:var(--ink-1)]">
                    {formatDuration(month.minutes)}
                  </TD>
                </TR>
              ))}
            </TBody>
          </DataTable>
        ) : (
          <DataTable paginated>
            <THead>
              <TR>
                <TH>日付</TH>
                <TH>店舗</TH>
                <TH>レート</TH>
                <TH>セッション</TH>
                <TH className="text-right">稼働時間</TH>
              </TR>
            </THead>
            <TBody>
              {promotion.daily.length === 0 && (
                <EmptyRow colSpan={5}>{overall ? "稼働記録はまだありません" : "この特典期間の稼働はまだありません"}</EmptyRow>
              )}
              {promotion.daily.map((day) => (
                <TR key={`${day.date}-${day.roomId}-${day.rateLabel}`}>
                  <TD className="whitespace-nowrap font-bold text-[color:var(--ink-1)]">
                    {formatDate(day.date)}
                    {day.includesActive && (
                      <span className="ml-2 text-[9px] font-bold text-[color:var(--tone-warning-ink)]">稼働中</span>
                    )}
                  </TD>
                  <TD>{day.roomName}</TD>
                  <TD>{day.rateLabel}</TD>
                  <TD className="tabular-nums">{`${day.sessionCount}件`}</TD>
                  <TD className="text-right font-bold tabular-nums text-[color:var(--ink-1)]">
                    {formatDuration(day.minutes)}
                  </TD>
                </TR>
              ))}
            </TBody>
          </DataTable>
        )}
      </div>
    </>
  );
}

export function PlayerPlayTimeSummary({
  playerId,
  className = "",
}: {
  playerId: string;
  className?: string;
}) {
  const [summaryState, setSummaryState] = useState<{
    ownerId: string;
    data: PlayerPlayTimeSummary | null;
    loading: boolean;
    error: string;
  }>({ ownerId: playerId, data: null, loading: true, error: "" });
  const [selectedApplicationId, setSelectedApplicationId] = useState("");
  const requestGeneration = useRef(0);
  const requestController = useRef<AbortController | null>(null);
  const currentOwner = useRef(playerId);
  currentOwner.current = playerId;

  const isCurrentOwner = summaryState.ownerId === playerId;
  const summary = isCurrentOwner ? summaryState.data : null;
  const loading = isCurrentOwner ? summaryState.loading : true;
  const error = isCurrentOwner ? summaryState.error : "";

  const loadSummary = useCallback(async (showLoading = false) => {
    if (!playerId) return;
    const ownerId = playerId;
    const generation = ++requestGeneration.current;
    requestController.current?.abort();
    const controller = new AbortController();
    requestController.current = controller;
    if (showLoading) {
      setSummaryState((current) => current.ownerId === ownerId
        ? { ...current, loading: true, error: "" }
        : { ownerId, data: null, loading: true, error: "" });
    }
    try {
      const response = await fetch(
        `/api/players/play-time-summary?playerId=${encodeURIComponent(playerId)}`,
        { cache: "no-store", signal: controller.signal },
      );
      const data = (await response.json()) as PlayerPlayTimeSummary & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "稼働時間を取得できませんでした");
      if (generation !== requestGeneration.current || currentOwner.current !== ownerId) return;
      setSummaryState({ ownerId, data, loading: false, error: "" });
      setSelectedApplicationId((current) =>
        data.promotions.some((promotion) => promotion.applicationId === current)
          ? current
          : data.promotions[0]?.applicationId ?? "",
      );
    } catch {
      if (controller.signal.aborted || generation !== requestGeneration.current || currentOwner.current !== ownerId) return;
      setSummaryState((current) => current.ownerId === ownerId
        ? { ...current, loading: false, error: "稼働時間を取得できませんでした" }
        : { ownerId, data: null, loading: false, error: "稼働時間を取得できませんでした" });
    }
  }, [playerId]);

  useEffect(() => {
    void loadSummary(true);
    const timer = window.setInterval(() => void loadSummary(false), 60_000);
    return () => {
      requestGeneration.current += 1;
      requestController.current?.abort();
      window.clearInterval(timer);
    };
  }, [loadSummary]);

  const selectedPromotion = summary?.promotions.find(
    (promotion) => promotion.applicationId === selectedApplicationId,
  );
  const overallPromotion: PlayTimePromoSummary | null = summary ? {
    applicationId: "__all_play_time__",
    promotionId: null,
    promotionTitle: "全期間の稼働",
    venue: summary.scope === "own_room" ? (summary.scopeRoomName ?? "自店舗") : "記録済みの全店舗",
    visitStartDate: "",
    visitEndDate: "",
    ...summary.overall,
  } : null;

  return (
    <section
      className={`rounded-[5px] border border-[color:var(--surface-5)] bg-transparent p-4 sm:p-5 ${className}`}
      aria-labelledby={`play-time-summary-${playerId}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold tracking-[0.18em] text-[color:var(--accent-ink)]">PLAY TIME</p>
          <h2 id={`play-time-summary-${playerId}`} className="mt-1 text-[20px] font-bold text-[color:var(--ink-1)]">
            稼働時間サマリー
          </h2>
          <p className="mt-1 text-[12px] leading-5 text-[color:var(--ink-3)]">
            全稼働の合計を月別・日別で確認できます。承認済み会員限定特典は期間別にも確認できます。
          </p>
          {summary?.scope === "own_room" && (
            <p className="mt-1 text-[11px] font-bold text-[color:var(--tone-warning-ink)]">
              店舗スタッフには自店舗（{summary.scopeRoomName ?? "-"}）の稼働のみ表示しています。
            </p>
          )}
        </div>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={() => void loadSummary(true)}
          disabled={loading}
        >
          {loading ? "更新中..." : "↻ 更新"}
        </Button>
      </div>

      {error && (
        <div className="mt-4 rounded-[4px] border border-[#dc1e32]/40 bg-[#dc1e32]/10 p-4 text-[13px] text-[color:var(--tone-danger-ink)]">
          {error}
        </div>
      )}

      {loading && !summary ? (
        <p className="py-10 text-center text-[13px] text-[color:var(--ink-4)]">集計中...</p>
      ) : !summary ? null : (
        <div className="mt-4">
          <h3 className="text-[15px] font-bold text-[color:var(--ink-1)]">全期間の稼働時間</h3>
          {overallPromotion && <PromoSummaryContent promotion={overallPromotion} overall />}

          {summary.promotions.length > 0 && <div className="mt-8 border-t border-[color:var(--line)] pt-6">
            <label className="mb-1 block text-[12px] font-bold text-[color:var(--ink-3)]" htmlFor={`promo-summary-${playerId}`}>
              会員限定特典期間別の集計
            </label>
            <Select
              id={`promo-summary-${playerId}`}
              value={selectedApplicationId}
              onChange={(event) => setSelectedApplicationId(event.target.value)}
            >
              {summary.promotions.map((promotion) => (
                <option key={promotion.applicationId} value={promotion.applicationId}>
                  {promotion.promotionTitle}（{formatDate(promotion.visitStartDate)}〜{formatDate(promotion.visitEndDate)}）
                </option>
              ))}
            </Select>
            {selectedPromotion && <PromoSummaryContent promotion={selectedPromotion} />}
          </div>}
        </div>
      )}
    </section>
  );
}
