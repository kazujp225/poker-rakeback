"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useMockStore } from "@/lib/mock-store/provider";
import { INK, PINK, BORDER, DARK } from "@/lib/theme";
import { useI18n } from "@/lib/i18n";
import { PlayerHomePromotions } from "@/components/player/player-home-promotions";
import { LineContactCta } from "@/components/line-contact-cta";
import {
  getActiveSessionOfPlayer,
  isPlayerOnMission,
  getActiveMissionsForPlayer,
} from "@/lib/mock-store/selectors";

function daysUntil(dateStr: string): number {
  const target = new Date(dateStr + "T00:00:00");
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - now.getTime()) / (24 * 3600 * 1000));
}

function getEndDateWarning(endDate: string, locale: string): { level: "danger" | "warning" | null; message: string } {
  const days = daysUntil(endDate);
  if (days < -7) {
    let msg = `終了日から${Math.abs(days)}日経過 — 特典終了済み`;
    if (locale === "en") msg = `Ended ${Math.abs(days)} days ago — Member Benefit Finished`;
    else if (locale === "zh") msg = `已过期 ${Math.abs(days)} 天 — 推广活动已结束`;
    else if (locale === "hk") msg = `已過期 ${Math.abs(days)} 天 — 推廣活動已結束`;
    else if (locale === "ko") msg = `종료일로부터 ${Math.abs(days)}일 경과 — 프로모션 종료됨`;
    return { level: "danger", message: msg };
  }
  if (days < 0) {
    let msg = `終了日から${Math.abs(days)}日経過（猶予あと${7 + days}日）`;
    if (locale === "en") msg = `Ended ${Math.abs(days)} days ago (Grace period: ${7 + days} days left)`;
    else if (locale === "zh") msg = `已过期 ${Math.abs(days)} 天（宽限期还剩 ${7 + days} 天）`;
    else if (locale === "hk") msg = `已過期 ${Math.abs(days)} 天（寬限期還剩 ${7 + days} 天）`;
    else if (locale === "ko") msg = `종료일로부터 ${Math.abs(days)}일 경과 (유예 기간 ${7 + days}일 남음)`;
    return { level: "warning", message: msg };
  }
  if (days <= 7) {
    let msg = `終了日まであと${days}日`;
    if (locale === "en") msg = `${days} days left until end`;
    else if (locale === "zh") msg = `距离结束还有 ${days} 天`;
    else if (locale === "hk") msg = `距離結束還有 ${days} 天`;
    else if (locale === "ko") msg = `종료일까지 앞으로 ${days}일`;
    return { level: "warning", message: msg };
  }
  return { level: null, message: "" };
}

export default function PlayerHomePage() {
  const { state } = useMockStore();
  const { t, locale } = useI18n();
  const { auth } = state;
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: "var(--canvas)", color: INK }}>
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-yellow-400/20 border-t-yellow-400" />
      </div>
    );
  }

  const playerId = auth.role === "player" ? auth.playerId : (state.players[0]?.id ?? "p-1");
  const player = state.players.find((p) => p.id === playerId) ?? state.players[0];

  const active = getActiveSessionOfPlayer(state, playerId);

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

      const isCurrentlyPlayingInCountry = activeCountryId === av.countryId;
      if (!isCurrentlyPlayingInCountry) return null;

      const warn = getEndDateWarning(av.endDate, locale);
      if (!warn || !warn.level) return null;
      const country = (state.countries ?? []).find((c) => c && c.id === av.countryId);
      return {
        level: warn.level,
        message: `${country?.name ?? (locale === "en" ? "Country" : "登録国")}: ${warn.message}`,
      };
    })
    .filter((w): w is { level: "danger" | "warning"; message: string } => w !== null);

  const getWarningTitle = (level: string) => {
    if (level === "danger") {
      if (locale === "en") return "Schedule Ended (Promo Finished)";
      if (locale === "zh") return "活跃日程已结束（推广活动已结束）";
      if (locale === "hk") return "活躍日程已結束（推廣活動已結束）";
      if (locale === "ko") return "활성 일정 종료 (프로모션 종료)";
      return "稼働予定終了（特典終了）";
    } else {
      if (locale === "en") return "Schedule End Approaching";
      if (locale === "zh") return "活跃日程即将结束";
      if (locale === "hk") return "活躍日程即將結束";
      if (locale === "ko") return "활성 일정 종료 임박";
      return "稼働予定の終了が近づいています";
    }
  };

  return (
    <div className="min-h-screen" style={{ background: "var(--canvas)", color: INK }}>
      <div className="mx-auto w-full min-w-0 max-w-[640px] px-4 pt-8 pb-16 lg:max-w-none lg:px-6 lg:pt-10">
        {/* 終了日警告バナー */}
        {warnings.map((warn, i) => (
          <div
            key={i}
            className="mb-6 rounded-[8px] border-l-[6px] p-5 flex items-start gap-3.5"
            style={{
              borderColor: "var(--accent)",
              background: "rgba(250, 204, 21, 0.12)",
              color: INK,
            }}
          >
            <span className="text-[20px] shrink-0 leading-none mt-0.5">
              ⚠️
            </span>
            <div className="flex-1">
              <h3
                className="text-[14px] font-black tracking-wide"
                style={{ color: "var(--tone-warning-ink)" }}
              >
                {getWarningTitle(warn.level)}
              </h3>
              <p className="mt-1 text-[13px] font-bold opacity-90 leading-relaxed">
                {warn.message}
              </p>
              <div className="mt-3">
                <Link
                  href="/player/availability"
                  className="inline-flex h-8 items-center justify-center rounded-full px-4 text-[11px] font-black tracking-wider transition-opacity hover:opacity-80"
                  style={{
                    background: "var(--accent)",
                    color: DARK,
                  }}
                >
                  {locale === "en" ? "Modify Schedule"
                   : locale === "zh" ? "修改活跃日程"
                   : locale === "hk" ? "修改活躍日程"
                   : locale === "ko" ? "일정 변경하기"
                   : "予定を変更する"}
                </Link>
              </div>
            </div>
          </div>
        ))}

        <PlayerHomePromotions />

        {/* 未承認ポイント（ミッション）進行中表示 */}
        {isPlayerOnMission(state, playerId) && (() => {
          const activeMissions = getActiveMissionsForPlayer(state, playerId);
          const mission = activeMissions[0];
          if (!mission) return null;

          // 特典申込の訪問終了日が過ぎていたら非表示
          const promoApp = state.promoApplications.find(
            (a) => a.playerId === playerId && (a.adminStatus === "approved" || a.adminStatus === "pending")
          );
          if (promoApp?.visitEndDate) {
            const today = new Date().toISOString().slice(0, 10);
            if (promoApp.visitEndDate < today) return null;
          }

          return (
            <div
              className="mb-6 rounded-[6px] border p-5"
              style={{ borderColor: "#dc1e3230", background: "rgba(220, 30, 50, 0.05)" }}
            >
              <div className="text-[10px] font-black tracking-[0.18em] mb-2" style={{ color: "#E8192C" }}>
                ACTIVE BENEFIT MISSION
              </div>
              <h2 className="text-[18px] font-black text-[color:var(--ink)]">{mission.promotionId}</h2>
              <p className="mt-1 text-[13px] opacity-70">
                {locale === "en" ? "Standard play point generation is paused until this promotional mission is completed."
                 : locale === "zh" ? "在完成此推广任务之前，常规积分累积将暂停。"
                 : locale === "hk" ? "在完成此推廣任務之前，常規積分累積將暫停。"
                 : locale === "ko" ? "본 프로모션 조건 달성 전까지 일반 포인트 적립은 일시 중단됩니다."
                 : "本会員限定特典の条件達成まで、通常のプレイポイントは一時的にお休みとなります。"}
              </p>
              
              <div className="mt-4 grid grid-cols-2 gap-4">
                <div>
                  <p className="text-[10px] font-black tracking-[0.1em] opacity-50 mb-0.5">
                    {locale === "en" ? "Mission Balance"
                     : locale === "zh" ? "任务积分余额"
                     : locale === "hk" ? "任務積分餘額"
                     : locale === "ko" ? "미션 잔액"
                     : "ミッション残高"}
                  </p>
                  <p className="text-[20px] font-black tabular-nums">{mission.remainingPoints.toLocaleString()} / {mission.totalPoints.toLocaleString()} pt</p>
                </div>
                <div>
                  <p className="text-[10px] font-black tracking-[0.1em] opacity-50 mb-0.5">
                    {locale === "en" ? "Hours Completed"
                     : locale === "zh" ? "已消化时长"
                     : locale === "hk" ? "已消化時長"
                     : locale === "ko" ? "완료 시간"
                     : "消化時間"}
                  </p>
                  <p className="text-[20px] font-black tabular-nums">{mission.completedHours} / {mission.requiredHours} {locale === "en" ? "Hrs" : locale === "ko" ? "시간" : "時間"}</p>
                </div>
              </div>

              {/* プログレスバー */}
              <div className="mt-4 w-full bg-[color:var(--surface-4)] rounded-full h-2.5 overflow-hidden border border-[color:var(--surface-5)]">
                <div
                  className="bg-[#E8192C] h-2.5 rounded-full"
                  style={{ width: `${Math.min(100, (mission.completedHours / mission.requiredHours) * 100)}%` }}
                />
              </div>
              <p className="text-right text-[11px] opacity-40 mt-1.5 font-mono">
                {Math.round((mission.completedHours / mission.requiredHours) * 100)}% {locale === "en" ? "Completed" : locale === "zh" ? "已完成" : locale === "hk" ? "已完成" : locale === "ko" ? "달성" : "達成"}
              </p>
            </div>
          );
        })()}

        {/* LINE お問い合わせ */}
        <div className="mt-6">
          <LineContactCta />
        </div>

      </div>
    </div>
  );
}
