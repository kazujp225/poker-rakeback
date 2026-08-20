"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { PlayerPlayTimeSummary, PlayTimePromoSummary } from "@/lib/sessions/play-time-summary";
import { BORDER, PINK, SURFACE_MUTED } from "@/lib/theme";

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
  const [promotions, setPromotions] = useState<PlayTimePromoSummary[] | null>(null);

  useEffect(() => {
    let mounted = true;

    const load = async () => {
      try {
        const response = await fetch(
          `/api/players/play-time-summary?playerId=${encodeURIComponent(playerId)}`,
          { cache: "no-store" },
        );
        if (!response.ok) throw new Error("Failed to load promotion progress");
        const data = (await response.json()) as PlayerPlayTimeSummary;
        if (mounted) {
          setPromotions(data.promotions.filter((promotion) => promotion.includesActive));
        }
      } catch {
        if (mounted) setPromotions([]);
      }
    };

    void load();
    const timer = window.setInterval(() => void load(), 10_000);
    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, [playerId]);

  if (!promotions || promotions.length === 0) return null;

  return (
    <section
      className="mb-6 overflow-hidden rounded-[6px] border"
      style={{
        borderColor: `${PINK}88`,
        background: `linear-gradient(135deg, ${PINK}24, ${SURFACE_MUTED})`,
      }}
      aria-labelledby="active-promotion-progress-title"
    >
      <div className="border-b px-5 py-3" style={{ borderColor: BORDER }}>
        <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
          PROMOTION APPLIED
        </p>
        <h2 id="active-promotion-progress-title" className="mt-1 text-[17px] font-black">
          この稼働はプロモに反映中です
        </h2>
        <p className="mt-1 text-[11px] leading-5 opacity-65">
          対象店舗・利用期間内の実プレイ時間だけを自動集計します。休憩時間は含まれません。
        </p>
      </div>

      <div className="divide-y" style={{ borderColor: BORDER }}>
        {promotions.map((promotion) => {
          const currentPoints = estimatePoints(currentPlayMinutes);
          const totalPoints = estimatePoints(promotion.totalMinutes);

          return (
            <div key={promotion.applicationId} className="px-5 py-4">
              <p className="text-[14px] font-black">{promotion.promotionTitle}</p>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div className="rounded border p-2.5" style={{ borderColor: `${PINK}44`, background: "rgba(232, 25, 44, 0.08)" }}>
                  <p className="text-[9px] font-black tracking-[0.14em] opacity-60">今回の稼働</p>
                  <p className="mt-0.5 text-[20px] font-black tabular-nums" style={{ color: PINK }}>
                    {formatDuration(currentPlayMinutes)}
                  </p>
                  <div className="mt-1 inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-black text-[#FFF8F6]" style={{ background: PINK }}>
                    <span>獲得見込み:</span>
                    <span>+{currentPoints.toLocaleString()} pt</span>
                  </div>
                </div>

                <div className="rounded border p-2.5" style={{ borderColor: `${BORDER}66`, background: "rgba(255, 255, 255, 0.02)" }}>
                  <p className="text-[9px] font-black tracking-[0.14em] opacity-60">プロモ期間の累計</p>
                  <p className="mt-0.5 text-[20px] font-black tabular-nums">
                    {formatDuration(promotion.totalMinutes)}
                  </p>
                  <div className="mt-1 inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-bold text-[#93B5FF]" style={{ background: "rgba(147, 181, 255, 0.15)" }}>
                    <span>累計見込み:</span>
                    <span>+{totalPoints.toLocaleString()} pt</span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="border-t px-5 py-3" style={{ borderColor: BORDER }}>
        <Link href="/player/profile" className="text-[12px] font-black" style={{ color: PINK }}>
          プロモ別の月別・日別稼働を見る →
        </Link>
      </div>
    </section>
  );
}
