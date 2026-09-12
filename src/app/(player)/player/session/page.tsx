"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  getActiveSession,
  getPlayerSessionHistory,
} from "@/lib/actions/sessions";
import { INK, PINK, SURFACE_MUTED, headingEn, BORDER, DARK, ACCENT } from "@/lib/theme";
import { LineContactCta } from "@/components/line-contact-cta";
import { useI18n } from "@/lib/i18n";

type ActiveSession = Awaited<ReturnType<typeof getActiveSession>>;
type SessionHistory = Awaited<ReturnType<typeof getPlayerSessionHistory>>;

function formatJst(d: Date | string) {
  if (!d) return "-";
  const dateObj = new Date(d);
  if (isNaN(dateObj.getTime())) return "-";
  const jst = new Date(dateObj.getTime() + 9 * 60 * 60 * 1000);
  const mm = String(jst.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(jst.getUTCDate()).padStart(2, "0");
  const hh = String(jst.getUTCHours()).padStart(2, "0");
  const min = String(jst.getUTCMinutes()).padStart(2, "0");
  return `${mm}/${dd} ${hh}:${min}`;
}

function formatMinutes(m: number) {
  const h = Math.floor(m / 60);
  const min = m % 60;
  return h > 0 ? `${h}時間${min}分` : `${min}分`;
}

export default function SessionIndexPage() {
  const { t } = useI18n();
  const { data: sessionData, status } = useSession();
  const playerId = sessionData?.user?.role === "player" ? sessionData.user.id : "";
  const [active, setActive] = useState<ActiveSession>(null);
  const [history, setHistory] = useState<SessionHistory>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeError, setActiveError] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const [loadedPlayerId, setLoadedPlayerId] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (status !== "authenticated" || !playerId) return;
    let mounted = true;
    (async () => {
      setIsLoading(true);
      const [a, h] = await Promise.allSettled([
        getActiveSession(playerId),
        getPlayerSessionHistory(playerId, 20),
      ]);
      if (mounted) {
        setActive(a.status === "fulfilled" ? a.value : null);
        setHistory(h.status === "fulfilled" ? h.value : []);
        setActiveError(a.status === "rejected");
        setHistoryError(h.status === "rejected");
        setLoadedPlayerId(playerId);
        setIsLoading(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, [playerId, status, retry]);

  if (isLoading || status !== "authenticated" || !playerId || loadedPlayerId !== playerId) {
    return (
      <div className="min-h-screen px-4 py-10 flex justify-center items-center" style={{ background: "var(--canvas)", color: INK }}>
        <div className="animate-spin h-8 w-8 rounded-full border-4 border-t-transparent" style={{ borderColor: `${ACCENT} transparent transparent transparent` }} />
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full min-w-0 px-4 py-10 max-w-3xl mx-auto lg:max-w-none lg:px-6" style={{ background: "var(--canvas)", color: INK }}>
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-[40px] md:text-[56px] leading-none" style={headingEn}>Session</h1>
        <p className="text-[13px] mt-2 opacity-60">稼働の開始・再開・履歴</p>
      </div>

      {/* Active session card */}
      {activeError ? (
        <Alert tone="danger" className="mb-6">
          <p>現在の稼働状況を取得できませんでした。</p>
          <Button type="button" className="mt-3" onClick={() => setRetry(value => value + 1)}>再試行</Button>
        </Alert>
      ) : active ? (
        <div
          className="rounded-[6px] border-2 px-6 py-6 mb-6"
          style={{ borderColor: SURFACE_MUTED, background: "transparent" }}
        >
          <div className="flex items-center justify-between mb-3">
            <span
              className="inline-block rounded-full px-3 py-1 text-[11px] font-black tracking-[0.18em]"
              style={{ background: ACCENT, color: DARK }}
            >
              {active.status === "active" ? "ACTIVE" : "BREAK"}
            </span>
            <span className="text-[12px] opacity-70">開始: {formatJst(active.startedAt)}</span>
          </div>
          <h2 className="text-[20px] font-bold mb-1">{active.room?.name}</h2>
          <p className="text-[14px] opacity-60 mb-4">
            {active.currentRateLabel} ／ {t("seat")}#{active.currentSeatNo}
          </p>
          <Link href="/player/session/active">
            <button
              className="rounded-full border-2 px-6 py-3 text-[14px] font-bold transition-opacity hover:opacity-80"
              style={{ borderColor: BORDER, background: ACCENT, color: DARK }}
            >
              稼働画面へ
            </button>
          </Link>
        </div>
      ) : (
        <div
          className="rounded-[6px] border px-6 py-5 mb-6"
          style={{ borderColor: BORDER, background: "transparent" }}
        >
          <p className="text-[10px] font-black tracking-[0.18em] mb-1" style={{ color: PINK }}>INFO</p>
          <p className="text-[14px]">承認済みの店舗を選んでセッションを開始してください。</p>
        </div>
      )}

      {/* Start button */}
      <div className="flex justify-end mb-8">
        {active || activeError ? (
          <button
            className="rounded-full border-2 px-6 py-3 text-[14px] font-bold transition-opacity hover:opacity-80 disabled:opacity-40"
            style={{ borderColor: BORDER, background: ACCENT, color: DARK }}
            disabled
          >
            新しい稼働を開始
          </button>
        ) : (
          <Link
            href="/player/session/start"
            className="rounded-full border-2 px-6 py-3 text-[14px] font-bold transition-opacity hover:opacity-80"
            style={{ borderColor: BORDER, background: ACCENT, color: DARK }}
          >
            新しい稼働を開始
          </Link>
        )}
      </div>

      {/* History */}
      <div className="mb-4">
        <p className="text-[10px] font-black tracking-[0.18em] mb-4" style={{ color: PINK }}>HISTORY</p>
      </div>

      {historyError ? (
        <Alert tone="danger">
          <p>稼働履歴を取得できませんでした。</p>
          <Button type="button" className="mt-3" onClick={() => setRetry(value => value + 1)}>再試行</Button>
        </Alert>
      ) : history.length === 0 ? (
        <div
          className="rounded-[6px] border px-6 py-8 text-center"
          style={{ borderColor: BORDER, background: "transparent" }}
        >
          <p className="text-[14px] opacity-70">まだ稼働履歴がありません</p>
        </div>
      ) : (
        <div className="space-y-3 lg:grid lg:grid-cols-[repeat(auto-fit,minmax(420px,1fr))] lg:gap-3 lg:space-y-0">
          {history.map((s) => (
            <div
              key={s.id}
              className="rounded-[6px] border px-5 py-4"
              style={{ borderColor: BORDER, background: "transparent" }}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-[12px] opacity-70 tabular-nums">{formatJst(s.startedAt)}</span>
                {s.status === "completed" ? (
                  <span
                    className="inline-block rounded-full px-3 py-0.5 text-[10px] font-black tracking-[0.18em]"
                    style={{ background: "#e6f9ec", color: "#00772f" }}
                  >
                    完了
                  </span>
                ) : (
                  <span
                    className="inline-block rounded-full px-3 py-0.5 text-[10px] font-black tracking-[0.18em]"
                    style={{ background: "#fce4ec", color: "#c62828" }}
                  >
                    強制終了
                  </span>
                )}
              </div>
              <p className="text-[15px] font-bold mb-1">{s.room?.name}</p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] opacity-60">
                <span>{s.currentRateLabel ?? "-"}</span>
                <span className="tabular-nums">稼働 {formatMinutes(s.totalPlayMinutes ?? 0)}</span>
                <span className="tabular-nums">休憩 {formatMinutes(s.totalBreakMinutes ?? 0)}</span>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3" style={{ borderColor: `${BORDER}44` }}>
                <div className="text-[12px] tabular-nums" style={{ color: INK, opacity: 0.7 }}>
                  開始 {formatJst(s.startedAt)} ／ 終了 {s.endedAt ? formatJst(s.endedAt) : "-"}
                </div>
                {!s.events[0] && (
                  <span className="text-[11px]" style={{ color: INK, opacity: 0.7 }}>
                    時刻の誤りは店舗スタッフまたは運営へご連絡ください
                  </span>
                )}
              </div>

              {s.events[0] && (
                <div
                  className="mt-4 rounded-[4px] border px-4 py-3"
                  style={{ borderColor: "#D97706", background: "rgba(217,119,6,0.10)" }}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-black" style={{ color: "#F59E0B" }}>
                        開始・休憩・終了時刻の修正を申請中
                      </p>
                      <p className="mt-1 text-[12px]">
                        希望終了時刻: {formatJst(s.events[0].occurredAt)}
                      </p>
                    </div>
                    <span
                      className="rounded-full px-3 py-1 text-[9px] font-black tracking-[0.12em]"
                      style={{ background: "#D97706", color: "#0B0E11" }}
                    >
                      承認待ち
                    </span>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* LINE お問い合わせ */}
      <div className="mt-6">
        <LineContactCta />
      </div>

    </div>
  );
}
