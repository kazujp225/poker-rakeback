"use client";

import Link from "next/link";
import { useMockStore } from "@/lib/mock-store/provider";
import { DARK, INK, PINK, SURFACE_MUTED, headingEn, BORDER } from "@/lib/theme";
import {
  formatJst,
  getActiveSessionOfPlayer,
  getApprovedRoomsForPlayer,
  getPendingPointsOfPlayer,
  getPlayerBalance,
  getRoomById,
} from "@/lib/mock-store/selectors";

export default function PlayerHomePage() {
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
            <p className="text-[14px] font-bold mb-4">プレイヤーとしてログインしてください。</p>
            <Link
              href="/login"
              className="inline-flex h-11 items-center justify-center rounded-full border px-6 text-[12px] font-black tracking-[0.1em]"
              style={{ background: PINK, color: "#FFF8F6", borderColor: BORDER }}
            >
              LOGIN
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const playerId = auth.playerId;
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return null;

  const active = getActiveSessionOfPlayer(state, playerId);
  const approvedRooms = getApprovedRoomsForPlayer(state, playerId);
  const pending = state.promoApplications.find(
    (a) => a.playerId === playerId && a.adminStatus === "pending"
  );
  const anyApproved = approvedRooms.length > 0;
  const balance = getPlayerBalance(state, playerId);
  const pendingPts = getPendingPointsOfPlayer(state, playerId);

  // 次の行動カード
  let nextTitle = "";
  let nextBody = "";
  let nextCta: { href: string; label: string } | null = null;
  if (active) {
    const room = getRoomById(state, active.roomId);
    nextTitle = "稼働中";
    nextBody = `${room?.name ?? "-"} / ${active.currentRateLabel ?? "-"}`;
    nextCta = { href: "/player/session/active", label: "稼働画面へ" };
  } else if (player.registrationStage === "tier1") {
    nextTitle = "プロモ申込で稼働準備をしよう";
    nextBody = "パスポート・フライトチケットを登録して対象店舗の認証を受けます。";
    nextCta = { href: "/player/profile", label: "プロモを申し込む" };
  } else if (pending) {
    nextTitle = "管理者が書類を確認中";
    nextBody = "通常1〜2営業日ほどで承認されます。";
  } else if (!anyApproved) {
    nextTitle = "対象店舗の認証待ち";
    nextBody = "地域内の各店舗の認証を待っています。1店舗以上承認されるとプレイヤーズカード登録が可能になります。";
    nextCta = { href: "/player/profile", label: "認証状況を見る" };
  } else if (player.registrationStage !== "tier3") {
    nextTitle = "現地でプレイヤーズカード番号を登録しよう";
    nextBody = "承認された店舗ごとにカード番号を登録できます。";
    nextCta = { href: "/player/profile", label: "カード番号を登録" };
  } else {
    nextTitle = "稼働開始できます";
    nextBody = "承認済みの店舗を選んでセッションを開始してください。";
    nextCta = { href: "/player/session/start", label: "稼働を開始する" };
  }

  return (
    <div className="min-h-screen" style={{ background: "#0B0E11", color: INK }}>
      <div className="mx-auto max-w-[640px] px-4 pt-8 pb-16">
        {/* Header */}
        <div className="mb-8">
          <span
            className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.18em]"
            style={{ background: PINK, color: "#FFF8F6" }}
          >
            HOME
          </span>
          <h1
            className="mt-3"
            style={{ ...headingEn, color: INK, fontSize: "clamp(32px, 10vw, 48px)" }}
          >
            Hello,
          </h1>
          <p className="mt-2 text-[15px] font-bold" style={{ opacity: 0.72 }}>
            {player.screenName}さん、お帰りなさい
          </p>
        </div>

        {/* Next Action Card */}
        <div
          className="mb-6 rounded-[6px] border p-5"
          style={{ borderColor: BORDER, background: SURFACE_MUTED }}
        >
          <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
            NEXT ACTION
          </div>
          <h2 className="mt-2 text-[18px] font-black">{nextTitle}</h2>
          <p className="mt-1 text-[13px] leading-6" style={{ opacity: 0.78 }}>
            {nextBody}
          </p>
          {nextCta && (
            <Link
              href={nextCta.href}
              className="mt-4 inline-flex h-11 items-center justify-center rounded-full border px-6 text-[12px] font-black tracking-[0.1em] transition-colors"
              style={{ background: DARK, color: "#FFF8F6", borderColor: BORDER }}
            >
              {nextCta.label}
            </Link>
          )}
        </div>

        {/* Stats Grid */}
        <div className="grid gap-3 md:grid-cols-3 mb-6">
          <div
            className="rounded-[6px] border p-5"
            style={{ borderColor: BORDER, background: "transparent" }}
          >
            <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
              BALANCE
            </div>
            <p className="mt-2 text-[28px] font-black tabular-nums">
              {balance.toLocaleString()}
              <span className="text-[13px] font-bold" style={{ opacity: 0.5 }}>pt</span>
            </p>
            {pendingPts > 0 && (
              <p className="mt-1 text-[12px] font-bold" style={{ color: PINK }}>
                承認待ち +{pendingPts.toLocaleString()}pt
              </p>
            )}
          </div>
          <div
            className="rounded-[6px] border p-5"
            style={{ borderColor: BORDER, background: "transparent" }}
          >
            <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
              ROOMS
            </div>
            <p className="mt-2 text-[28px] font-black tabular-nums">
              {approvedRooms.length}
              <span className="text-[13px] font-bold" style={{ opacity: 0.5 }}>店舗</span>
            </p>
          </div>
          <div
            className="rounded-[6px] border p-5"
            style={{ borderColor: BORDER, background: "transparent" }}
          >
            <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
              LAST ACTIVE
            </div>
            <p className="mt-2 text-[18px] font-black">
              {formatJst(player.lastActiveAt)}
            </p>
          </div>
        </div>

        {/* Quick links */}
        <div
          className="rounded-[6px] border p-5"
          style={{ borderColor: BORDER, background: "transparent" }}
        >
          <div className="text-[10px] font-black tracking-[0.18em] mb-3" style={{ color: PINK }}>
            QUICK LINKS
          </div>
          <div className="grid gap-2">
            <Link
              href="/"
              className="flex items-center justify-between rounded-[4px] border px-4 py-3 text-[13px] font-bold transition-colors"
              style={{ borderColor: BORDER }}
            >
              <span>トップページ・ニュース</span>
              <span style={{ color: PINK }}>→</span>
            </Link>
            <Link
              href="/player/session"
              className="flex items-center justify-between rounded-[4px] border px-4 py-3 text-[13px] font-bold transition-colors"
              style={{ borderColor: BORDER }}
            >
              <span>稼働履歴</span>
              <span style={{ color: PINK }}>→</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
