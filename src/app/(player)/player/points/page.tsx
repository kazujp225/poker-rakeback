"use client";

import Link from "next/link";
import { useMockStore } from "@/lib/mock-store/provider";
import { INK, PINK, YELLOW, CREAM, headingEn, BORDER } from "@/lib/theme";
import {
  formatJst,
  getPendingPointsOfPlayer,
  getPlayerBalance,
} from "@/lib/mock-store/selectors";

function StatusPill({ status }: { status: string }) {
  const map: Record<string, { text: string; bg: string; fg: string }> = {
    applied: { text: "確定", bg: "#00963c", fg: "#fff" },
    pending: { text: "承認待ち", bg: YELLOW, fg: INK },
    approved: { text: "承認済", bg: PINK, fg: "#fff" },
    rejected: { text: "却下", bg: "#c4233b", fg: "#fff" },
  };
  const s = map[status] ?? { text: status, bg: "rgba(255,255,255,0.05)", fg: INK };
  return (
    <span
      className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-black tracking-[0.08em]"
      style={{ background: s.bg, color: s.fg }}
    >
      {s.text}
    </span>
  );
}

function entryTypeLabel(entryType: string): string {
  const labels: Record<string, string> = {
    grant: "稼働ポイント付与",
    grant_bonus: "達成報酬ボーナス",
    expire: "有効期限切れ",
    exchange_reserve: "ポイント交換",
    exchange_confirm: "ポイント交換（確定）",
    exchange_cancel: "ポイント交換（取消）",
    adjust: "調整",
    point2_preload: "未承認ポイント配布",
    point2_activate: "未承認ポイント有効化",
  };
  return labels[entryType] ?? entryType;
}

export default function PointsPage() {
  const { state } = useMockStore();
  const { auth } = state;
  if (auth.role !== "player") {
    return (
      <div className="min-h-screen" style={{ background: "#0B0E11", color: INK }}>
        <div className="mx-auto max-w-[640px] px-4 pt-16 text-center">
          <div
            className="rounded-[6px] border p-8"
            style={{ borderColor: BORDER, background: "transparent" }}
          >
            <p className="text-[14px] font-bold">プレイヤーとしてログインしてください。</p>
          </div>
        </div>
      </div>
    );
  }
  const playerId = auth.playerId;
  const balance = getPlayerBalance(state, playerId);
  const pending = getPendingPointsOfPlayer(state, playerId);
  const ledger = state.ledger
    .filter((e) => e.playerId === playerId)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

  return (
    <div className="min-h-screen" style={{ background: "#0B0E11", color: INK }}>
      <div className="mx-auto max-w-[640px] px-4 pt-8 pb-16">
        {/* Header */}
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span
              className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.18em]"
              style={{ background: PINK, color: "#FFF8F6" }}
            >
              POINTS
            </span>
            <h1
              className="mt-3"
              style={{ ...headingEn, color: INK, fontSize: "clamp(32px, 10vw, 48px)" }}
            >
              Points.
            </h1>
            <p className="mt-2 text-[13px] leading-6" style={{ opacity: 0.72 }}>
              円建ての統一ポイント。最終稼働日から1年で有効期限が更新されます
            </p>
          </div>
          <Link
            href="/player/exchange"
            className="inline-flex h-11 items-center justify-center rounded-full border px-6 text-[12px] font-black tracking-[0.1em]"
            style={{ background: PINK, color: "#FFF8F6", borderColor: BORDER }}
          >
            EXCHANGE
          </Link>
        </div>

        {/* Stats */}
        <div className="grid gap-3 md:grid-cols-3 mb-8">
          <div
            className="rounded-[6px] border p-5"
            style={{ borderColor: BORDER, background: "transparent" }}
          >
            <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
              BALANCE
            </div>
            <p className="mt-2 text-[32px] font-black tabular-nums">
              {balance.toLocaleString()}
              <span className="text-[13px] font-bold" style={{ opacity: 0.5 }}>pt</span>
            </p>
          </div>
          <div
            className="rounded-[6px] border p-5"
            style={{ borderColor: BORDER, background: "transparent" }}
          >
            <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
              PENDING
            </div>
            <p className="mt-2 text-[32px] font-black tabular-nums">
              {pending.toLocaleString()}
              <span className="text-[13px] font-bold" style={{ opacity: 0.5 }}>pt</span>
            </p>
          </div>
          <div
            className="rounded-[6px] border p-5"
            style={{ borderColor: BORDER, background: "transparent" }}
          >
            <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
              EXPIRES
            </div>
            <p className="mt-2 text-[18px] font-black">
              {ledger.find((e) => e.expiresAt) ? formatJst(ledger.find((e) => e.expiresAt)!.expiresAt) : "-"}
            </p>
          </div>
        </div>

        {/* Ledger History (card-based list) */}
        <div className="mb-4">
          <span
            className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.18em]"
            style={{ background: PINK, color: "#FFF8F6" }}
          >
            HISTORY
          </span>
          <h2
            className="mt-3"
            style={{ ...headingEn, color: INK, fontSize: "clamp(22px, 7vw, 32px)" }}
          >
            Ledger.
          </h2>
        </div>

        <div
          className="overflow-hidden rounded-[6px] border"
          style={{ borderColor: BORDER, background: "transparent" }}
        >
          {ledger.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-[13px] font-bold" style={{ opacity: 0.5 }}>
                履歴がありません
              </p>
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: "rgba(36,25,22,0.1)" }}>
              {ledger.map((e) => (
                <div key={e.id} className="px-4 py-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[13px] font-black">
                          {entryTypeLabel(e.entryType)}
                        </span>
                        <StatusPill status={e.status} />
                      </div>
                      {e.note && (
                        <p className="mt-0.5 text-[11px]" style={{ opacity: 0.5 }}>
                          {e.note}
                        </p>
                      )}
                      <p className="mt-1 text-[11px]" style={{ opacity: 0.4 }}>
                        {formatJst(e.createdAt)}
                      </p>
                    </div>
                    <span
                      className="text-[16px] font-black tabular-nums whitespace-nowrap"
                      style={{ color: e.pointsDelta >= 0 ? "#00772f" : "#c4233b" }}
                    >
                      {e.pointsDelta >= 0 ? "+" : ""}
                      {e.pointsDelta.toLocaleString()}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
