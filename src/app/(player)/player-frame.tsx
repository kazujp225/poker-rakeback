"use client";

import Link from "next/link";
import { useAuth } from "@/lib/hooks/use-auth";
import { useState, useEffect } from "react";
import { INK, PINK, BORDER } from "@/lib/theme";
import { AppFrame } from "@/components/app-frame";
import { useI18n } from "@/lib/i18n";
import { getActiveSession } from "@/lib/actions/sessions";

type ActiveSession = Awaited<ReturnType<typeof getActiveSession>>;

function formatElapsed(startedAt: Date | string, now: number) {
  const elapsedSeconds = Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 1000));
  const hours = Math.floor(elapsedSeconds / 3600);
  const minutes = Math.floor((elapsedSeconds % 3600) / 60);
  const seconds = elapsedSeconds % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function PlayerFrame({ children }: { children: React.ReactNode }) {
  const { user, isLoading, signOut } = useAuth();
  const { locale, t } = useI18n();
  const [mounted, setMounted] = useState(false);
  const [activeSession, setActiveSession] = useState<ActiveSession>(null);
  const [now, setNow] = useState(Date.now());

  const tabs = [
    { href: "/player/home", label: t("home"), labelEn: locale === "en" ? "HOME" : t("home") },
    { href: "/player/availability", label: t("plan"), labelEn: locale === "en" ? "SCHEDULE" : t("plan") },
    { href: "/player/session", label: t("play"), labelEn: locale === "en" ? "PLAY" : t("play") },
    { href: "/player/points", label: t("points"), labelEn: locale === "en" ? "POINTS" : t("points") },
    { href: "/player/pay", label: t("pay"), labelEn: locale === "en" ? "PAY" : t("pay") },
    { href: "/player/profile", label: t("my_page"), labelEn: locale === "en" ? "MY PAGE" : t("my_page") },
  ] as const;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!user || user.role !== "player") {
      setActiveSession(null);
      return;
    }
    let cancelled = false;
    const load = async () => {
      const next = await getActiveSession(user.id).catch(() => null);
      if (!cancelled) setActiveSession(next);
    };
    void load();
    const refreshTimer = window.setInterval(load, 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(refreshTimer);
    };
  }, [user?.id, user?.role]);

  useEffect(() => {
    if (!activeSession) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [activeSession]);

  if (!mounted || isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: "#0B0E11", color: INK }}>
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-white/10 border-t-white/60" />
      </div>
    );
  }

  return (
    <AppFrame
      tabs={tabs}
      logoText={t("player")}
      logoHref="/player/home"
      navStatus={activeSession && (
        <Link
          href="/player/session/active"
          className="relative z-40 flex min-h-10 shrink-0 items-center justify-center gap-2 border-t px-4 text-[11px] font-black tabular-nums"
          style={{ borderColor: `${PINK}66`, background: "#1A1D24", color: INK }}
          aria-label={`${activeSession.status === "on_break" ? "休憩中" : "稼働中"} ${formatElapsed(activeSession.startedAt, now)}。稼働画面を開く`}
        >
          <span className="rounded-full px-2 py-0.5 text-[9px] tracking-[0.12em]" style={{ background: PINK, color: "#fff" }}>
            {activeSession.status === "on_break" ? "BREAK" : "ACTIVE"}
          </span>
          <span>{formatElapsed(activeSession.startedAt, now)}</span>
          <span className="max-w-[45%] truncate opacity-60">
            {activeSession.room?.name} / 席#{activeSession.currentSeatNo ?? "-"}
          </span>
        </Link>
      )}
      headerRight={
        <>
          {user && (
            <span className="text-[11px] font-bold" style={{ opacity: 0.5 }}>{user.name}</span>
          )}
          {user ? (
            <button
              type="button"
              onClick={signOut}
              className="rounded-full border px-3 py-1 text-[10px] font-black tracking-[0.08em]"
              style={{ borderColor: "rgba(255,255,255,0.05)", color: INK }}
            >
              {t("logout")}
            </button>
          ) : (
            <Link
              href="/login"
              className="rounded-full border px-3 py-1 text-[10px] font-black tracking-[0.08em]"
              style={{ borderColor: BORDER, color: INK }}
            >
              {t("login")}
            </Link>
          )}
        </>
      }
    >
      {children}
    </AppFrame>
  );
}
