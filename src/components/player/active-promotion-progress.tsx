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
    const timer = window.setInterval(() => void load(), 60_000);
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
        {promotions.map((promotion) => (
          <div key={promotion.applicationId} className="px-5 py-4">
            <p className="text-[14px] font-black">{promotion.promotionTitle}</p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <p className="text-[9px] font-black tracking-[0.14em] opacity-50">今回の稼働</p>
                <p className="mt-1 text-[20px] font-black tabular-nums" style={{ color: PINK }}>
                  {formatDuration(currentPlayMinutes)}
                </p>
              </div>
              <div>
                <p className="text-[9px] font-black tracking-[0.14em] opacity-50">プロモ期間の累計</p>
                <p className="mt-1 text-[20px] font-black tabular-nums">
                  {formatDuration(promotion.totalMinutes)}
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="border-t px-5 py-3" style={{ borderColor: BORDER }}>
        <Link href="/player/profile" className="text-[12px] font-black" style={{ color: PINK }}>
          プロモ別の月別・日別稼働を見る →
        </Link>
      </div>
    </section>
  );
}
