"use client";

import Link from "next/link";
import { useMockStore } from "@/lib/mock-store/provider";
import { DARK, INK, PINK, YELLOW, CREAM, headingEn, BORDER } from "@/lib/theme";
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
          style={{ borderColor: BORDER, background: YELLOW }}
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

        {/* Promotions */}
        <div className="mb-8">
          <div className="mb-4">
            <span
              className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.18em]"
              style={{ background: PINK, color: "#FFF8F6" }}
            >
              PICK UP
            </span>
            <h2
              className="mt-3"
              style={{ ...headingEn, color: INK, fontSize: "clamp(24px, 8vw, 36px)" }}
            >
              Promotions.
            </h2>
          </div>
          <div className="grid gap-3">
            {state.promotions
              .filter((p) => p.kind === "promo" && p.status === "active")
              .sort((a, b) => a.sortOrder - b.sortOrder)
              .slice(0, 3)
              .map((p) => (
                <Link key={p.id} href={`/promotions/${p.id}`}>
                  <div
                    className="overflow-hidden rounded-[6px] border transition-shadow hover:shadow-md"
                    style={{ borderColor: BORDER, background: "transparent" }}
                  >
                    <div
                      className="flex h-16 items-center px-5"
                      style={{ background: "transparent" }}
                    >
                      <span
                        className="text-[10px] font-black tracking-[0.18em]"
                        style={{ color: PINK }}
                      >
                        PROMOTION
                      </span>
                    </div>
                    <div className="p-4">
                      <h3 className="text-[15px] font-black leading-tight">{p.title}</h3>
                      <p
                        className="mt-1 text-[12px] leading-5 line-clamp-2"
                        style={{ opacity: 0.6 }}
                      >
                        {p.summary ?? p.body}
                      </p>
                      <p
                        className="mt-3 text-[11px] font-black tracking-[0.1em] text-right"
                        style={{ color: PINK }}
                      >
                        READ MORE →
                      </p>
                    </div>
                  </div>
                </Link>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}
