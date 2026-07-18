"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useMockStore } from "@/lib/mock-store/provider";
import { StageTag } from "@/components/ui/stage-tag";
import { computePlayMinutes, formatJst, formatJstDate } from "@/lib/mock-store/selectors";
import type { RegistrationStage } from "@/lib/mock-store/types";
import { getAdminPurchaseHistory } from "@/lib/actions/point-payments";
import { INK, PINK, SURFACE_MUTED, headingEn } from "@/lib/theme";

type PlayerRow = {
  id: string;
  screenName: string;
  realNameAlpha: string;
  registrationStage: string;
  status?: string;
  createdAt: string;
};

type TrendPoint = {
  label: string;
  value: number;
  display: string;
};

const PANEL_BORDER = "rgba(255,255,255,0.10)";
const PANEL_BG = "rgba(255,255,255,0.025)";
const MUTED = "rgba(255,248,246,0.62)";
const SOFT = "rgba(255,248,246,0.38)";
const CYAN = "#28D1DF";
const VIOLET = "#7559F4";
const AMBER = "#F59E0B";

function dateKey(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export default function AdminDashboardPage() {
  const { state } = useMockStore();
  const [dbPlayers, setDbPlayers] = useState<PlayerRow[] | null>(null);
  const [dbPendingKyc, setDbPendingKyc] = useState<number | null>(null);
  const [dbPendingPromos, setDbPendingPromos] = useState<number | null>(null);
  const [todayPurchasePoints, setTodayPurchasePoints] = useState(0);

  useEffect(() => {
    fetch("/api/players/list")
      .then((res) => res.json())
      .then((data) => {
        if (data?.players) setDbPlayers(data.players);
      })
      .catch(() => {});
    fetch("/api/kyc/list")
      .then((res) => res.json())
      .then((data) => {
        if (data?.records) {
          setDbPendingKyc(
            data.records.filter((r: { status: string }) => r.status === "pending").length
          );
        }
      })
      .catch(() => {});
    fetch("/api/promo/list")
      .then((res) => res.json())
      .then((data) => {
        if (data?.records) {
          setDbPendingPromos(
            data.records.filter((r: { adminStatus: string }) => r.adminStatus === "pending")
              .length
          );
        }
      })
      .catch(() => {});
    getAdminPurchaseHistory()
      .then((purchases) => {
        const today = formatJstDate(new Date().toISOString());
        setTodayPurchasePoints(
          purchases
            .filter(
              (purchase) =>
                purchase.status === "completed" &&
                formatJstDate(new Date(purchase.purchasedAt).toISOString()) === today,
            )
            .reduce((sum, purchase) => sum + purchase.pointsUsed, 0),
        );
      })
      .catch(() => {});
  }, []);

  const analytics = useMemo(() => {
    const fallbackPlayers = state.players.map((player) => ({
      id: player.id,
      screenName: player.screenName,
      realNameAlpha: player.realNameAlpha,
      registrationStage: player.registrationStage,
      status: player.status,
      createdAt: player.createdAt,
    }));
    const players = dbPlayers ?? fallbackPlayers;
    const activePlayers = players.filter(
      (p) => p.status !== "deleted" && p.registrationStage !== "deleted"
    );
    const recentPlayers = [...activePlayers]
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .slice(0, 5);
    const activeSessions = state.sessions.filter(
      (s) => s.status === "active" || s.status === "on_break"
    );
    const pendingPoints = state.ledger.filter(
      (e) => e.status === "pending" && e.entryType === "grant"
    );
    const pendingExchanges = state.exchangeRequests.filter((r) => r.status === "requested");
    const pendingKyc =
      dbPendingKyc ??
      state.kycVerifications.filter((record) => record.status === "pending").length;
    const pendingPromos =
      dbPendingPromos ??
      state.promoApplications.filter((record) => record.adminStatus === "pending").length;
    const approvedPoints = state.ledger
      .filter((entry) => (entry.status === "approved" || entry.status === "applied") && entry.pointsDelta > 0)
      .reduce((sum, entry) => sum + entry.pointsDelta, 0);
    const pendingPointAmount = pendingPoints.reduce((sum, entry) => sum + entry.pointsDelta, 0);

    const sessionsWithMinutes = state.sessions.map((session) => ({
      ...session,
      playMinutes: session.totalPlayMinutes ?? computePlayMinutes(state, session.id).playMinutes,
    }));
    const totalPlayMinutes = sessionsWithMinutes.reduce((sum, session) => sum + session.playMinutes, 0);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const trend: TrendPoint[] = Array.from({ length: 10 }, (_, index) => {
      const day = addDays(today, index - 9);
      const key = dateKey(day);
      const minutes = sessionsWithMinutes
        .filter((session) => dateKey(new Date(session.startedAt)) === key)
        .reduce((sum, session) => sum + session.playMinutes, 0);
      const hours = Math.round((minutes / 60) * 10) / 10;
      return {
        label: String(day.getDate()).padStart(2, "0"),
        value: hours,
        display: `${hours.toLocaleString()}h`,
      };
    });

    const start30 = addDays(today, -29);
    const roomBars = state.rooms
      .filter((room) => room.status === "active")
      .map((room) => {
        const roomMinutes = sessionsWithMinutes
          .filter((session) => session.roomId === room.id && new Date(session.startedAt) >= start30)
          .reduce((sum, session) => sum + session.playMinutes, 0);
        return {
          id: room.id,
          label: room.name.replace(/\s+/g, " ").slice(0, 12),
          value: Math.round((roomMinutes / 60) * 10) / 10,
          active: activeSessions.filter((session) => session.roomId === room.id).length,
        };
      })
      .sort((a, b) => b.value - a.value)
      .slice(0, 5);

    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
    const monthOffset = (monthStart.getDay() + 6) % 7;
    const calendarDays = [
      ...Array.from({ length: monthOffset }, () => null),
      ...Array.from({ length: daysInMonth }, (_, index) => {
        const day = new Date(today.getFullYear(), today.getMonth(), index + 1);
        const key = dateKey(day);
        const count = state.availabilities.filter(
          (availability) => availability.startDate <= key && availability.endDate >= key
        ).length;
        return { day: index + 1, key, count, isToday: key === dateKey(today) };
      }),
    ];
    const maxCalendarCount = Math.max(
      1,
      ...calendarDays.map((day) => (day ? day.count : 0))
    );
    const maxQueue = Math.max(1, pendingKyc, pendingPromos, pendingPoints.length, pendingExchanges.length);

    return {
      activePlayers,
      recentPlayers,
      activeSessions,
      pendingPoints,
      pendingPointAmount,
      pendingExchanges,
      pendingKyc,
      pendingPromos,
      approvedPoints,
      totalPlayHours: Math.round((totalPlayMinutes / 60) * 10) / 10,
      trend,
      roomBars,
      calendarDays,
      maxCalendarCount,
      maxQueue,
      monthLabel: today.toLocaleDateString("ja-JP", { year: "numeric", month: "long" }),
    };
  }, [dbPendingKyc, dbPendingPromos, dbPlayers, state]);

  if (state.auth.role !== "admin") return null;

  const runningPlayersCount = state.sessions.filter(
    (s) => s.status === "active" || s.status === "on_break"
  ).length;

  const todayJst = formatJstDate(new Date().toISOString());
  const todayPendingPoints = state.ledger
    .filter((e) => e.entryType === "grant" && e.status === "pending" && formatJstDate(e.createdAt) === todayJst)
    .reduce((sum, e) => sum + e.pointsDelta, 0);

  return (
    <div className="min-h-screen" style={{ background: "#0B0E11", color: INK }}>
      <div className="mx-auto max-w-[560px] px-4 pt-7 pb-14">
        <header className="mb-7">
          <span
            className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.18em]"
            style={{ background: PINK, color: "#FFF8F6" }}
          >
            ADMIN
          </span>
          <h1
            className="mt-3"
            style={{ ...headingEn, color: INK, fontSize: "clamp(31px, 9vw, 46px)" }}
          >
            ダッシュボード
          </h1>
          <p className="mt-2 text-[13px] font-bold leading-6" style={{ color: MUTED }}>
            Analytics Calendar / 稼働・ポイント・承認待ちをグラフで確認
          </p>
        </header>

        <section className="mb-5 grid grid-cols-2 gap-3">
          <MetricTile label="PLAYERS" value={analytics.activePlayers.length.toLocaleString()} sublabel="登録プレイヤー" accent={CYAN} />
          <MetricTile label="ACTIVE" value={analytics.activeSessions.length.toLocaleString()} sublabel="現在稼働中" accent={PINK} />
          <MetricTile label="HOURS" value={analytics.totalPlayHours.toLocaleString()} sublabel="累計稼働時間" accent={VIOLET} suffix="h" />
          <MetricTile label="PAY USED" value={todayPurchasePoints.toLocaleString()} sublabel="本日ポイント利用" accent={AMBER} suffix="pt" />
        </section>

        <section
          className="mb-5 rounded-[6px] border p-5"
          style={{ borderColor: PANEL_BORDER, background: PANEL_BG }}
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <PanelEyebrow>PLAY TREND</PanelEyebrow>
              <h2 className="mt-1 text-[20px] font-black">日別稼働時間</h2>
            </div>
            <div className="text-right">
              <div className="text-[24px] font-black tabular-nums">
                {analytics.trend.reduce((sum, point) => sum + point.value, 0).toLocaleString()}
                <span className="text-[12px]" style={{ color: SOFT }}>h</span>
              </div>
              <div className="text-[10px] font-bold" style={{ color: SOFT }}>直近10日</div>
            </div>
          </div>
          <LineChart points={analytics.trend} color={PINK} fill="#E8192C" />
        </section>

        <section className="mb-5">
          <SectionHeading title="承認キュー" subtitle="待ち件数を円形ゲージで表示" />
          <div className="grid grid-cols-2 gap-3">
            <RingMetric
              label="KYC"
              value={analytics.pendingKyc}
              detail="本人確認"
              percent={(analytics.pendingKyc / analytics.maxQueue) * 100}
              accent={AMBER}
            />
            <RingMetric
              label="PROMO"
              value={analytics.pendingPromos}
              detail="プロモ申込"
              percent={(analytics.pendingPromos / analytics.maxQueue) * 100}
              accent={PINK}
            />
            <RingMetric
              label="POINT"
              value={analytics.pendingPoints.length}
              detail={`${analytics.pendingPointAmount.toLocaleString()}pt`}
              percent={(analytics.pendingPoints.length / analytics.maxQueue) * 100}
              accent={CYAN}
            />
            <RingMetric
              label="PAYMENT"
              value={todayPurchasePoints}
              detail="本日ポイント利用"
              percent={(todayPurchasePoints / Math.max(1, analytics.approvedPoints)) * 100}
              accent={VIOLET}
            />
          </div>
        </section>

        <section
          className="mb-5 rounded-[6px] border p-5"
          style={{ borderColor: PANEL_BORDER, background: "transparent" }}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <PanelEyebrow>ROOM MIX</PanelEyebrow>
              <h2 className="mt-1 text-[18px] font-black">店舗別稼働</h2>
            </div>
            <span className="rounded-full px-3 py-1 text-[10px] font-black" style={{ background: SURFACE_MUTED }}>
              30 DAYS
            </span>
          </div>
          <RoomBarChart rows={analytics.roomBars} />
        </section>

        <section
          className="mb-6 rounded-[6px] border p-5"
          style={{ borderColor: PANEL_BORDER, background: PANEL_BG }}
        >
          <div className="flex items-center justify-between">
            <div>
              <PanelEyebrow>AVAILABILITY</PanelEyebrow>
              <h2 className="mt-1 text-[18px] font-black">稼働予定カレンダー</h2>
            </div>
            <div className="text-right text-[11px] font-black" style={{ color: MUTED }}>
              {analytics.monthLabel}
            </div>
          </div>
          <AvailabilityCalendar
            days={analytics.calendarDays}
            maxCount={analytics.maxCalendarCount}
          />
        </section>

        <section>
          <SectionHeading title="最近の登録プレイヤー" subtitle="直近5件" />
          <div className="overflow-hidden rounded-[6px] border" style={{ borderColor: PANEL_BORDER }}>
            {analytics.recentPlayers.length === 0 && (
              <div className="p-5 text-center text-[13px] font-bold" style={{ color: SOFT }}>
                表示できるプレイヤーがありません
              </div>
            )}
            {analytics.recentPlayers.map((player) => (
              <Link
                key={player.id}
                href={`/admin/players/${player.id}`}
                className="grid grid-cols-[1fr_auto] gap-3 border-b p-4 transition-colors last:border-b-0 hover:bg-white/[0.04]"
                style={{ borderColor: PANEL_BORDER }}
              >
                <div className="min-w-0">
                  <div className="truncate text-[14px] font-black">{player.screenName}</div>
                  <div className="mt-1 truncate text-[12px] font-bold" style={{ color: MUTED }}>
                    {player.realNameAlpha} / {formatJst(player.createdAt)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <StageTag stage={player.registrationStage as RegistrationStage} />
                  <span className="text-[16px] font-black" style={{ color: PINK }}>→</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function PanelEyebrow({ children }: { readonly children: React.ReactNode }) {
  return (
    <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
      {children}
    </div>
  );
}

function SectionHeading({ title, subtitle }: { readonly title: string; readonly subtitle: string }) {
  return (
    <div className="mb-3">
      <h2 className="text-[18px] font-black">{title}</h2>
      <p className="mt-1 text-[12px] font-bold" style={{ color: MUTED }}>{subtitle}</p>
    </div>
  );
}

function MetricTile({
  label,
  value,
  sublabel,
  accent,
  suffix,
}: {
  readonly label: string;
  readonly value: string;
  readonly sublabel: string;
  readonly accent: string;
  readonly suffix?: string;
}) {
  return (
    <div
      className="rounded-[6px] border p-4"
      style={{ borderColor: PANEL_BORDER, background: "transparent" }}
    >
      <div className="text-[10px] font-black tracking-[0.16em]" style={{ color: accent }}>
        {label}
      </div>
      <div className="mt-2 text-[27px] font-black leading-none tabular-nums">
        {value}
        {suffix && <span className="ml-1 text-[12px]" style={{ color: SOFT }}>{suffix}</span>}
      </div>
      <div className="mt-2 text-[11px] font-bold" style={{ color: MUTED }}>{sublabel}</div>
    </div>
  );
}

function LineChart({
  points,
  color,
  fill,
}: {
  readonly points: readonly TrendPoint[];
  readonly color: string;
  readonly fill: string;
}) {
  const width = 300;
  const height = 150;
  const max = Math.max(1, ...points.map((point) => point.value));
  const chartPoints = points.map((point, index) => {
    const x = (index / Math.max(points.length - 1, 1)) * width;
    const y = height - 24 - (point.value / max) * (height - 58);
    return { ...point, x, y };
  });
  const linePath = chartPoints
    .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
    .join(" ");
  const areaPath = `M ${chartPoints[0].x.toFixed(1)} ${height - 20} ${chartPoints
    .map((point) => `L ${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
    .join(" ")} L ${chartPoints[chartPoints.length - 1].x.toFixed(1)} ${height - 20} Z`;
  const peak = chartPoints.reduce((best, point) => (point.value > best.value ? point : best), chartPoints[0]);

  return (
    <div className="mt-5">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[150px] w-full overflow-visible">
        <defs>
          <linearGradient id="adminLineFill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={fill} stopOpacity="0.35" />
            <stop offset="100%" stopColor={fill} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 1, 2].map((line) => (
          <line
            key={line}
            x1="0"
            x2={width}
            y1={28 + line * 38}
            y2={28 + line * 38}
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="1"
          />
        ))}
        <path d={areaPath} fill="url(#adminLineFill)" />
        <path d={linePath} fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        {chartPoints.map((point) => (
          <circle key={point.label} cx={point.x} cy={point.y} r="4.5" fill="#0B0E11" stroke={color} strokeWidth="3" />
        ))}
        <text
          x={Math.max(18, Math.min(width - 38, peak.x - 16))}
          y={Math.max(14, peak.y - 12)}
          fill="#FFF8F6"
          fontSize="10"
          fontWeight="800"
        >
          {peak.display}
        </text>
      </svg>
      <div className="grid grid-cols-10 text-center text-[10px] font-bold" style={{ color: SOFT }}>
        {points.map((point) => (
          <span key={point.label}>{point.label}</span>
        ))}
      </div>
    </div>
  );
}

function RingMetric({
  label,
  value,
  detail,
  percent,
  accent,
}: {
  readonly label: string;
  readonly value: number;
  readonly detail: string;
  readonly percent: number;
  readonly accent: string;
}) {
  const p = clampPercent(percent);

  return (
    <div
      className="rounded-[6px] border p-4"
      style={{ borderColor: PANEL_BORDER, background: "transparent" }}
    >
      <div className="flex items-center gap-3">
        <div
          className="grid h-[70px] w-[70px] shrink-0 place-items-center rounded-full"
          style={{ background: `conic-gradient(${accent} ${p * 3.6}deg, rgba(255,255,255,0.10) 0deg)` }}
        >
          <div className="grid h-[54px] w-[54px] place-items-center rounded-full bg-[#0B0E11]">
            <span className="text-[20px] font-black tabular-nums">{value}</span>
          </div>
        </div>
        <div className="min-w-0">
          <div className="text-[10px] font-black tracking-[0.16em]" style={{ color: accent }}>
            {label}
          </div>
          <div className="mt-1 text-[12px] font-bold leading-snug" style={{ color: MUTED }}>
            {detail}
          </div>
          <div className="mt-2 h-1.5 w-full min-w-[54px] overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full" style={{ width: `${p}%`, background: accent }} />
          </div>
        </div>
      </div>
    </div>
  );
}

function RoomBarChart({
  rows,
}: {
  readonly rows: readonly { id: string; label: string; value: number; active: number }[];
}) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  if (rows.length === 0) {
    return <div className="mt-5 text-[13px] font-bold" style={{ color: SOFT }}>店舗データがありません</div>;
  }

  return (
    <div className="mt-5 space-y-4">
      {rows.map((row) => {
        const width = Math.max(8, (row.value / max) * 100);
        return (
          <div key={row.id}>
            <div className="mb-1.5 flex items-center justify-between gap-3 text-[12px] font-bold">
              <span className="truncate" style={{ color: MUTED }}>{row.label}</span>
              <span className="shrink-0 tabular-nums">
                {row.value.toLocaleString()}h
                {row.active > 0 && <span style={{ color: PINK }}> / 稼働{row.active}</span>}
              </span>
            </div>
            <div className="h-3 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${width}%`,
                  background: `linear-gradient(90deg, ${CYAN}, ${VIOLET})`,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function AvailabilityCalendar({
  days,
  maxCount,
}: {
  readonly days: readonly ({ day: number; key: string; count: number; isToday: boolean } | null)[];
  readonly maxCount: number;
}) {
  return (
    <div className="mt-5">
      <div className="grid grid-cols-7 text-center text-[10px] font-black" style={{ color: SOFT }}>
        {["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-7 gap-2">
        {days.map((day, index) => {
          if (!day) return <span key={`empty-${index}`} className="aspect-square" />;
          const intensity = day.count / maxCount;
          const background =
            day.count === 0
              ? "rgba(255,255,255,0.035)"
              : `rgba(232,25,44,${0.22 + intensity * 0.58})`;
          return (
            <div
              key={day.key}
              className="relative grid aspect-square place-items-center rounded-[6px] border text-[12px] font-black tabular-nums"
              style={{
                borderColor: day.isToday ? PINK : "rgba(255,255,255,0.07)",
                background,
                color: day.count > 0 ? "#FFF8F6" : MUTED,
              }}
            >
              {day.day}
              {day.count > 0 && (
                <span
                  className="absolute bottom-1 right-1 h-1.5 w-1.5 rounded-full"
                  style={{ background: CYAN }}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
