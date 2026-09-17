"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PlayerPlayTimeSummary, PlayTimePromoSummary } from "@/lib/sessions/play-time-summary";
import { BORDER, DARK, PINK, SURFACE_MUTED, ACCENT } from "@/lib/theme";

function formatDuration(value: number) {
  const totalMinutes = Math.max(0, Math.floor(value));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}時間${minutes > 0 ? `${minutes}分` : ""}` : `${minutes}分`;
}

function estimatePoints(minutes: number) {
  // 10分につき10pt計算（標準的なポイント還元率）
  const safeMinutes = Math.max(0, Math.floor(minutes));
  return Math.floor(safeMinutes / 10) * 10;
}

export function ActivePromotionProgress({
  playerId,
  currentPlayMinutes,
}: {
  playerId: string;
  currentPlayMinutes: number;
}) {
  const [promotionState, setPromotionState] = useState<{
    ownerId: string;
    data: PlayTimePromoSummary[] | null;
    error: string;
    loading: boolean;
  }>({ ownerId: playerId, data: null, error: "", loading: true });
  const requestGeneration = useRef(0);
  const inFlightRequest = useRef<{
    ownerId: string;
    generation: number;
    controller: AbortController;
  } | null>(null);
  const currentOwner = useRef(playerId);
  currentOwner.current = playerId;

  const isCurrentOwner = promotionState.ownerId === playerId;
  const promotions = isCurrentOwner ? promotionState.data : null;
  const error = isCurrentOwner ? promotionState.error : "";
  const loading = isCurrentOwner ? promotionState.loading : true;

  const load = useCallback(async () => {
    const ownerId = playerId;
    if (inFlightRequest.current?.ownerId === ownerId) return;
    const generation = ++requestGeneration.current;
    inFlightRequest.current?.controller.abort();
    const controller = new AbortController();
    const token = { ownerId, generation, controller };
    inFlightRequest.current = token;
    setPromotionState((current) => current.ownerId === ownerId
      ? { ...current, loading: true }
      : { ownerId, data: null, error: "", loading: true });
    try {
      const response = await fetch(
        `/api/players/play-time-summary?playerId=${encodeURIComponent(ownerId)}`,
        { cache: "no-store", signal: controller.signal },
      );
      if (!response.ok) throw new Error("Failed to load promotion progress");
      const data = (await response.json()) as PlayerPlayTimeSummary;
      if (inFlightRequest.current !== token || generation !== requestGeneration.current || currentOwner.current !== ownerId) return;
      setPromotionState({
        ownerId,
        data: data.promotions.filter((promotion) => promotion.includesActive),
        error: "",
        loading: false,
      });
    } catch {
      if (controller.signal.aborted || inFlightRequest.current !== token || generation !== requestGeneration.current || currentOwner.current !== ownerId) return;
      setPromotionState((current) => current.ownerId === ownerId
        ? { ...current, error: "プロモーション情報を取得できませんでした", loading: false }
        : { ownerId, data: null, error: "プロモーション情報を取得できませんでした", loading: false });
    } finally {
      if (inFlightRequest.current === token) inFlightRequest.current = null;
    }
  }, [playerId]);

  useEffect(() => {
    // 着席中の全端末が10秒ごとに重い集計を叩いていた。
    // 60秒間隔かつ前面表示のときだけに落とす。
    const tick = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      void load();
    };
    tick();
    const timer = window.setInterval(tick, 60_000);
    return () => {
      requestGeneration.current += 1;
      if (inFlightRequest.current?.ownerId === playerId) {
        inFlightRequest.current.controller.abort();
        inFlightRequest.current = null;
      }
      window.clearInterval(timer);
    };
  }, [load, playerId]);

  if (error && (!promotions || promotions.length === 0)) {
    return (
      <section className="mb-6 rounded-[6px] border p-4 text-[12px]" style={{ borderColor: `color-mix(in srgb, var(--accent) 53%, transparent)`, background: SURFACE_MUTED }}>
        <p>{error}</p>
        <button type="button" className="mt-2 font-black" style={{ color: PINK }} onClick={() => void load()} disabled={loading}>
          {loading ? "再試行中..." : "再試行"}
        </button>
      </section>
    );
  }

  if (!promotions || promotions.length === 0) return null;

  return (
    <section
      className="mb-6 overflow-hidden rounded-[6px] border"
      style={{
        borderColor: `color-mix(in srgb, var(--accent) 53%, transparent)`,
        background: SURFACE_MUTED,
      }}
      aria-labelledby="active-promotion-progress-title"
    >
      <div className="border-b px-5 py-3" style={{ borderColor: BORDER }}>
        <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
          MEMBER BENEFIT APPLIED
        </p>
        <h2 id="active-promotion-progress-title" className="mt-1 text-[17px] font-black">
          この稼働は特典に反映中です
        </h2>
        <p className="mt-1 text-[11px] leading-5 opacity-65">
          対象店舗・利用期間内の実プレイ時間だけを自動集計します。休憩時間は含まれません。
        </p>
        {error && (
          <div className="mt-3 rounded border p-2 text-[11px]" style={{ borderColor: `color-mix(in srgb, var(--accent) 40%, transparent)` }}>
            <span>{error}</span>
            <button type="button" className="ml-2 font-black" style={{ color: PINK }} onClick={() => void load()} disabled={loading}>
              {loading ? "再試行中..." : "再試行"}
            </button>
          </div>
        )}
      </div>

      <div className="divide-y" style={{ borderColor: BORDER }}>
        {promotions.map((promotion) => {
          const currentPoints = estimatePoints(currentPlayMinutes);
          const totalPoints = estimatePoints(promotion.totalMinutes);

          return (
            <div key={promotion.applicationId} className="px-5 py-4">
              <p className="text-[14px] font-black">{promotion.promotionTitle}</p>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div className="rounded border p-2.5" style={{ borderColor: `color-mix(in srgb, var(--accent) 27%, transparent)`, background: "rgba(232, 25, 44, 0.08)" }}>
                  {/* opacity で薄めるとコントラスト比が 4.5 を割るため、ink トークンで落とす。 */}
                  <p className="text-[9px] font-black tracking-[0.14em] text-[color:var(--ink-2)]">今回の稼働</p>
                  <p className="mt-0.5 text-[20px] font-black tabular-nums" style={{ color: PINK }}>
                    {formatDuration(currentPlayMinutes)}
                  </p>
                  {/* 狭い画面では見出しと金額の間で折り返す。「+40 pt」は1語として割らない。 */}
                  <div className="mt-1 inline-flex max-w-full flex-wrap items-center gap-x-1 rounded px-2 py-0.5 text-[11px] font-black" style={{ background: ACCENT, color: DARK }}>
                    <span className="whitespace-nowrap">獲得見込み:</span>
                    <span className="whitespace-nowrap">+{currentPoints.toLocaleString()} pt</span>
                  </div>
                </div>

                <div className="rounded border p-2.5" style={{ borderColor: `${BORDER}66`, background: "rgba(var(--overlay-rgb),0.02)" }}>
                  <p className="text-[9px] font-black tracking-[0.14em] text-[color:var(--ink-2)]">特典期間の累計</p>
                  <p className="mt-0.5 text-[20px] font-black tabular-nums">
                    {formatDuration(promotion.totalMinutes)}
                  </p>
                  <div className="mt-1 inline-flex max-w-full flex-wrap items-center gap-x-1 rounded px-2 py-0.5 text-[11px] font-bold text-[color:var(--info-ink)]" style={{ background: "rgba(147, 181, 255, 0.15)" }}>
                    <span className="whitespace-nowrap">累計見込み:</span>
                    <span className="whitespace-nowrap">+{totalPoints.toLocaleString()} pt</span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="border-t px-5 py-3" style={{ borderColor: BORDER }}>
        <Link href="/player/profile" className="inline-flex min-h-6 items-center text-[12px] font-black" style={{ color: PINK }}>
          特典別の月別・日別稼働を見る
        </Link>
      </div>
    </section>
  );
}
