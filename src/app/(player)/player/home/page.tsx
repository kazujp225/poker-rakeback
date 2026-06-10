"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMockStore } from "@/lib/mock-store/provider";
import { DARK, INK, PINK, SURFACE_MUTED, headingEn, BORDER } from "@/lib/theme";
import { useI18n } from "@/lib/i18n";
import { getPlayerPointsSummary } from "@/lib/actions/points";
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

function getEndDateWarning(endDate: string, locale: string): { level: "danger" | "warning" | null; message: string } {
  const days = daysUntil(endDate);
  if (days < -7) {
    let msg = `終了日から${Math.abs(days)}日経過 — プロモ終了済み`;
    if (locale === "en") msg = `Ended ${Math.abs(days)} days ago — Promotion Finished`;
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

  if (auth.role !== "player") {
    return (
      <div className="min-h-screen" style={{ background: "#0B0E11", color: INK }}>
        <div className="mx-auto max-w-[640px] px-4 pt-16 text-center">
          <div
            className="rounded-[6px] border p-8"
            style={{ borderColor: BORDER, background: "transparent" }}
          >
            <p className="text-[14px] font-bold mb-4">{t("login_required")}</p>
            <Link
              href="/login"
              className="inline-flex h-11 items-center justify-center rounded-full border px-6 text-[12px] font-black tracking-[0.1em]"
              style={{ background: PINK, color: "#FFF8F6", borderColor: BORDER }}
            >
              {t("login").toUpperCase()}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const playerId = auth.playerId;
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return null;

  const [dbSummary, setDbSummary] = useState<any>(null);

  useEffect(() => {
    if (playerId) {
      getPlayerPointsSummary(playerId)
        .then((s) => {
          setDbSummary(s);
        })
        .catch((err) => {
          console.error("Failed to fetch points summary from DB:", err);
        });
    }
  }, [playerId]);

  const active = getActiveSessionOfPlayer(state, playerId);
  const approvedRooms = getApprovedRoomsForPlayer(state, playerId);
  const pending = state.promoApplications.find(
    (a) => a.playerId === playerId && a.adminStatus === "pending"
  );
  const anyApproved = approvedRooms.length > 0;
  const balance = dbSummary !== null ? dbSummary.currentBalance : getPlayerBalance(state, playerId);
  const pendingPts = dbSummary !== null ? dbSummary.pendingPoints : getPendingPointsOfPlayer(state, playerId);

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

  // 次の行動カード
  let nextTitle = "";
  let nextBody = "";
  let nextCta: { href: string; label: string } | null = null;
  if (active) {
    const room = getRoomById(state, active.roomId);
    nextTitle = locale === "en" ? "Active Session"
              : locale === "zh" ? "进行中"
              : locale === "hk" ? "進行中"
              : locale === "ko" ? "진행 중"
              : "稼働中";
    nextBody = `${room?.name ?? "-"} / ${active.currentRateLabel ?? "-"}`;
    nextCta = {
      href: "/player/session/active",
      label: locale === "en" ? "View Session"
           : locale === "zh" ? "进入活跃画面"
           : locale === "hk" ? "進入活躍畫面"
           : locale === "ko" ? "세션 화면으로"
           : "稼働画面へ"
    };
  } else if (player.registrationStage === "tier1") {
    nextTitle = locale === "en" ? "Verify KYC & Apply for Promo"
              : locale === "zh" ? "验证KYC并申请推广"
              : locale === "hk" ? "驗證KYC並申請推廣"
              : locale === "ko" ? "KYC 인증을 하고 프로모션을 신청하자"
              : "KYC認証をしてプロモを申し込もう";
    nextBody = locale === "en" ? "Upload your passport and flight tickets to get room verification."
             : locale === "zh" ? "上传护照和机票照片以获得店铺验证。"
             : locale === "hk" ? "上傳護照和機票照片以獲得店鋪驗證。"
             : locale === "ko" ? "여권 및 항공권 사진을 등록하여 매장 인증을 받으세요."
             : "パスポート・フライトチケットを登録して対象店舗の認証を受けます。";
    nextCta = {
      href: "/player/profile",
      label: locale === "en" ? "Apply for Promotion"
           : locale === "zh" ? "申请推广"
           : locale === "hk" ? "申請推廣"
           : locale === "ko" ? "프로모션 신청"
           : "プロモを申し込む"
    };
  } else if (pending) {
    nextTitle = locale === "en" ? "Admin Reviewing Documents"
              : locale === "zh" ? "管理员正在审核文件"
              : locale === "hk" ? "管理員正在審核文件"
              : locale === "ko" ? "관리자가 서류를 확인 중입니다"
              : "管理者が書類を確認中";
    nextBody = locale === "en" ? "Usually reviewed in 1-2 business days."
             : locale === "zh" ? "通常在1-2个工作日内完成审核。"
             : locale === "hk" ? "通常在1-2個工作日內完成審核。"
             : locale === "ko" ? "보통 영업일 기준 1~2일 내에 완료됩니다."
             : "通常1〜2営業日ほどで承認されます。";
  } else if (!anyApproved) {
    nextTitle = locale === "en" ? "Waiting for Room Approval"
              : locale === "zh" ? "等待店铺验证"
              : locale === "hk" ? "等待店鋪驗證"
              : locale === "ko" ? "매장 승인 대기 중"
              : "対象店舗の認証待ち";
    nextBody = locale === "en" ? "Waiting for rooms to approve. Once approved, you can register player card."
             : locale === "zh" ? "正在等待该地区店铺验证。至少有一家店铺通过后即可登记会员卡。"
             : locale === "hk" ? "正在等待該地區店鋪驗證。至少有一家店鋪通過後即可登記會員卡。"
             : locale === "ko" ? "해당 지역 매장의 인증을 대기 중입니다. 1개 매장 이상 인증 시 카드 등록이 가능해집니다."
             : "地域内の各店舗の認証を待っています。1店舗以上承認されるとプレイヤーズカード登録が可能になります。";
    nextCta = {
      href: "/player/profile",
      label: locale === "en" ? "View Status"
           : locale === "zh" ? "查看验证进度"
           : locale === "hk" ? "查看驗證進度"
           : locale === "ko" ? "인증 현황 보기"
           : "認証状況を見る"
    };
  } else if (player.registrationStage !== "tier3") {
    nextTitle = locale === "en" ? "Register Your Player Card at Room"
              : locale === "zh" ? "在店铺登记您的会员卡号"
              : locale === "hk" ? "在店鋪登記您的會員卡號"
              : locale === "ko" ? "매장에서 플레이어 카드 번호를 등록해 주세요"
              : "現地でプレイヤーズカード番号を登録しよう";
    nextBody = locale === "en" ? "You can register your card number for each approved room."
             : locale === "zh" ? "您可以为每家已通过验证的店铺登记卡号。"
             : locale === "hk" ? "您可以為每間已通過驗證的店鋪登記卡號。"
             : locale === "ko" ? "인증 완료된 매장별로 카드 번호를 등록할 수 있습니다."
             : "承認された店舗ごとにカード番号を登録できます。";
    nextCta = {
      href: "/player/profile",
      label: locale === "en" ? "Register Card"
           : locale === "zh" ? "登记卡号"
           : locale === "hk" ? "登記卡號"
           : locale === "ko" ? "카드 번호 등록"
           : "カード番号を登録"
    };
  } else {
    nextTitle = locale === "en" ? "Ready to Start Session"
              : locale === "zh" ? "可以开始活跃了"
              : locale === "hk" ? "可以開始活躍了"
              : locale === "ko" ? "활성 시작이 가능합니다"
              : "稼働開始できます";
    nextBody = locale === "en" ? "Choose an approved room to start your session."
             : locale === "zh" ? "选择已通过验证的店铺开始活跃会话。"
             : locale === "hk" ? "選擇已通過驗證的店鋪開始活躍會話。"
             : locale === "ko" ? "인증된 매장을 선택하여 세션을 시작해 주세요."
             : "承認済みの店舗を選んでセッションを開始してください。";
    nextCta = { href: "/player/session/start", label: t("start_session") };
  }

  const getGreetingMessage = () => {
    if (locale === "en") return `Welcome back, ${player.screenName}`;
    if (locale === "zh") return `欢迎回来，${player.screenName}`;
    if (locale === "hk") return `歡迎回來，${player.screenName}`;
    if (locale === "ko") return `${player.screenName}님, 환영합니다`;
    return `${player.screenName}さん、お帰りなさい`;
  };

  const getWarningTitle = (level: string) => {
    if (level === "danger") {
      if (locale === "en") return "Schedule Ended (Promo Finished)";
      if (locale === "zh") return "活跃日程已结束（推广活动已结束）";
      if (locale === "hk") return "活躍日程已結束（推廣活動已結束）";
      if (locale === "ko") return "활성 일정 종료 (프로모션 종료)";
      return "稼働予定終了（プロモ終了）";
    } else {
      if (locale === "en") return "Schedule End Approaching";
      if (locale === "zh") return "活跃日程即将结束";
      if (locale === "hk") return "活躍日程即將結束";
      if (locale === "ko") return "활성 일정 종료 임박";
      return "稼働予定の終了が近づいています";
    }
  };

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
            {getGreetingMessage()}
          </p>
        </div>

        {/* 終了日警告バナー */}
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
                    background: warn.level === "danger" ? "#E8192C" : "#EAB308",
                    color: warn.level === "danger" ? "#FFF8F6" : "#0B0E11",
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
          const mission = activeMissions[0];
          if (!mission) return null;

          // プロモ申込の訪問終了日が過ぎていたら非表示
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
                ACTIVE PROMO MISSION
              </div>
              <h2 className="text-[18px] font-black text-white">{mission.promotionId}</h2>
              <p className="mt-1 text-[13px] opacity-70">
                {locale === "en" ? "Standard play point generation is paused until this promotional mission is completed."
                 : locale === "zh" ? "在完成此推广任务之前，常规积分累积将暂停。"
                 : locale === "hk" ? "在完成此推廣任務之前，常規積分累積將暫停。"
                 : locale === "ko" ? "본 프로모션 조건 달성 전까지 일반 포인트 적립은 일시 중단됩니다."
                 : "本プロモーションの条件達成まで、通常のプレイポイントは一時的にお休みとなります。"}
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
              <div className="mt-4 w-full bg-[#22262E] rounded-full h-2.5 overflow-hidden border border-[#374151]">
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

        {/* Stats Grid */}
        <div className="grid gap-3 md:grid-cols-3 mb-6">
          <div
            className="rounded-[6px] border p-5"
            style={{ borderColor: BORDER, background: "transparent" }}
          >
            <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
              {t("balance").toUpperCase()}
            </div>
            <p className="mt-2 text-[28px] font-black tabular-nums">
              {balance.toLocaleString()}
              <span className="text-[13px] font-bold" style={{ opacity: 0.5 }}>pt</span>
            </p>
            {pendingPts > 0 && (
              <p className="mt-1 text-[12px] font-bold" style={{ color: PINK }}>
                {locale === "en" ? `Pending +${pendingPts.toLocaleString()}pt`
                 : locale === "zh" ? `待审核 +${pendingPts.toLocaleString()}pt`
                 : locale === "hk" ? `待審核 +${pendingPts.toLocaleString()}pt`
                 : locale === "ko" ? `대기 +${pendingPts.toLocaleString()}pt`
                 : `承認待ち +${pendingPts.toLocaleString()}pt`}
              </p>
            )}
          </div>
          <div
            className="rounded-[6px] border p-5"
            style={{ borderColor: BORDER, background: "transparent" }}
          >
            <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
              {locale === "en" ? "ROOMS" : locale === "zh" ? "店铺" : locale === "hk" ? "店鋪" : locale === "ko" ? "매장" : "店舗"}
            </div>
            <p className="mt-2 text-[28px] font-black tabular-nums">
              {approvedRooms.length}
              <span className="text-[13px] font-bold" style={{ opacity: 0.5 }}>
                {locale === "en" ? "Rooms" : locale === "zh" ? "家" : locale === "hk" ? "間" : locale === "ko" ? "개" : "店舗"}
              </span>
            </p>
          </div>
          <div
            className="rounded-[6px] border p-5"
            style={{ borderColor: BORDER, background: "transparent" }}
          >
            <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
              {t("last_active").toUpperCase()}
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
              <span>
                {locale === "en" ? "Session History"
                 : locale === "zh" ? "活跃记录"
                 : locale === "hk" ? "活躍記錄"
                 : locale === "ko" ? "활성 이력"
                 : "稼働履歴"}
              </span>
              <span style={{ color: PINK }}>→</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
