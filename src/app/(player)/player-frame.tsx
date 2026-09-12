"use client";

import Link from "next/link";
import { useAuth } from "@/lib/hooks/use-auth";
import { useCallback, useEffect, useRef, useState } from "react";
import { INK, PINK, BORDER, DARK, ACCENT } from "@/lib/theme";
import { AppFrame, UnauthenticatedMessage } from "@/components/app-frame";
import { useI18n } from "@/lib/i18n";
import { getActiveSession } from "@/lib/actions/sessions";

type ActiveSession = Awaited<ReturnType<typeof getActiveSession>>;

// ponytail: JSON 経由のため Date 項目は ISO 文字列で届く。フレームが日時として読むのは
// startedAt だけで、formatElapsed は文字列も受ける。日時を増やすときは変換を足すこと。
async function fetchActiveSessionForPoll(): Promise<ActiveSession> {
  const response = await fetch("/api/player/active-session", { cache: "no-store" });
  if (!response.ok) throw new Error(`active session request failed with HTTP ${response.status}`);
  const body = (await response.json()) as { session: ActiveSession };
  return body.session;
}

function formatElapsed(startedAt: Date | string, now: number) {
  const elapsedSeconds = Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 1000));
  const hours = Math.floor(elapsedSeconds / 3600);
  const minutes = Math.floor((elapsedSeconds % 3600) / 60);
  const seconds = elapsedSeconds % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function PlayerFrame({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isLoading, signOut } = useAuth();
  const { t } = useI18n();
  const [mounted, setMounted] = useState(false);
  const activeOwnerId = !isLoading && isAuthenticated && user?.role === "player" ? user.id : "";
  const [activeSessionState, setActiveSessionState] = useState<{
    ownerId: string;
    data: ActiveSession;
    error: string;
    loading: boolean;
  }>({ ownerId: activeOwnerId, data: null, error: "", loading: Boolean(activeOwnerId) });
  const [now, setNow] = useState(Date.now());
  const requestGeneration = useRef(0);
  const inFlightRequest = useRef<{ ownerId: string; generation: number } | null>(null);
  const currentOwner = useRef(activeOwnerId);
  currentOwner.current = activeOwnerId;

  const isCurrentOwner = activeSessionState.ownerId === activeOwnerId;
  const activeSession = isCurrentOwner ? activeSessionState.data : null;
  const activeSessionError = isCurrentOwner ? activeSessionState.error : "";
  const activeSessionLoading = isCurrentOwner ? activeSessionState.loading : Boolean(activeOwnerId);

  const tabs = [
    { href: "/player/home", label: t("home") },
    { href: "/player/availability", label: t("plan") },
    { href: "/player/session", label: t("play") },
    { href: "/player/points", label: t("points") },
    { href: "/player/pay", label: t("pay") },
    { href: "/player/profile", label: t("my_page") },
  ] as const;

  useEffect(() => {
    setMounted(true);
  }, []);

  const loadActiveSession = useCallback(async (viaPoll = false) => {
    if (!activeOwnerId) return;
    const ownerId = activeOwnerId;
    if (inFlightRequest.current?.ownerId === ownerId) return;
    const generation = ++requestGeneration.current;
    const token = { ownerId, generation };
    inFlightRequest.current = token;
    setActiveSessionState((current) => current.ownerId === ownerId
      ? { ...current, loading: true }
      : { ownerId, data: null, error: "", loading: true });
    try {
      // ポーリングは GET で取り、Server Action の直列キューに入れない。
      const data = viaPoll ? await fetchActiveSessionForPoll() : await getActiveSession(ownerId);
      if (inFlightRequest.current !== token || generation !== requestGeneration.current || currentOwner.current !== ownerId) return;
      setActiveSessionState({ ownerId, data, error: "", loading: false });
    } catch {
      if (inFlightRequest.current !== token || generation !== requestGeneration.current || currentOwner.current !== ownerId) return;
      setActiveSessionState((current) => current.ownerId === ownerId
        ? { ...current, error: "稼働状況を取得できませんでした", loading: false }
        : { ownerId, data: null, error: "稼働状況を取得できませんでした", loading: false });
    } finally {
      if (inFlightRequest.current === token) inFlightRequest.current = null;
    }
  }, [activeOwnerId]);

  useEffect(() => {
    if (!activeOwnerId) {
      requestGeneration.current += 1;
      inFlightRequest.current = null;
      setActiveSessionState({ ownerId: "", data: null, error: "", loading: false });
      return;
    }
    void loadActiveSession();
    const refreshTimer = window.setInterval(() => {
      if (!document.hidden) void loadActiveSession(true);
    }, 30_000);
    return () => {
      requestGeneration.current += 1;
      if (inFlightRequest.current?.ownerId === activeOwnerId) inFlightRequest.current = null;
      window.clearInterval(refreshTimer);
    };
  }, [activeOwnerId, loadActiveSession]);

  useEffect(() => {
    if (!activeSession) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [activeSession]);

  if (!mounted || isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: "var(--canvas)", color: INK }}>
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-yellow-400/20 border-t-yellow-400" />
      </div>
    );
  }

  if (!isAuthenticated || user?.role !== "player") {
    return <UnauthenticatedMessage message="プレイヤーとしてログインしてください。" />;
  }

  return (
    <AppFrame
      desktopNav
      tabs={tabs}
      logoText={t("player")}
      logoHref="/player/home"
      navStatus={(activeSession || activeSessionError) && (
        <div className="relative z-40 border-t" style={{ borderColor: `color-mix(in srgb, var(--accent) 40%, transparent)`, background: "var(--surface-3)", color: INK }}>
          {activeSession && (
            <Link
              href="/player/session/active"
              className="flex min-h-10 shrink-0 items-center justify-center gap-2 px-4 text-[11px] font-black tabular-nums"
              aria-label={`${activeSession.status === "on_break" ? "休憩中" : "稼働中"} ${formatElapsed(activeSession.startedAt, now)}。稼働画面を開く`}
            >
              <span className="rounded-full px-2 py-0.5 text-[9px] tracking-[0.12em]" style={{ background: ACCENT, color: DARK }}>
                {activeSession.status === "on_break" ? "BREAK" : "ACTIVE"}
              </span>
              <span>{formatElapsed(activeSession.startedAt, now)}</span>
              <span className="max-w-[45%] truncate opacity-60">
                {activeSession.room?.name} / {t("seat")}#{activeSession.currentSeatNo ?? "-"}
              </span>
            </Link>
          )}
          {activeSessionError && (
            <div className="flex min-h-9 items-center justify-center gap-2 px-4 text-[10px] font-bold" style={{ color: PINK }}>
              <span>{activeSessionError}</span>
              <button type="button" className="underline" onClick={() => void loadActiveSession()} disabled={activeSessionLoading}>
                {activeSessionLoading ? "再試行中..." : "再試行"}
              </button>
            </div>
          )}
        </div>
      )}
      headerRight={
        <>
          {user && (
            <span className="hidden max-w-[120px] truncate text-[11px] font-bold sm:inline" style={{ color: "var(--ink-2)" }}>{user.name}</span>
          )}
          {user ? (
            <button
              type="button"
              onClick={signOut}
              className="rounded-full border px-2 py-1.5 text-[10px] font-black tracking-normal min-[360px]:px-3 min-[360px]:tracking-[0.08em] hover:bg-[color:rgba(var(--overlay-rgb),0.06)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]"
              style={{ borderColor: "rgba(var(--overlay-rgb),0.18)", color: INK }}
            >
              {t("logout")}
            </button>
          ) : (
            <Link
              href="/login"
              className="rounded-full border px-2 py-1 text-[10px] font-black tracking-normal min-[360px]:px-3 min-[360px]:tracking-[0.08em]"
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
