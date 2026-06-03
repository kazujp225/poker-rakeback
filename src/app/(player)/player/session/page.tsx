"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { getActiveSession, getPlayerSessionHistory } from "@/lib/actions/sessions";
import { INK, PINK, SURFACE_MUTED, headingEn, BORDER } from "@/lib/theme";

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
  const { data: sessionData, status } = useSession();
  const [active, setActive] = useState<ActiveSession>(null);
  const [history, setHistory] = useState<SessionHistory>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (status === "loading") return;
    if (status !== "authenticated" || sessionData?.user?.role !== "player") {
      setIsLoading(false);
      return;
    }
    const playerId = sessionData.user.id;
    (async () => {
      setIsLoading(true);
      const [a, h] = await Promise.all([
        getActiveSession(playerId),
        getPlayerSessionHistory(playerId, 20),
      ]);
      setActive(a);
      setHistory(h);
      setIsLoading(false);
    })();
  }, [status, sessionData]);

  if (status === "loading" || isLoading) {
    return (
      <div className="min-h-screen px-4 py-10 flex justify-center items-center" style={{ background: "#0B0E11", color: INK }}>
        <div className="animate-spin h-8 w-8 rounded-full border-4 border-t-transparent" style={{ borderColor: `${PINK} transparent transparent transparent` }} />
      </div>
    );
  }

  if (status !== "authenticated" || sessionData?.user?.role !== "player") {
    return (
      <div className="min-h-screen px-4 py-10" style={{ background: "#0B0E11", color: INK }}>
        <div className="rounded-[6px] border px-6 py-8" style={{ borderColor: BORDER, background: "transparent" }}>
          <p>プレイヤーとしてログインしてください。</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen px-4 py-10 max-w-3xl mx-auto" style={{ background: "#0B0E11", color: INK }}>
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-[40px] md:text-[56px] leading-none" style={headingEn}>Session</h1>
        <p className="text-[13px] mt-2 opacity-60">稼働の開始・再開・履歴</p>
      </div>

      {/* Active session card */}
      {active ? (
        <div
          className="rounded-[6px] border-2 px-6 py-6 mb-6"
          style={{ borderColor: SURFACE_MUTED, background: "transparent" }}
        >
          <div className="flex items-center justify-between mb-3">
            <span
              className="inline-block rounded-full px-3 py-1 text-[11px] font-black tracking-[0.18em]"
              style={{ background: PINK, color: "#FFF8F6" }}
            >
              {active.status === "active" ? "ACTIVE" : "BREAK"}
            </span>
            <span className="text-[12px] opacity-50">開始: {formatJst(active.startedAt)}</span>
          </div>
          <h2 className="text-[20px] font-bold mb-1">{active.room?.name}</h2>
          <p className="text-[14px] opacity-60 mb-4">
            {active.currentRateLabel} ／ 席#{active.currentSeatNo}
          </p>
          <Link href="/player/session/active">
            <button
              className="rounded-full border-2 px-6 py-3 text-[14px] font-bold transition-opacity hover:opacity-80"
              style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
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
        <Link href="/player/session/start">
          <button
            className="rounded-full border-2 px-6 py-3 text-[14px] font-bold transition-opacity hover:opacity-80 disabled:opacity-40"
            style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
            disabled={!!active}
          >
            新しい稼働を開始
          </button>
        </Link>
      </div>

      {/* History */}
      <div className="mb-4">
        <p className="text-[10px] font-black tracking-[0.18em] mb-4" style={{ color: PINK }}>HISTORY</p>
      </div>

      {history.length === 0 ? (
        <div
          className="rounded-[6px] border px-6 py-8 text-center"
          style={{ borderColor: BORDER, background: "transparent" }}
        >
          <p className="text-[14px] opacity-50">まだ稼働履歴がありません</p>
        </div>
      ) : (
        <div className="space-y-3">
          {history.map((s) => (
            <div
              key={s.id}
              className="rounded-[6px] border px-5 py-4"
              style={{ borderColor: BORDER, background: "transparent" }}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-[12px] opacity-50 tabular-nums">{formatJst(s.startedAt)}</span>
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
              <div className="flex items-center gap-4 text-[13px] opacity-60">
                <span>{s.currentRateLabel ?? "-"}</span>
                <span className="tabular-nums">稼働 {formatMinutes(s.totalPlayMinutes ?? 0)}</span>
                <span className="tabular-nums">休憩 {formatMinutes(s.totalBreakMinutes ?? 0)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
