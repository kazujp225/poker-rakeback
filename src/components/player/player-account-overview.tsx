"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PlayerActivePromotions } from "@/components/player/player-active-promotions";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toaster";
import { submitPlayerContact } from "@/lib/actions/contact";
import { getPlayerPointsSummary } from "@/lib/actions/points";
import { useI18n } from "@/lib/i18n";
import { useMockStore } from "@/lib/mock-store/provider";
import {
  formatJst,
  getActiveSessionOfPlayer,
  getApprovedRoomsForPlayer,
  getPendingPointsOfPlayer,
  getPlayerBalance,
  getRoomById,
} from "@/lib/mock-store/selectors";
import { BORDER, DARK, INK, PINK, SURFACE_MUTED, headingEn, inputCls } from "@/lib/theme";

export function PlayerAccountOverview() {
  const { state } = useMockStore();
  const { t, locale } = useI18n();
  const playerId = state.auth.role === "player" ? state.auth.playerId : "";
  const player = state.players.find((item) => item.id === playerId);
  const [dbSummary, setDbSummary] = useState<any>(null);
  const [contactOpen, setContactOpen] = useState(false);
  const [contactSubject, setContactSubject] = useState("");
  const [contactMessage, setContactMessage] = useState("");
  const [contactSubmitting, setContactSubmitting] = useState(false);

  useEffect(() => {
    if (!playerId) return;
    getPlayerPointsSummary(playerId)
      .then(setDbSummary)
      .catch((error) => {
        console.error("Failed to fetch points summary from DB:", error);
      });
  }, [playerId]);

  if (!playerId || !player) return null;

  const active = getActiveSessionOfPlayer(state, playerId);
  const approvedRooms = getApprovedRoomsForPlayer(state, playerId);
  const pendingApplication = state.promoApplications.find(
    (application) =>
      application.playerId === playerId && application.adminStatus === "pending",
  );
  const balance =
    dbSummary !== null ? dbSummary.currentBalance : getPlayerBalance(state, playerId);
  const pendingPoints =
    dbSummary !== null
      ? dbSummary.pendingPoints
      : getPendingPointsOfPlayer(state, playerId);

  let nextTitle = "";
  let nextBody = "";
  let nextCta: { href: string; label: string } | null = null;

  if (active) {
    const room = getRoomById(state, active.roomId);
    nextTitle =
      locale === "en"
        ? "Active Session"
        : locale === "zh"
          ? "进行中"
          : locale === "hk"
            ? "進行中"
            : locale === "ko"
              ? "진행 중"
              : "稼働中";
    nextBody = `${room?.name ?? "-"} / ${active.currentRateLabel ?? "-"}`;
    nextCta = {
      href: "/player/session/active",
      label:
        locale === "en"
          ? "View Session"
          : locale === "zh"
            ? "进入活跃画面"
            : locale === "hk"
              ? "進入活躍畫面"
              : locale === "ko"
                ? "세션 화면으로"
                : "稼働画面へ",
    };
  } else if (player.registrationStage === "tier1") {
    nextTitle =
      locale === "en"
        ? "Apply for Promo"
        : locale === "zh"
          ? "申请推广"
          : locale === "hk"
            ? "申請推廣"
            : locale === "ko"
              ? "프로모션을 신청하자"
              : "プロモを申し込もう";
    nextBody =
      locale === "en"
        ? "Choose a promotion and submit the required documents."
        : locale === "zh"
          ? "选择推广活动并提交所需文件。"
          : locale === "hk"
            ? "選擇推廣活動並提交所需文件。"
            : locale === "ko"
              ? "프로모션을 선택하고 필요한 서류를 제출하세요."
              : "プロモを選び、本名・パスポート・フライトチケットを提出します。";
    nextCta = {
      href: "/player/home",
      label:
        locale === "en"
          ? "View Promotions"
          : locale === "zh"
            ? "查看推广"
            : locale === "hk"
              ? "查看推廣"
              : locale === "ko"
                ? "프로모션 보기"
                : "プロモを見る",
    };
  } else if (pendingApplication) {
    nextTitle =
      locale === "en"
        ? "Admin Reviewing Documents"
        : locale === "zh"
          ? "管理员正在审核文件"
          : locale === "hk"
            ? "管理員正在審核文件"
            : locale === "ko"
              ? "관리자가 서류를 확인 중입니다"
              : "管理者が書類を確認中";
    nextBody =
      locale === "en"
        ? "Usually reviewed in 1-2 business days."
        : locale === "zh"
          ? "通常在1-2个工作日内完成审核。"
          : locale === "hk"
            ? "通常在1-2個工作日內完成審核。"
            : locale === "ko"
              ? "보통 영업일 기준 1~2일 내에 완료됩니다."
              : "通常1〜2営業日ほどで承認されます。";
  } else if (approvedRooms.length === 0) {
    nextTitle =
      locale === "en"
        ? "Waiting for Room Approval"
        : locale === "zh"
          ? "等待店铺验证"
          : locale === "hk"
            ? "等待店鋪驗證"
            : locale === "ko"
              ? "매장 승인 대기 중"
              : "対象ポーカールームの認証待ち";
    nextBody =
      locale === "en"
        ? "Once at least one room approves, you can start a session."
        : locale === "zh"
          ? "至少有一家店铺通过后即可开始活跃。"
          : locale === "hk"
            ? "至少有一家店鋪通過後即可開始活躍。"
            : locale === "ko"
              ? "1개 매장 이상 인증 시 세션을 시작할 수 있습니다."
              : "1ルーム以上承認されると稼働開始できます。";
  } else {
    nextTitle =
      locale === "en"
        ? "Ready to Start Session"
        : locale === "zh"
          ? "可以开始活跃了"
          : locale === "hk"
            ? "可以開始活躍了"
            : locale === "ko"
              ? "활성 시작이 가능합니다"
              : "稼働開始できます";
    nextBody =
      locale === "en"
        ? "Choose an approved room to start your session."
        : locale === "zh"
          ? "选择已通过验证的店铺开始活跃会话。"
          : locale === "hk"
            ? "選擇已通過驗證的店鋪開始活躍會話。"
            : locale === "ko"
              ? "인증된 매장을 선택하여 세션을 시작해 주세요."
              : "承認済みのポーカールームを選んでセッションを開始してください。";
    nextCta = { href: "/player/session/start", label: t("start_session") };
  }

  const greeting =
    locale === "en"
      ? `Welcome back, ${player.screenName}`
      : locale === "zh"
        ? `欢迎回来，${player.screenName}`
        : locale === "hk"
          ? `歡迎回來，${player.screenName}`
          : locale === "ko"
            ? `${player.screenName}님, 환영합니다`
            : `${player.screenName}さん、お帰りなさい`;
  async function handleContactSubmit() {
    if (!contactSubject.trim() || contactMessage.trim().length < 10) {
      toast("件名と10文字以上のお問い合わせ内容を入力してください", "warning");
      return;
    }
    setContactSubmitting(true);
    const result = await submitPlayerContact({
      subject: contactSubject.trim(),
      message: contactMessage.trim(),
    });
    setContactSubmitting(false);
    if (!result.success) {
      toast(result.error ?? "お問い合わせの送信に失敗しました", "danger");
      return;
    }
    setContactOpen(false);
    setContactSubject("");
    setContactMessage("");
    toast("管理者へお問い合わせを送信しました", "success");
  }

  return (
    <>
      <div className="mb-8">
        <span
          className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.16em]"
          style={{ background: PINK, color: "#FFF8F6" }}
        >
          MY PAGE
        </span>
        <h1
          className="mt-3"
          style={{ ...headingEn, color: INK, fontSize: "clamp(32px, 10vw, 48px)" }}
        >
          Hello,
        </h1>
        <p className="mt-2 text-[15px] font-bold" style={{ opacity: 0.72 }}>
          {greeting}
        </p>
        <button
          type="button"
          onClick={() => setContactOpen(true)}
          className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full border-2 px-6 text-[14px] font-black tracking-[0.04em] shadow-[0_10px_30px_rgba(232,25,44,0.28)] transition-all hover:-translate-y-0.5 hover:brightness-110 sm:w-auto"
          style={{ borderColor: PINK, background: PINK, color: "#FFF8F6" }}
        >
          <span aria-hidden="true" className="text-[17px]">✉</span>
          管理者へお問い合わせ
        </button>
      </div>

      <PlayerActivePromotions />

      <section
        className="mb-6 rounded-[6px] border p-5"
        style={{ borderColor: "rgba(255,255,255,0.1)", background: SURFACE_MUTED }}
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
            className="mt-4 inline-flex min-h-11 items-center justify-center rounded-full border px-6 text-[12px] font-black tracking-[0.08em] transition-colors"
            style={{ background: DARK, color: "#FFF8F6", borderColor: BORDER }}
          >
            {nextCta.label}
          </Link>
        )}
      </section>

      <section className="grid gap-3 md:grid-cols-3 mb-6" aria-label="アカウントサマリー">
        <div
          className="rounded-[6px] border p-5"
          style={{ borderColor: "rgba(255,255,255,0.1)", background: "transparent" }}
        >
          <div className="text-[10px] font-black tracking-[0.14em]" style={{ color: PINK }}>
            {t("balance").toUpperCase()}
          </div>
          <p className="mt-2 text-[28px] font-black tabular-nums">
            {balance.toLocaleString()}
            <span className="text-[13px] font-bold" style={{ opacity: 0.5 }}>pt</span>
          </p>
          {pendingPoints > 0 && (
            <p className="mt-1 text-[12px] font-bold" style={{ color: PINK }}>
              {locale === "en"
                ? `Pending +${pendingPoints.toLocaleString()}pt`
                : locale === "zh"
                  ? `待审核 +${pendingPoints.toLocaleString()}pt`
                  : locale === "hk"
                    ? `待審核 +${pendingPoints.toLocaleString()}pt`
                    : locale === "ko"
                      ? `대기 +${pendingPoints.toLocaleString()}pt`
                      : `承認待ち +${pendingPoints.toLocaleString()}pt`}
            </p>
          )}
        </div>

        <div
          className="rounded-[6px] border p-5"
          style={{ borderColor: "rgba(255,255,255,0.1)", background: "transparent" }}
        >
          <div className="text-[10px] font-black tracking-[0.14em]" style={{ color: PINK }}>
            {locale === "en"
              ? "ROOMS"
              : locale === "zh"
                ? "店铺"
                : locale === "hk"
                  ? "店鋪"
                  : locale === "ko"
                    ? "매장"
                    : "ポーカールーム"}
          </div>
          <p className="mt-2 text-[28px] font-black tabular-nums">
            {approvedRooms.length}
            <span className="text-[13px] font-bold" style={{ opacity: 0.5 }}>
              {locale === "en"
                ? "Rooms"
                : locale === "zh"
                  ? "家"
                  : locale === "hk"
                    ? "間"
                    : locale === "ko"
                      ? "개"
                      : "ルーム"}
            </span>
          </p>
        </div>

        <div
          className="rounded-[6px] border p-5"
          style={{ borderColor: "rgba(255,255,255,0.1)", background: "transparent" }}
        >
          <div className="text-[10px] font-black tracking-[0.14em]" style={{ color: PINK }}>
            {t("last_active").toUpperCase()}
          </div>
          <p className="mt-2 text-[18px] font-black">{formatJst(player.lastActiveAt)}</p>
        </div>
      </section>

      <Modal
        open={contactOpen}
        onClose={() => {
          if (!contactSubmitting) setContactOpen(false);
        }}
        title="管理者へお問い合わせ"
        footer={
          <>
            <button
              type="button"
              onClick={() => setContactOpen(false)}
              disabled={contactSubmitting}
              className="rounded-full border px-5 py-2 text-[13px] font-bold"
              style={{ borderColor: BORDER, background: "transparent", color: INK }}
            >
              キャンセル
            </button>
            <button
              type="button"
              onClick={handleContactSubmit}
              disabled={contactSubmitting || !contactSubject.trim() || contactMessage.trim().length < 10}
              className="rounded-full border px-5 py-2 text-[13px] font-bold disabled:opacity-50"
              style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
            >
              {contactSubmitting ? "送信中..." : "送信する"}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-[12px] leading-5 opacity-60">
            アカウント、稼働、ポイント、プロモーションなどについて管理者へ連絡できます。
          </p>
          <div>
            <label className="mb-2 block text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
              件名
            </label>
            <input
              value={contactSubject}
              onChange={(event) => setContactSubject(event.target.value)}
              maxLength={120}
              placeholder="例：ポイントについて確認したい"
              className={inputCls}
              style={{ borderColor: BORDER, background: "transparent", color: INK }}
            />
          </div>
          <div>
            <label className="mb-2 block text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
              お問い合わせ内容
            </label>
            <textarea
              value={contactMessage}
              onChange={(event) => setContactMessage(event.target.value)}
              minLength={10}
              maxLength={2000}
              rows={6}
              placeholder="状況や確認したい内容を入力してください（10文字以上）"
              className={inputCls}
              style={{ borderColor: BORDER, background: "transparent", color: INK }}
            />
            <p className="mt-1 text-right text-[10px] opacity-40">{contactMessage.length}/2000</p>
          </div>
        </div>
      </Modal>

      <Link
        href="/player/session"
        className="mb-6 flex min-h-[64px] items-center justify-between rounded-[6px] border px-5 py-3 text-[13px] font-bold transition-colors hover:bg-[#22262E]"
        style={{ borderColor: "rgba(255,255,255,0.1)", color: INK }}
      >
        <span>
          <span className="block text-[9px] font-black tracking-[0.16em] mb-1" style={{ color: PINK }}>
            QUICK LINK
          </span>
          {locale === "en"
            ? "Session History"
            : locale === "zh"
              ? "活跃记录"
              : locale === "hk"
                ? "活躍記錄"
                : locale === "ko"
                  ? "활성 이력"
                  : "稼働履歴"}
        </span>
        <span className="text-[17px]" style={{ color: PINK }} aria-hidden="true">&rarr;</span>
      </Link>
    </>
  );
}
