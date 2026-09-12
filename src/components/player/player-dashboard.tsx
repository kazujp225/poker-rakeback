"use client";

import { useEffect, useState } from "react";
import { getActiveSessionWithDetails } from "@/lib/actions/sessions";
import { getPlayerPointsSummary } from "@/lib/actions/points";
import { SessionControls } from "./session-controls";
import { INK, PINK, SURFACE_MUTED, BORDER, headingEn, DARK, ACCENT } from "@/lib/theme";
import { useI18n } from "@/lib/i18n";

// Prismaの戻り値の型を簡略化して定義するか、Anyで受ける
type SessionDetails = any;
type PointsSummary = any;

export function PlayerDashboard({ playerId }: { playerId: string }) {
  const { t } = useI18n();
  const [session, setSession] = useState<SessionDetails | null>(null);
  const [points, setPoints] = useState<PointsSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  // 1秒ごとに更新して稼働時間をリアルタイム計算する用
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const fetchData = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [sessionData, pointsData] = await Promise.all([
        getActiveSessionWithDetails(playerId).catch(() => null),
        getPlayerPointsSummary(playerId).catch(() => null),
      ]);
      setSession(sessionData);
      setPoints(pointsData ?? {
        currentBalance: 0,
        standardPoints: 0,
        promoPoints: 0,
        totalGranted: 0,
        totalUsed: 0,
      });
    } catch {
      setSession(null);
      setPoints({
        currentBalance: 0,
        standardPoints: 0,
        promoPoints: 0,
        totalGranted: 0,
        totalUsed: 0,
      });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [playerId]);

  if (isLoading) {
    return (
      <div className="flex justify-center items-center py-10">
        <div className="animate-spin h-8 w-8 rounded-full border-4 border-t-transparent" style={{ borderColor: `${ACCENT} transparent transparent transparent` }}></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-[6px] border p-5" style={{ borderColor: BORDER, background: SURFACE_MUTED }}>
        <p className="text-[#c62828] font-bold">エラーが発生しました</p>
        <p className="text-[14px] mt-2 text-[color:var(--ink)]">{error}</p>
        <button
          onClick={fetchData}
          className="mt-4 rounded-full border px-4 py-2 text-[12px] font-bold transition-opacity hover:opacity-80"
          style={{ borderColor: BORDER, background: "transparent", color: INK }}
        >
          再読み込み
        </button>
      </div>
    );
  }

  // 稼働時間の計算 (簡易版)
  let playMinutes = 0;
  if (session && session.status === "active") {
    // 最初のイベント(start)からの経過時間を表示用とする簡易ロジック
    // （厳密な休憩除外は selectors.ts の computePlayMinutes を移行して使う想定）
    const startMs = new Date(session.startedAt).getTime();
    playMinutes = Math.floor((now - startMs) / 60000);
  }

  return (
    <div className="space-y-6">
      {/* ポイントカード — 合計 */}
      <div
        className="rounded-[6px] border p-5"
        style={{ borderColor: BORDER, background: SURFACE_MUTED }}
      >
        <div className="text-[10px] font-black tracking-[0.18em] mb-2" style={{ color: PINK }}>
          TOTAL BALANCE
        </div>
        <p className="text-[36px] font-black tabular-nums leading-none">
          {(points?.currentBalance ?? 0).toLocaleString()}
          <span className="text-[14px] font-bold ml-2" style={{ opacity: 0.5 }}>pt</span>
        </p>
        <p className="text-[11px] mt-2" style={{ opacity: 0.4 }}>
          通常 + 特典の合計（交換時はこの合計が利用可能）
        </p>
      </div>

      {/* ポイントカード — 通常 / 特典 */}
      <div className="grid grid-cols-2 gap-3">
        {/* 通常ポイント */}
        <div
          className="rounded-[6px] border p-4"
          style={{ borderColor: BORDER, background: "transparent" }}
        >
          <span
            className="inline-block rounded-full px-2.5 py-0.5 text-[9px] font-black tracking-[0.14em] mb-3"
            style={{ background: ACCENT, color: DARK }}
          >
            通常
          </span>
          <p className="text-[22px] font-black tabular-nums leading-none">
            {(points?.normalBalance ?? 0).toLocaleString()}
            <span className="text-[11px] font-bold ml-1" style={{ opacity: 0.5 }}>pt</span>
          </p>
          <p className="text-[10px] mt-2" style={{ opacity: 0.4 }}>稼働・ボーナス承認済み</p>
          {(points?.pendingPoints ?? 0) > 0 && (
            <p className="text-[11px] mt-1.5" style={{ color: "#b8860b" }}>
              +{(points.pendingPoints).toLocaleString()} 審査中
            </p>
          )}
        </div>
        {/* 特典ポイント */}
        <div
          className="rounded-[6px] border p-4"
          style={{ borderColor: "#7C3AED40", background: "rgba(124,58,237,0.05)" }}
        >
          <span
            className="inline-block rounded-full px-2.5 py-0.5 text-[9px] font-black tracking-[0.14em] mb-3"
            style={{ background: "#7C3AED", color: "#FFF" }}
          >
            特典
          </span>
          <p className="text-[22px] font-black tabular-nums leading-none">
            {(points?.promoBalance ?? 0).toLocaleString()}
            <span className="text-[11px] font-bold ml-1" style={{ opacity: 0.5 }}>pt</span>
          </p>
          <p className="text-[10px] mt-2" style={{ opacity: 0.4 }}>事前配布・達成型</p>
          {(points?.promoActiveCount ?? 0) > 0 && (
            <p className="text-[11px] mt-1.5" style={{ color: "#7C3AED" }}>
              {points.promoActiveCount}件の特典進行中
            </p>
          )}
        </div>
      </div>

      {/* セッションカード */}
      <div
        className="rounded-[6px] border p-6"
        style={{ borderColor: BORDER, background: SURFACE_MUTED }}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
            CURRENT SESSION
          </div>
          <span
            className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.18em]"
            style={{
              background: session?.status === "active" ? ACCENT : "transparent",
              color: session?.status === "active" ? "var(--ink)" : INK,
              border: `1px solid ${session?.status === "active" ? "transparent" : BORDER}`
            }}
          >
            {session ? (session.status === "active" ? "ACTIVE" : "ON BREAK") : "INACTIVE"}
          </span>
        </div>

        {session ? (
          <div className="mb-6">
            <h3 className="text-[20px] font-bold mb-1">{session.room?.name || "店舗名"}</h3>
            <p className="text-[14px] opacity-60 mb-4">
              {session.currentRateLabel} ／ {t("seat")}#{session.currentSeatNo}
            </p>
            <div className="text-center py-4 bg-black/20 rounded-[4px]">
              <p className="text-[10px] font-black tracking-[0.18em] mb-1" style={{ color: PINK }}>PLAY TIME</p>
              <div className="text-[40px] tabular-nums font-bold" style={headingEn}>
                {String(Math.floor(playMinutes / 60)).padStart(2, "0")}:{String(playMinutes % 60).padStart(2, "0")}
              </div>
            </div>
          </div>
        ) : (
          <div className="mb-6 text-[14px] opacity-60">
            稼働中のセッションはありません。
          </div>
        )}

        <SessionControls 
          sessionId={session?.id} 
          roomId="dummy-room-id" /* 実際は選択した店舗IDなどを渡す */
          tableId="dummy-table-id"
          onSuccess={fetchData} 
        />
      </div>
    </div>
  );
}
