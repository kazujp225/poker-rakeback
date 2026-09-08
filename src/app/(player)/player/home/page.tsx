"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { useMockStore } from "@/lib/mock-store/provider";
import { getPlayerBalance } from "@/lib/actions/points";
import { DARK } from "@/lib/theme";
import { useI18n } from "@/lib/i18n";
import {
  getActiveSessionOfPlayer,
  isPlayerOnMission,
  getActiveMissionsForPlayer,
} from "@/lib/mock-store/selectors";
import type { Promotion } from "@/lib/mock-store/types";

/* ────────────────────────────────────────────────────────── */
/*  Utility helpers                                           */
/* ────────────────────────────────────────────────────────── */

function daysUntil(dateStr: string): number {
  const target = new Date(dateStr + "T00:00:00");
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - now.getTime()) / (24 * 3600 * 1000));
}

function getTimeSlotLabel(slot: string): string {
  const labels: Record<string, string> = {
    morning: "午前",
    afternoon: "午後",
    evening: "夕方",
    night: "夜",
  };
  return labels[slot] ?? slot;
}

function formatPlayTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}分`;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function formatDate(value: string | undefined): string {
  return value ? value.slice(0, 10).replace(/-/g, ".") : "";
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

/* ────────────────────────────────────────────────────────── */
/*  SVG Icons (yellow line-art)                               */
/* ────────────────────────────────────────────────────────── */

function IconNews({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="var(--pb-gold, #f1c400)" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2" />
      <path d="M18 14h-8M15 18h-5M10 6h8v4h-8V6Z" />
    </svg>
  );
}

function IconCrown({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="var(--pb-gold, #f1c400)" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 20h20M4 20V10l4 4 4-8 4 8 4-4v10" />
    </svg>
  );
}

function IconActivity({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="var(--pb-gold, #f1c400)" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
    </svg>
  );
}

function IconHeadset({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="var(--pb-gold, #f1c400)" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 16v-4a6 6 0 0 0-12 0v4" />
      <path d="M2 16a2 2 0 0 1 2-2h1v4H4a2 2 0 0 1-2-2ZM22 16a2 2 0 0 0-2-2h-1v4h1a2 2 0 0 0 2-2Z" />
      <path d="M18 20a2 2 0 0 1-2 2h-3" />
    </svg>
  );
}

function IconQuestion({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="var(--pb-gold, #f1c400)" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <path d="M9 9a3 3 0 0 1 5.12 2.13c0 1.59-2.12 2.37-2.12 2.37M12 17h.01" />
    </svg>
  );
}

function IconMail({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="var(--pb-gold, #f1c400)" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    </svg>
  );
}

function IconBook({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="var(--pb-gold, #f1c400)" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2ZM22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7Z" />
    </svg>
  );
}

function IconFile({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="var(--pb-gold, #f1c400)" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
      <path d="M14 2v6h6M16 13H8M16 17H8M10 9H8" />
    </svg>
  );
}

/* ────────────────────────────────────────────────────────── */
/*  Decorative gold curve SVG under BANANA                    */
/* ────────────────────────────────────────────────────────── */

function GoldCurve() {
  return (
    <svg
      aria-hidden="true"
      width="280"
      height="16"
      viewBox="0 0 280 16"
      fill="none"
      style={{ display: "block", marginTop: 4 }}
    >
      <path
        d="M0 8 Q60 16 140 8 Q220 0 280 8"
        stroke="url(#gold-curve-grad)"
        strokeWidth="1.5"
        fill="none"
      />
      <defs>
        <linearGradient id="gold-curve-grad" x1="0" y1="0" x2="280" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#DAA520" stopOpacity="0.8" />
          <stop offset="50%" stopColor="#FFD700" stopOpacity="0.6" />
          <stop offset="100%" stopColor="#DAA520" stopOpacity="0.1" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/* ────────────────────────────────────────────────────────── */
/*  Dashboard Card wrapper                                    */
/* ────────────────────────────────────────────────────────── */

function DashboardCard({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`overflow-hidden ${className}`}
      style={{
        background: "linear-gradient(180deg, rgba(15,20,25,0.98), rgba(8,12,16,0.98))",
        border: "1px solid var(--pb-border)",
        borderRadius: 6,
      }}
    >
      {children}
    </div>
  );
}

function CardHeader({
  icon,
  title,
  actionLabel,
  actionHref,
}: {
  icon: React.ReactNode;
  title: string;
  actionLabel?: string;
  actionHref?: string;
}) {
  return (
    <div
      className="flex items-center justify-between gap-3 px-4 py-3"
      style={{ borderBottom: "1px solid var(--pb-border)" }}
    >
      <div className="flex items-center gap-2">
        {icon}
        <h2 className="text-[15px] font-bold" style={{ color: "var(--pb-text, #f5f3ed)" }}>
          {title}
        </h2>
      </div>
      {actionLabel && actionHref && (
        <Link
          href={actionHref}
          className="group flex items-center gap-1 text-[11px] font-bold transition-colors duration-150"
          style={{ color: "var(--pb-gold, #f1c400)" }}
        >
          {actionLabel}
          <span
            aria-hidden="true"
            className="inline-block transition-transform duration-150 group-hover:translate-x-1"
          >
            &rarr;
          </span>
        </Link>
      )}
    </div>
  );
}

/* ────────────────────────────────────────────────────────── */
/*  Hero Section                                              */
/* ────────────────────────────────────────────────────────── */

function PlayerHero({
  nextAvailability,
  monthlyPlayMinutes,
  monthlySessionCount,
  pointsBalance,
  locale,
}: {
  nextAvailability: {
    startDate: string;
    timeSlot: string;
  } | null;
  monthlyPlayMinutes: number;
  monthlySessionCount: number;
  pointsBalance: number | null;
  locale: string;
}) {
  const nextDateDisplay = nextAvailability
    ? (() => {
        const d = new Date(nextAvailability.startDate + "T00:00:00");
        return `${d.getMonth() + 1}.${d.getDate()}`;
      })()
    : "--";

  const nextDayOfWeek = nextAvailability
    ? (() => {
        const d = new Date(nextAvailability.startDate + "T00:00:00");
        const days = ["日", "月", "火", "水", "木", "金", "土"];
        return days[d.getDay()];
      })()
    : null;

  return (
    <>
      <h1 className="sr-only">POKER BANANA</h1>

      {/* Fixed hero background – stays in place while content scrolls over */}
      <div className="fixed inset-x-0 top-0 z-0 h-[48vh] sm:h-[50vh] lg:h-[480px]">
        <Image
          src="/images/hero-poker-banana.png"
          alt="POKER BANANA リゾート"
          fill
          priority
          className="object-cover object-[5%_30%] brightness-[1.15] sm:object-[5%_25%] lg:object-[3%_20%] xl:object-[10%_20%]"
          sizes="100vw"
        />
      </div>

      {/* Spacer to push content below the fixed hero */}
      <div className="h-[48vh] sm:h-[50vh] lg:h-[480px]" aria-hidden="true" />
    </>
  );
}

function PlayerHeroActions({
  nextAvailability,
  monthlyPlayMinutes,
  monthlySessionCount,
  pointsBalance,
  pointsError,
  locale,
}: {
  nextAvailability: { startDate: string; timeSlot: string } | null;
  monthlyPlayMinutes: number;
  monthlySessionCount: number;
  pointsBalance: number | null;
  pointsError: boolean;
  locale: string;
}) {
  const nextDateDisplay = nextAvailability
    ? (() => {
        const d = new Date(nextAvailability.startDate + "T00:00:00");
        return `${d.getMonth() + 1}.${d.getDate()}`;
      })()
    : "--";
  const nextDayOfWeek = nextAvailability
    ? (() => {
        const d = new Date(nextAvailability.startDate + "T00:00:00");
        return ["日", "月", "火", "水", "木", "金", "土"][d.getDay()];
      })()
    : null;

  return (
    <div className="flex flex-col gap-4 py-5 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-wrap gap-3">
        <Link
          href="/player/availability"
          className="group inline-flex h-12 items-center gap-2 rounded-[4px] px-[26px] text-[13px] font-bold transition-all duration-150 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400 active:translate-y-px"
          style={{
            background: "var(--pb-gold-bright, #ffd21a)",
            color: "#080a0c",
            border: "1px solid var(--pb-gold-bright, #ffd21a)",
          }}
        >
          {locale === "en" ? "Check Schedule" : "予定を確認する"}
          <span aria-hidden="true" className="inline-block transition-transform duration-150 group-hover:translate-x-1">&rarr;</span>
        </Link>
        <Link
          href="/player/session/start"
          className="group inline-flex h-12 items-center gap-2 rounded-[4px] px-[26px] text-[13px] font-bold transition-all duration-150 hover:border-white/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400 active:translate-y-px"
          style={{
            background: "rgba(0,0,0,0.5)",
            color: "var(--pb-text, #f5f3ed)",
            border: "1px solid rgba(255,255,255,0.30)",
          }}
        >
          {locale === "en" ? "Start Session" : "稼働を開始する"}
          <span aria-hidden="true" className="inline-block transition-transform duration-150 group-hover:translate-x-1">&rarr;</span>
        </Link>
      </div>

      {/* Status Panel */}
      <div
        className="w-full shrink-0 rounded-[6px] lg:w-auto"
            style={{
              background: "rgba(7,10,13,0.90)",
              border: "1px solid var(--pb-border-strong, rgba(255,255,255,0.18))",
              backdropFilter: "blur(12px)",
              WebkitBackdropFilter: "blur(12px)",
              minHeight: 98,
            }}
          >
            <div className="grid grid-cols-3">
              {/* Next Schedule */}
              <Link
                href="/player/availability"
                className="px-4 py-4 transition-colors duration-150 hover:bg-white/5 lg:px-5"
              >
                <p
                  className="text-[11px] font-bold"
                  style={{
                    color: "rgba(255,255,255,0.50)",
                    letterSpacing: "0.12em",
                  }}
                >
                  {locale === "en" ? "Next Schedule" : "次回予定"}
                </p>
                <p
                  className="mt-2 text-[26px] font-bold tabular-nums"
                  style={{
                    color: "#fff",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {nextDateDisplay}
                  {nextDayOfWeek && (
                    <span className="ml-1 text-[13px] font-normal" style={{ color: "rgba(255,255,255,0.50)" }}>
                      {nextDayOfWeek}
                    </span>
                  )}
                </p>
                {nextAvailability && (
                  <p className="mt-0.5 text-[11px]" style={{ color: "rgba(255,255,255,0.40)" }}>
                    {getTimeSlotLabel(nextAvailability.timeSlot)}
                  </p>
                )}
              </Link>

              {/* This Month */}
              <Link
                href="/player/session"
                className="border-l px-4 py-4 transition-colors duration-150 hover:bg-white/5 lg:px-5"
                style={{ borderColor: "rgba(255,255,255,0.08)" }}
              >
                <p
                  className="text-[11px] font-bold"
                  style={{
                    color: "rgba(255,255,255,0.50)",
                    letterSpacing: "0.12em",
                  }}
                >
                  {locale === "en" ? "This Month" : "今月の稼働"}
                </p>
                <p
                  className="mt-2 text-[26px] font-bold tabular-nums"
                  style={{
                    color: "#fff",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {monthlySessionCount > 0 ? monthlySessionCount : "--"}
                  {monthlySessionCount > 0 && (
                    <span className="ml-1 text-[13px] font-normal" style={{ color: "rgba(255,255,255,0.50)" }}>
                      {locale === "en" ? "sessions" : "回"}
                    </span>
                  )}
                </p>
                {monthlyPlayMinutes > 0 && (
                  <p className="mt-0.5 text-[11px]" style={{ color: "rgba(255,255,255,0.40)" }}>
                    {formatPlayTime(monthlyPlayMinutes)}
                  </p>
                )}
              </Link>

              {/* Points */}
              <Link
                href="/player/points"
                className="border-l px-4 py-4 transition-colors duration-150 hover:bg-white/5 lg:px-5"
                style={{ borderColor: "rgba(255,255,255,0.08)" }}
              >
                <p
                  className="text-[11px] font-bold"
                  style={{
                    color: "rgba(255,255,255,0.50)",
                    letterSpacing: "0.12em",
                  }}
                >
                  {locale === "en" ? "Points" : "保有ポイント"}
                </p>
                <p
                  className="mt-2 text-[26px] font-bold tabular-nums"
                  style={{
                    color: pointsBalance != null && pointsBalance > 0 ? "var(--pb-gold, #f1c400)" : "#fff",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {pointsBalance != null ? pointsBalance.toLocaleString() : "--"}
                </p>
                {pointsBalance != null && (
                  <p className="mt-0.5 text-[11px]" style={{ color: "rgba(255,255,255,0.40)" }}>
                    pt
                  </p>
                )}
                {pointsError && (
                  <p className="mt-0.5 text-[11px]" role="alert">
                    {locale === "en" ? "Could not load balance" : "残高を取得できませんでした"}
                  </p>
                )}
              </Link>
            </div>
          </div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────── */
/*  Left: Featured News Panel                                 */
/* ────────────────────────────────────────────────────────── */

function FeaturedNewsPanel({ promotions }: { promotions: Promotion[] }) {
  const featured = promotions[0] ?? null;
  const rest = promotions.slice(1, 3);

  return (
    <DashboardCard className="flex flex-col">
      <CardHeader icon={<IconNews />} title="注目ニュース" />
      <div className="flex flex-1 flex-col px-4 py-3">
        {!featured ? (
          <p className="py-8 text-center text-[13px]" style={{ color: "var(--pb-text-muted)" }}>
            ニュースはありません
          </p>
        ) : (
          <>
            {/* Featured news card */}
            <Link
              href={`/promotions/${featured.id}`}
              className="group block overflow-hidden rounded-[3px]"
            >
              <div className="relative overflow-hidden rounded-[3px]" style={{ aspectRatio: "16 / 5.8" }}>
                {featured.imageKey ? (
                  <Image
                    src={featured.imageKey}
                    alt={featured.title}
                    fill
                    className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    sizes="(min-width: 1024px) 33vw, 100vw"
                  />
                ) : (
                  <div
                    className="flex h-full items-center justify-center"
                    style={{ background: "var(--pb-surface-raised)" }}
                  >
                    <span className="text-[13px] font-bold" style={{ color: "var(--pb-text-muted)" }}>
                      {featured.title}
                    </span>
                  </div>
                )}
                {featured.displayStart && (
                  <time
                    dateTime={featured.displayStart}
                    className="absolute bottom-2 left-2 rounded px-2 py-0.5 text-[10px] font-bold tabular-nums"
                    style={{ background: "rgba(0,0,0,0.7)", color: "#fff" }}
                  >
                    {formatDate(featured.displayStart)}
                  </time>
                )}
              </div>
              <h3
                className="mt-2.5 line-clamp-2 text-[15px] font-bold leading-6 transition-colors duration-150 group-hover:text-white"
                style={{ color: "var(--pb-text)" }}
              >
                {featured.title}
              </h3>
              {featured.summary && (
                <p
                  className="mt-1 line-clamp-2 text-[12px] leading-5"
                  style={{ color: "var(--pb-text-muted)" }}
                >
                  {featured.summary}
                </p>
              )}
            </Link>

            {/* Sub news items */}
            {rest.length > 0 && (
              <div
                className="mt-3 flex flex-col gap-2 border-t pt-3"
                style={{ borderColor: "var(--pb-border)" }}
              >
                {rest.map((item) => (
                  <Link
                    key={item.id}
                    href={`/promotions/${item.id}`}
                    className="group flex gap-3 rounded-[3px] p-1.5 transition-colors duration-150 hover:bg-white/5"
                  >
                    {item.imageKey && (
                      <div className="relative h-12 w-[72px] shrink-0 overflow-hidden rounded-[2px]">
                        <Image
                          src={item.imageKey}
                          alt={item.title}
                          fill
                          className="object-cover"
                          sizes="72px"
                        />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      {item.displayStart && (
                        <time
                          dateTime={item.displayStart}
                          className="block text-[10px] tabular-nums"
                          style={{ color: "var(--pb-text-muted)" }}
                        >
                          {formatDate(item.displayStart)}
                        </time>
                      )}
                      <h4
                        className="line-clamp-2 text-[12px] font-bold leading-4 mt-0.5"
                        style={{ color: "var(--pb-text)" }}
                      >
                        {item.title}
                      </h4>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </>
        )}

        {/* Bottom link */}
        <div className="mt-auto pt-3">
          <Link
            href="/promotions"
            className="group flex items-center gap-1 text-[11px] font-bold transition-colors duration-150"
            style={{ color: "var(--pb-gold, #f1c400)" }}
          >
            ニュース一覧へ
            <span
              aria-hidden="true"
              className="inline-block transition-transform duration-150 group-hover:translate-x-1"
            >
              &rarr;
            </span>
          </Link>
        </div>
      </div>
    </DashboardCard>
  );
}

/* ────────────────────────────────────────────────────────── */
/*  Center: Open Opportunities Panel                          */
/* ────────────────────────────────────────────────────────── */

function OpenOpportunitiesPanel({ promotions }: { promotions: Promotion[] }) {
  const promos = promotions.filter((p) => p.kind === "promo").slice(0, 3);

  return (
    <DashboardCard className="flex flex-col">
      <CardHeader
        icon={<IconCrown />}
        title="現在募集中の案件"
        actionLabel="すべて見る"
        actionHref="/promotions"
      />
      <div className="flex flex-1 flex-col px-4 py-3">
        {promos.length === 0 ? (
          <p className="py-8 text-center text-[13px]" style={{ color: "var(--pb-text-muted)" }}>
            現在募集中の案件はありません
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {promos.map((promo) => {
              const daysLeft = daysUntil(promo.displayEnd);
              const venue = promo.targetAllRooms
                ? "全店舗"
                : promo.rooms
                  ? promo.rooms
                  : promo.targetRooms?.length
                    ? promo.targetRooms.map((r) => r.name).join("、")
                    : "全店舗";

              return (
                <li key={promo.id}>
                  <Link
                    href={`/promotions/${promo.id}`}
                    className="group flex overflow-hidden rounded-[4px] border transition-all duration-180 hover:translate-y-[-1px] hover:border-white/20 hover:bg-white/[0.03]"
                    style={{
                      borderColor: "var(--pb-border)",
                      minHeight: 82,
                    }}
                  >
                    {/* Thumbnail */}
                    {promo.imageKey && (
                      <div className="relative w-[116px] shrink-0 overflow-hidden">
                        <Image
                          src={promo.imageKey}
                          alt={promo.title}
                          fill
                          className="object-cover"
                          sizes="116px"
                        />
                      </div>
                    )}
                    {/* Info */}
                    <div className="flex min-w-0 flex-1 items-center justify-between gap-2 px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <span
                          className="mb-1 inline-block rounded-[2px] px-1.5 py-0.5 text-[9px] font-bold"
                          style={{
                            background: "var(--pb-gold-soft)",
                            color: "var(--pb-gold)",
                          }}
                        >
                          募集中
                        </span>
                        <h4
                          className="line-clamp-1 text-[13px] font-bold leading-5"
                          style={{ color: "var(--pb-text)" }}
                        >
                          {promo.title}
                        </h4>
                        <p
                          className="mt-0.5 text-[10px] tabular-nums"
                          style={{ color: "var(--pb-text-muted)" }}
                        >
                          {formatDate(promo.displayStart)} - {formatDate(promo.displayEnd)}
                        </p>
                        <p className="mt-0.5 text-[10px]" style={{ color: "var(--pb-text-muted)" }}>
                          {venue}
                        </p>
                      </div>
                      {/* Deadline countdown */}
                      {daysLeft >= 0 && (
                        <div className="shrink-0 text-right">
                          <p className="text-[10px]" style={{ color: "var(--pb-text-muted)" }}>
                            あと
                          </p>
                          <p className="text-[22px] font-bold tabular-nums leading-none" style={{ color: "var(--pb-gold)", fontVariantNumeric: "tabular-nums" }}>
                            {daysLeft}
                            <span className="text-[11px] font-normal" style={{ color: "var(--pb-text-muted)" }}>
                              日
                            </span>
                          </p>
                        </div>
                      )}
                      {daysLeft < 0 && (
                        <div className="shrink-0">
                          <span className="text-[10px] font-bold" style={{ color: "var(--pb-text-muted)" }}>
                            受付終了
                          </span>
                        </div>
                      )}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-auto pt-3">
          <Link
            href="/promotions"
            className="group flex items-center gap-1 text-[11px] font-bold transition-colors duration-150"
            style={{ color: "var(--pb-gold, #f1c400)" }}
          >
            案件一覧へ
            <span
              aria-hidden="true"
              className="inline-block transition-transform duration-150 group-hover:translate-x-1"
            >
              &rarr;
            </span>
          </Link>
        </div>
      </div>
    </DashboardCard>
  );
}

/* ────────────────────────────────────────────────────────── */
/*  Right-top: Recent Activity Panel                          */
/* ────────────────────────────────────────────────────────── */

function RecentActivityPanel({ playerId }: { playerId: string }) {
  const { state } = useMockStore();

  const recentSessions = [...state.sessions]
    .filter((s) => s.playerId === playerId)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .slice(0, 3);

  const getRoomName = (roomId: string): string => {
    const room = state.rooms.find((r) => r.id === roomId);
    return room?.name ?? roomId;
  };

  return (
    <DashboardCard className="flex flex-col">
      <CardHeader
        icon={<IconActivity />}
        title="最近の稼働"
        actionLabel="すべて見る"
        actionHref="/player/session"
      />
      <div className="flex flex-1 flex-col px-4 py-3">
        {recentSessions.length === 0 ? (
          <p className="py-8 text-center text-[13px]" style={{ color: "var(--pb-text-muted)" }}>
            稼働履歴はまだありません
          </p>
        ) : (
          <ul className="flex flex-col">
            {recentSessions.map((session, i) => (
              <li
                key={session.id}
                className="flex items-center gap-3 py-2.5 transition-colors duration-150 hover:bg-white/[0.03]"
                style={{
                  borderBottom:
                    i < recentSessions.length - 1
                      ? "1px solid var(--pb-border)"
                      : "none",
                }}
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-bold truncate" style={{ color: "var(--pb-text)" }}>
                    {getRoomName(session.roomId)}
                  </p>
                  <div className="mt-0.5 flex items-center gap-2">
                    <time
                      dateTime={session.startedAt}
                      className="text-[10px] tabular-nums"
                      style={{ color: "var(--pb-text-muted)" }}
                    >
                      {formatShortDate(session.startedAt)}
                    </time>
                    <span className="text-[10px]" style={{ color: "var(--pb-text-muted)" }}>
                      {session.id.slice(0, 8)}
                    </span>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  {session.totalPlayMinutes != null && session.totalPlayMinutes > 0 && (
                    <span
                      className="text-[13px] font-bold tabular-nums"
                      style={{
                        color: "var(--pb-gold, #f1c400)",
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {session.totalPlayMinutes.toLocaleString()} 分
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-auto pt-3">
          <Link
            href="/player/session"
            className="group flex items-center gap-1 text-[11px] font-bold transition-colors duration-150"
            style={{ color: "var(--pb-gold, #f1c400)" }}
          >
            稼働履歴へ
            <span
              aria-hidden="true"
              className="inline-block transition-transform duration-150 group-hover:translate-x-1"
            >
              &rarr;
            </span>
          </Link>
        </div>
      </div>
    </DashboardCard>
  );
}

/* ────────────────────────────────────────────────────────── */
/*  Right-bottom: Support & Services Panel                    */
/* ────────────────────────────────────────────────────────── */

const SUPPORT_ITEMS = [
  {
    icon: IconQuestion,
    title: "よくある質問",
    subtitle: "FAQ",
    href: "#",
  },
  {
    icon: IconMail,
    title: "お問い合わせ",
    subtitle: "Contact",
    href: "#",
  },
  {
    icon: IconBook,
    title: "各種ガイド",
    subtitle: "Guides",
    href: "#",
  },
  {
    icon: IconFile,
    title: "利用規約",
    subtitle: "Terms",
    href: "#",
  },
] as const;

function SupportServicesPanel() {
  return (
    <DashboardCard>
      <CardHeader icon={<IconHeadset />} title="サポート & サービス" />
      <div className="p-4">
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {SUPPORT_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.title}
                href={item.href}
                className="group flex flex-col items-center gap-2 rounded-[4px] p-3 text-center transition-all duration-180 hover:bg-white/[0.04] hover:border-yellow-600/20"
                style={{
                  background: "rgba(255,255,255,0.025)",
                  border: "1px solid rgba(255,255,255,0.07)",
                }}
              >
                <span className="transition-transform duration-150 group-hover:-translate-y-0.5">
                  <Icon size={26} />
                </span>
                <span className="text-[12px] font-bold" style={{ color: "var(--pb-text)" }}>
                  {item.title}
                </span>
                <span className="text-[10px]" style={{ color: "var(--pb-text-muted)" }}>
                  {item.subtitle}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </DashboardCard>
  );
}

/* ────────────────────────────────────────────────────────── */
/*  Bottom CTA Banner                                         */
/* ────────────────────────────────────────────────────────── */

function PlayerBottomCta({ locale }: { locale: string }) {
  return (
    <div
      className="mx-auto flex flex-col items-center justify-between gap-4 rounded-[6px] px-6 py-5 sm:flex-row sm:gap-6"
      style={{
        maxWidth: 1205,
        minHeight: 80,
        background:
          "linear-gradient(90deg, rgba(11,15,19,1), rgba(17,21,25,1), rgba(10,14,18,1))",
        border: "1px solid var(--pb-border)",
      }}
    >
      <div>
        <p className="text-[14px] font-bold leading-6" style={{ color: "var(--pb-text)" }}>
          あなたの挑戦を、POKER BANANAが全力でサポートします。
        </p>
        <p className="mt-1 text-[12px]" style={{ color: "var(--pb-text-muted)" }}>
          スケジュール確認からエントリー、ポイント管理まで、すべてここから。
        </p>
      </div>
      <div className="shrink-0">
        <Link
          href="/player/availability"
          className="group inline-flex h-11 items-center gap-2 rounded-[4px] px-6 text-[13px] font-bold transition-all duration-150 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400 active:translate-y-px"
          style={{
            background: "var(--pb-gold-bright, #ffd21a)",
            color: "#080a0c",
          }}
        >
          {locale === "en" ? "Check Schedule" : "予定を確認する"}
          <span
            aria-hidden="true"
            className="inline-block transition-transform duration-150 group-hover:translate-x-1"
          >
            &rarr;
          </span>
        </Link>
      </div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────── */
/*  Active Mission Banner (preserved from original)           */
/* ────────────────────────────────────────────────────────── */

function ActiveMissionBanner({
  playerId,
  locale,
}: {
  playerId: string;
  locale: string;
}) {
  const { state } = useMockStore();

  if (!isPlayerOnMission(state, playerId)) return null;

  const activeMissions = getActiveMissionsForPlayer(state, playerId);
  const mission = activeMissions[0];
  if (!mission) return null;

  const promoApp = state.promoApplications.find(
    (a) =>
      a.playerId === playerId &&
      (a.adminStatus === "approved" || a.adminStatus === "pending")
  );
  if (promoApp?.visitEndDate) {
    const todayStr = new Date().toISOString().slice(0, 10);
    if (promoApp.visitEndDate < todayStr) return null;
  }

  return (
    <div
      className="mb-4 rounded-[6px] border p-4"
      style={{
        borderColor: "#dc1e3230",
        background: "rgba(220, 30, 50, 0.05)",
      }}
    >
      <div
        className="mb-2 text-[10px] font-bold"
        style={{ color: "#E8192C", letterSpacing: "0.18em" }}
      >
        ACTIVE BENEFIT MISSION
      </div>
      <h2
        className="text-[16px] font-bold"
        style={{ color: "var(--pb-text)" }}
      >
        {mission.promotionId}
      </h2>
      <p className="mt-1 text-[12px]" style={{ color: "var(--pb-text-muted)" }}>
        {locale === "en"
          ? "Standard play point generation is paused until this promotional mission is completed."
          : "本会員限定特典の条件達成まで、通常のプレイポイントは一時的にお休みとなります。"}
      </p>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <div>
          <p
            className="mb-0.5 text-[10px] font-bold"
            style={{ color: "var(--pb-text-muted)", letterSpacing: "0.1em" }}
          >
            {locale === "en" ? "Mission Balance" : "ミッション残高"}
          </p>
          <p
            className="text-[18px] font-bold tabular-nums"
            style={{ color: "var(--pb-text)" }}
          >
            {mission.remainingPoints.toLocaleString()} /{" "}
            {mission.totalPoints.toLocaleString()} pt
          </p>
        </div>
        <div>
          <p
            className="mb-0.5 text-[10px] font-bold"
            style={{ color: "var(--pb-text-muted)", letterSpacing: "0.1em" }}
          >
            {locale === "en" ? "Hours Completed" : "消化時間"}
          </p>
          <p
            className="text-[18px] font-bold tabular-nums"
            style={{ color: "var(--pb-text)" }}
          >
            {mission.completedHours} / {mission.requiredHours}{" "}
            {locale === "en" ? "Hrs" : "時間"}
          </p>
        </div>
      </div>

      {/* Progress bar */}
      <div
        className="mt-3 h-2 w-full overflow-hidden rounded-full"
        style={{ background: "var(--pb-surface-raised)" }}
      >
        <div
          className="h-2 rounded-full"
          style={{
            background: "#E8192C",
            width: `${Math.min(100, (mission.completedHours / mission.requiredHours) * 100)}%`,
          }}
        />
      </div>
      <p
        className="mt-1 text-right text-[10px] tabular-nums"
        style={{ color: "var(--pb-text-muted)" }}
      >
        {Math.round(
          (mission.completedHours / mission.requiredHours) * 100
        )}
        % {locale === "en" ? "Completed" : "達成"}
      </p>
    </div>
  );
}

/* ────────────────────────────────────────────────────────── */
/*  Warning Banner (end-date warnings)                        */
/* ────────────────────────────────────────────────────────── */

function getEndDateWarning(
  endDate: string,
  locale: string
): { level: "danger" | "warning" | null; message: string } {
  const days = daysUntil(endDate);
  if (days < -7) {
    const msg = `終了日から${Math.abs(days)}日経過 — 特典終了済み`;
    return { level: "danger", message: msg };
  }
  if (days < 0) {
    const msg = `終了日から${Math.abs(days)}日経過（猶予あと${7 + days}日）`;
    return { level: "warning", message: msg };
  }
  if (days <= 7) {
    const msg = `終了日まであと${days}日`;
    return { level: "warning", message: msg };
  }
  return { level: null, message: "" };
}

/* ────────────────────────────────────────────────────────── */
/*  Main Page                                                 */
/* ────────────────────────────────────────────────────────── */

export default function PlayerHomePage() {
  const { state } = useMockStore();
  const { t, locale } = useI18n();
  const { auth } = state;
  const authenticatedPlayerId = auth.role === "player" ? auth.playerId : "";
  const [balanceState, setBalanceState] = useState<{
    playerId: string;
    balance: number | null;
    error: boolean;
  }>({ playerId: "", balance: null, error: false });
  const [mounted, setMounted] = useState(false);
  const [publishedItems, setPublishedItems] = useState<Promotion[] | null>(
    null
  );

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!authenticatedPlayerId) return;
    let cancelled = false;
    setBalanceState({ playerId: authenticatedPlayerId, balance: null, error: false });
    getPlayerBalance(authenticatedPlayerId)
      .then((balance) => {
        if (!cancelled) {
          setBalanceState({ playerId: authenticatedPlayerId, balance, error: false });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setBalanceState({ playerId: authenticatedPlayerId, balance: null, error: true });
        }
      });
    return () => { cancelled = true; };
  }, [authenticatedPlayerId]);

  useEffect(() => {
    const controller = new AbortController();

    fetch("/api/content/published", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error("Failed to fetch published content");
        return response.json();
      })
      .then((items: Promotion[]) => {
        setPublishedItems(Array.isArray(items) ? items : []);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError")
          return;
        setPublishedItems([]);
      });

    return () => controller.abort();
  }, []);

  if (!mounted) {
    return (
      <div
        className="flex min-h-screen items-center justify-center"
        style={{ background: "var(--pb-bg, #030609)", color: "var(--pb-text)" }}
      >
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-yellow-400/20 border-t-yellow-400" />
      </div>
    );
  }

  const playerId =
    auth.role === "player" ? auth.playerId : (state.players[0]?.id ?? "p-1");

  const activeSession = getActiveSessionOfPlayer(state, playerId);

  // Warning banners for end-date proximity
  const userAvailabilities = (state.availabilities ?? []).filter(
    (av) => av && av.playerId === playerId
  );
  const uniqueAvailabilities = Array.from(
    new Map(
      userAvailabilities.map((av) => {
        const id = av?.id || "";
        const originalId = id.includes("-") ? id.split("-")[0] : id;
        return [originalId, av];
      })
    ).values()
  );

  const activeCountryId = activeSession
    ? state.rooms.find((r) => r.id === activeSession.roomId)?.countryId
    : null;

  const warnings = uniqueAvailabilities
    .map((av) => {
      if (!av || !av.endDate) return null;
      const isCurrentlyPlayingInCountry = activeCountryId === av.countryId;
      if (!isCurrentlyPlayingInCountry) return null;
      const warn = getEndDateWarning(av.endDate, locale);
      if (!warn || !warn.level) return null;
      const country = (state.countries ?? []).find(
        (c) => c && c.id === av.countryId
      );
      return {
        level: warn.level,
        message: `${country?.name ?? "登録国"}: ${warn.message}`,
      };
    })
    .filter(
      (w): w is { level: "danger" | "warning"; message: string } => w !== null
    );

  // Next availability
  const today = new Date().toISOString().slice(0, 10);
  const nextAvailability =
    [...(state.availabilities ?? [])]
      .filter(
        (av) => av && av.playerId === playerId && av.startDate >= today
      )
      .sort((a, b) => a.startDate.localeCompare(b.startDate))[0] ?? null;

  // Monthly stats
  const thisMonth = new Date().toISOString().slice(0, 7);
  const monthSessions = state.sessions.filter(
    (s) => s.playerId === playerId && s.startedAt?.slice(0, 7) === thisMonth
  );
  const monthlyPlayMinutes = monthSessions.reduce(
    (sum, s) => sum + (s.totalPlayMinutes ?? 0),
    0
  );
  const monthlySessionCount = monthSessions.length;
  const isCurrentBalance = balanceState.playerId === authenticatedPlayerId;
  const pointsBalance = isCurrentBalance ? balanceState.balance : null;
  const pointsError = isCurrentBalance && balanceState.error;

  // Promotions
  const allPromotions = publishedItems ?? [];
  const sortedPromotions = [...allPromotions].sort(
    (a, b) =>
      (a.sortOrder ?? Number.MAX_SAFE_INTEGER) -
      (b.sortOrder ?? Number.MAX_SAFE_INTEGER)
  );

  return (
    <div
      className="min-h-screen overflow-x-clip"
      style={{ background: "var(--pb-bg, #030609)", color: "var(--pb-text, #f5f3ed)" }}
    >
      {/* End-date warning banners */}
      {warnings.length > 0 && (
        <div className="mx-auto max-w-[1468px] px-6 pt-4">
          {warnings.map((warn, i) => (
            <div
              key={i}
              role="alert"
              className="mb-3 flex items-start gap-3 rounded-[6px] border-l-[4px] p-4"
              style={{
                borderColor: "var(--pb-gold, #f1c400)",
                background: "var(--pb-gold-soft)",
              }}
            >
              <span className="mt-0.5 shrink-0 text-[18px] leading-none">
                &#9888;
              </span>
              <div className="flex-1">
                <h3
                  className="text-[13px] font-bold"
                  style={{ color: "var(--pb-gold)" }}
                >
                  {warn.level === "danger"
                    ? "稼働予定終了（特典終了）"
                    : "稼働予定の終了が近づいています"}
                </h3>
                <p
                  className="mt-0.5 text-[12px] leading-relaxed"
                  style={{ color: "var(--pb-text)" }}
                >
                  {warn.message}
                </p>
                <Link
                  href="/player/availability"
                  className="mt-2 inline-flex h-7 items-center rounded-[4px] px-3 text-[10px] font-bold transition-opacity duration-150 hover:opacity-80"
                  style={{
                    background: "var(--pb-gold, #f1c400)",
                    color: DARK,
                  }}
                >
                  予定を変更する
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ─── Hero ─── */}
      <PlayerHero
        nextAvailability={nextAvailability}
        monthlyPlayMinutes={monthlyPlayMinutes}
        monthlySessionCount={monthlySessionCount}
        pointsBalance={pointsBalance}
        locale={locale}
      />

      {/* ─── CTAs + Status (overlapping hero bottom) ─── */}
      <div className="relative z-10 mx-auto max-w-[1468px] -mt-56 px-5 sm:-mt-48 lg:-mt-40 lg:px-6">
        <PlayerHeroActions
          nextAvailability={nextAvailability}
          monthlyPlayMinutes={monthlyPlayMinutes}
          monthlySessionCount={monthlySessionCount}
          pointsBalance={pointsBalance}
          pointsError={pointsError}
          locale={locale}
        />
      </div>

      {/* ─── Main Content ─── */}
      <div
        className="relative z-10 mx-auto max-w-[1468px] px-5 pt-4 pb-6 lg:px-6"
        style={{ background: "var(--pb-bg, #030609)" }}
      >

        {/* Active Mission Banner */}
        <ActiveMissionBanner playerId={playerId} locale={locale} />

        {/* ─── 3-Column Dashboard Grid ─── */}
        <div className="pb-dashboard-grid">
          {/* Left: Featured News */}
          <FeaturedNewsPanel promotions={sortedPromotions} />

          {/* Center: Open Opportunities */}
          <OpenOpportunitiesPanel promotions={sortedPromotions} />

          {/* Right: Recent Activity + Support */}
          <div className="flex flex-col gap-3">
            <RecentActivityPanel playerId={playerId} />
            <SupportServicesPanel />
          </div>
        </div>

        {/* ─── Bottom CTA Banner ─── */}
        <div className="mt-4">
          <PlayerBottomCta locale={locale} />
        </div>
      </div>
    </div>
  );
}
