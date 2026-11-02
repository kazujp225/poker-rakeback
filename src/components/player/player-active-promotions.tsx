"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import type { PlayerPlayTimeSummary, PlayTimePromoSummary } from "@/lib/sessions/play-time-summary";
import { BORDER, INK, PINK, SURFACE_MUTED, DARK, ACCENT } from "@/lib/theme";
import { visitCountryToday } from "@/lib/promo/application-period";

type PromotionMission = {
  totalPoints: number;
  remainingPoints: number;
  earnedPoints: number;
  completedHours: number;
  requiredHours: number;
};

type ActivePromotionApplication = {
  id: string;
  promotionId: string | null;
  promotionTitle: string;
  promotionSummary: string | null;
  promotionImageUrl: string | null;
  promotionVenue: string | null;
  visitStartDate: string;
  visitEndDate: string;
  adminStatus: "pending" | "approved";
  mission: PromotionMission | null;
  countryTimezone?: string | null;
};

// 訪問期間は訪問国の暦日。端末の時刻ではなく、訪問国の「今日」と比べる。
function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function daysRemaining(application: Pick<ActivePromotionApplication, "visitEndDate" | "countryTimezone">) {
  return daysBetween(visitCountryToday(application.countryTimezone), application.visitEndDate);
}

function isWithinVisitPeriod(application: Pick<ActivePromotionApplication, "visitStartDate" | "visitEndDate" | "countryTimezone">) {
  const today = visitCountryToday(application.countryTimezone);
  return application.visitStartDate <= today && today <= application.visitEndDate;
}

function formatDuration(value: number) {
  const totalMinutes = Math.max(0, Math.floor(value));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}時間${minutes > 0 ? `${minutes}分` : ""}` : `${minutes}分`;
}

function formatHours(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function PlayerActivePromotions() {
  const [applications, setApplications] = useState<ActivePromotionApplication[] | null>(null);
  const [progressByApplicationId, setProgressByApplicationId] = useState<Record<string, PlayTimePromoSummary>>({});

  useEffect(() => {
    const controller = new AbortController();

    const load = async () => {
      try {
        const [applicationResponse, summaryResponse] = await Promise.all([
          fetch("/api/promo/me", { cache: "no-store", signal: controller.signal }),
          fetch("/api/players/play-time-summary", { cache: "no-store", signal: controller.signal }),
        ]);
        if (!applicationResponse.ok) throw new Error("Failed to fetch promotions");
        const data = await applicationResponse.json() as { applications?: ActivePromotionApplication[] };
        const active = (data.applications ?? [])
          .filter(
            (application) =>
              application.adminStatus === "approved" &&
              isWithinVisitPeriod(application),
          )
          .sort(
            (a, b) =>
              daysRemaining(a) - daysRemaining(b),
          );
        setApplications(active);

        if (summaryResponse.ok) {
          const summary = await summaryResponse.json() as PlayerPlayTimeSummary;
          setProgressByApplicationId(
            Object.fromEntries(
              summary.promotions.map((promotion) => [promotion.applicationId, promotion]),
            ),
          );
        }
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setApplications([]);
      }
    };

    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, []);

  if (!applications || applications.length === 0) return null;

  return (
    <section
      className="mb-6 overflow-hidden rounded-[8px] border"
      style={{
        borderColor: "rgba(199,80,112,0.55)",
        background:
          "linear-gradient(135deg, rgba(199,80,112,0.18), rgba(var(--overlay-rgb),0.025) 58%)",
      }}
      aria-labelledby="active-promotions-title"
    >
      <div className="flex items-center justify-between gap-3 border-b px-5 py-3" style={{ borderColor: BORDER }}>
        <div>
          <p className="text-[9px] font-black tracking-[0.2em]" style={{ color: PINK }}>
            ACTIVE MEMBER BENEFIT
          </p>
          <h2 id="active-promotions-title" className="mt-1 text-[16px] font-black">
            適用中の特典
          </h2>
        </div>
        <span
          className="rounded-full px-3 py-1 text-[10px] font-black"
          style={{ background: ACCENT, color: DARK }}
        >
          {`${applications.length}件`}
        </span>
      </div>

      <div className="divide-y" style={{ borderColor: BORDER }}>
        {applications.map((application) => {
          const remaining = daysRemaining(application);
          const progress = progressByApplicationId[application.id];
          const isPlaying = progress?.includesActive ?? false;
          const mission = application.mission;
          const content = (
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4 px-5 py-4 sm:flex">
              {application.promotionImageUrl && (
                <div className="relative col-span-2 h-16 w-20 shrink-0 overflow-hidden rounded-[4px]">
                  <Image
                    src={application.promotionImageUrl}
                    alt=""
                    fill
                    sizes="80px"
                    className="object-cover"
                  />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="rounded-full px-2.5 py-0.5 text-[9px] font-black"
                    style={{
                      background:
                        application.adminStatus === "approved" ? "#00772f" : SURFACE_MUTED,
                      color: application.adminStatus === "approved" ? "#fff" : INK,
                    }}
                  >
                    特典適用中
                  </span>
                </div>
                <h3 className="mt-2 break-words text-[14px] font-black">{application.promotionTitle}</h3>
                {application.promotionVenue && (
                  <p className="mt-1 break-words text-[10px] font-bold" style={{ color: PINK }}>
                    会場：{application.promotionVenue}
                  </p>
                )}
                <p className="mt-1 text-[10px] tabular-nums" style={{ color: INK, opacity: 0.5 }}>
                  {application.visitStartDate.replace(/-/g, ".")} — {application.visitEndDate.replace(/-/g, ".")}
                </p>
                <div className="mt-3 grid grid-cols-1 gap-2 border-t pt-3 min-[375px]:grid-cols-3" style={{ borderColor: BORDER }}>
                  <div>
                    <p className="text-[8px] font-black tracking-[0.1em] opacity-45">稼働状況</p>
                    <p className="mt-1 text-[11px] font-black" style={{ color: isPlaying ? "#31C48D" : INK }}>
                      {isPlaying ? "稼働中" : (progress?.totalMinutes ?? 0) > 0 ? "稼働実績あり" : "稼働待ち"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[8px] font-black tracking-[0.1em] opacity-45">期間累計</p>
                    <p className="mt-1 text-[11px] font-black tabular-nums">
                      {formatDuration(progress?.totalMinutes ?? 0)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[8px] font-black tracking-[0.1em] opacity-45">累計ポイント</p>
                    <p className="mt-1 text-[11px] font-black tabular-nums" style={{ color: PINK }}>
                      {mission ? `${mission.earnedPoints.toLocaleString()}pt` : "未設定"}
                    </p>
                  </div>
                </div>
                {mission && (
                  <p className="mt-2 text-[9px] leading-4 opacity-60">
                    ミッション進捗：{formatHours(mission.completedHours)} / {formatHours(mission.requiredHours)}時間
                    ・達成時 {mission.totalPoints.toLocaleString()}pt 確定
                  </p>
                )}
                <p className="mt-2 text-[10px] font-black" style={{ color: PINK }}>
                  特典の詳細・稼働履歴を見る
                </p>
              </div>

              <div className="shrink-0 text-right">
                <p className="text-[9px] font-black tracking-[0.12em]" style={{ color: INK, opacity: 0.5 }}>
                  残り
                </p>
                <p className="mt-0.5 text-[24px] font-black tabular-nums" style={{ color: PINK }}>
                  {remaining === 0 ? "本日" : remaining}
                  {remaining > 0 && <span className="ml-0.5 text-[11px]">日</span>}
                </p>
              </div>
            </div>
          );

          return application.promotionId ? (
            <Link
              key={application.id}
              href={`/promotions/${application.promotionId}`}
              className="block transition-colors hover:bg-[color:rgba(var(--overlay-rgb),0.025)]"
            >
              {content}
            </Link>
          ) : (
            <div key={application.id}>{content}</div>
          );
        })}
      </div>
    </section>
  );
}
