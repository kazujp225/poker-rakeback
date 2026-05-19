"use client";

import Link from "next/link";
import { useMockStore } from "@/lib/mock-store/provider";
import { INK, PINK, SURFACE_MUTED, SURFACE_TRANSPARENT, headingEn, BORDER } from "@/lib/theme";
import {
  formatJst,
  formatMinutes,
  getActiveSessionOfPlayer,
  getRoomById,
} from "@/lib/mock-store/selectors";

export default function SessionIndexPage() {
  const { state } = useMockStore();
  const { auth } = state;
  if (auth.role !== "player") {
    return (
      <div className="min-h-screen px-4 py-10" style={{ background: "#0B0E11", color: INK }}>
        <div className="rounded-[6px] border px-6 py-8" style={{ borderColor: BORDER, background: "transparent" }}>
          <p>プレイヤーとしてログインしてください。</p>
        </div>
      </div>
    );
  }
  const playerId = auth.playerId;
  const active = getActiveSessionOfPlayer(state, playerId);
  const history = state.sessions
    .filter((s) => s.playerId === playerId && (s.status === "completed" || s.status === "force_closed"))
    .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));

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
          <h2 className="text-[20px] font-bold mb-1">{getRoomById(state, active.roomId)?.name}</h2>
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
              <p className="text-[15px] font-bold mb-1">{getRoomById(state, s.roomId)?.name}</p>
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
