"use client";

import Link from "next/link";
import { useMockStore } from "@/lib/mock-store/provider";
import { DARK, INK, PINK, SURFACE_MUTED, headingEn, BORDER, SURFACE_DARK } from "@/lib/theme";
import {
  formatJst,
  getActiveSessionOfPlayer,
  getApprovedRoomsForPlayer,
  getPendingPointsOfPlayer,
  getPlayerBalance,
  getRoomById,
  isPlayerOnMission,
  getActiveMissionsForPlayer,
} from "@/lib/mock-store/selectors";

function daysUntil(dateStr: string): number {
  const target = new Date(dateStr + "T00:00:00");
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - now.getTime()) / (24 * 3600 * 1000));
}

function getEndDateWarning(endDate: string): { level: "danger" | "warning" | null; message: string } {
  const days = daysUntil(endDate);
  if (days < -7) return { level: "danger", message: `終了日から${Math.abs(days)}日経過 — プロモ終了済み` };
  if (days < 0) return { level: "warning", message: `終了日から${Math.abs(days)}日経過（猶予あと${7 + days}日）` };
  if (days <= 7) return { level: "warning", message: `終了日まであと${days}日` };
  return { level: null, message: "" };
}

export default function PlayerHomePage() {
  const { state } = useMockStore();
  const { auth } = state;

  if (auth.role !== "player") {
    return (
      <div className="min-h-screen" style={{ background: SURFACE_DARK, color: INK }}>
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

  // 稼働予定の警告を取得
  const userAvailabilities = (state.availabilities ?? []).filter(
    (av) => av && av.playerId === playerId
  );
  const uniqueAvailabilities = Array.from(
    new Map(
      userAvailabilities.map((av) => {
        const id = av?.id || "";
        const originalId = id.includes("-") ? id.split("-")[0] : id;
        return [originalId, av];
      })
    ).values()
  );

  const activeCountryId = active
    ? state.rooms.find((r) => r.id === active.roomId)?.countryId
    : null;

  const warnings = uniqueAvailabilities
    .map((av) => {
      if (!av || !av.endDate) return null;

      // 現在その国でアクティブなセッションがある時のみ警告バナーを出す
      const isCurrentlyPlayingInCountry = activeCountryId === av.countryId;
      if (!isCurrentlyPlayingInCountry) return null;

      const warn = getEndDateWarning(av.endDate);
      if (!warn || !warn.level) return null;
      const country = (state.countries ?? []).find((c) => c && c.id === av.countryId);
      return {
        level: warn.level,
        message: `${country?.name ?? "登録国"}: ${warn.message}`,
      };
    })
    .filter((w): w is { level: "danger" | "warning"; message: string } => w !== null);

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
    <div className="min-h-screen" style={{ background: SURFACE_DARK, color: INK }}>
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

        {/* 終了日警告バナー（大きく出す） */}
        {warnings.map((warn, i) => (
          <div
            key={i}
            className="mb-6 rounded-[8px] border-l-[6px] p-5 flex items-start gap-3.5"
            style={{
              borderColor: warn.level === "danger" ? "#E8192C" : "#EAB308",
              background: warn.level === "danger" ? "rgba(232, 25, 44, 0.12)" : "rgba(234, 179, 8, 0.12)",
              color: INK,
            }}
          >
            <span className="text-[20px] shrink-0 leading-none mt-0.5">
              {warn.level === "danger" ? "⚠️" : "💡"}
            </span>
            <div className="flex-1">
              <h3
                className="text-[14px] font-black tracking-wide"
                style={{ color: warn.level === "danger" ? "#FF808B" : "#FDE047" }}
              >
                {warn.level === "danger" ? "稼働予定終了（プロモ終了）" : "稼働予定の終了が近づいています"}
              </h3>
              <p className="mt-1 text-[13px] font-bold opacity-90 leading-relaxed">
                {warn.message}
              </p>
              <div className="mt-3">
                <Link
                  href="/player/availability"
                  className="inline-flex h-8 items-center justify-center rounded-full px-4 text-[11px] font-black tracking-wider transition-opacity hover:opacity-80"
                  style={{
                    background: warn.level === "danger" ? "#E8192C" : "#EAB308",
                    color: warn.level === "danger" ? "#FFF8F6" : "#0B0E11",
                  }}
                >
                  予定を変更する
                </Link>
              </div>
            </div>
          </div>
        ))}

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

        {/* 未承認ポイント（ミッション）進行中表示 */}
        {isPlayerOnMission(state, playerId) && (() => {
          const activeMissions = getActiveMissionsForPlayer(state, playerId);
          const mission = activeMissions[0]; // 最初のミッション
          if (!mission) return null;
          return (
            <div
              className="mb-6 rounded-[6px] border p-5"
              style={{ borderColor: "#dc1e3230", background: "rgba(220, 30, 50, 0.05)" }}
            >
              <div className="text-[10px] font-black tracking-[0.18em] mb-2" style={{ color: "#E8192C" }}>
                ACTIVE PROMO MISSION
              </div>
              <h2 className="text-[18px] font-black text-white">{mission.promotionId}</h2>
              <p className="mt-1 text-[13px] opacity-70">
                本プロモーションの条件達成まで、通常のプレイポイントは一時的にお休みとなります。
              </p>
              
              <div className="mt-4 grid grid-cols-2 gap-4">
                <div>
                  <p className="text-[10px] font-black tracking-[0.1em] opacity-50 mb-0.5">ミッション残高</p>
                  <p className="text-[20px] font-black tabular-nums">{mission.remainingPoints.toLocaleString()} / {mission.totalPoints.toLocaleString()} pt</p>
                </div>
                <div>
                  <p className="text-[10px] font-black tracking-[0.1em] opacity-50 mb-0.5">消化時間</p>
                  <p className="text-[20px] font-black tabular-nums">{mission.completedHours} / {mission.requiredHours} 時間</p>
                </div>
              </div>

              {/* プログレスバー */}
              <div className="mt-4 w-full bg-[#22262E] rounded-full h-2.5 overflow-hidden border border-[#374151]">
                <div
                  className="bg-[#E8192C] h-2.5 rounded-full"
                  style={{ width: `${Math.min(100, (mission.completedHours / mission.requiredHours) * 100)}%` }}
                />
              </div>
              <p className="text-right text-[11px] opacity-40 mt-1.5 font-mono">
                {Math.round((mission.completedHours / mission.requiredHours) * 100)}% 達成
              </p>
            </div>
          );
        })()}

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
