"use client";

import Link from "next/link";
import { MockResetButton } from "@/components/mock-reset-button";
import { PlayerAccountOverview } from "@/components/player/player-account-overview";
import { useI18n } from "@/lib/i18n";
import { useMockStore } from "@/lib/mock-store/provider";
import { BORDER, INK, PINK } from "@/lib/theme";
import { PlayerPlayTimeSummary } from "@/components/player/player-play-time-summary";
import { PlayerFavoritePromotions } from "@/components/player/player-favorite-promotions";

export default function ProfilePage() {
  const { state } = useMockStore();
  const { t, locale } = useI18n();

  if (state.auth.role !== "player") {
    return (
      <div className="min-h-screen px-4 py-10" style={{ background: "var(--canvas)", color: INK }}>
        <div className="rounded-[6px] border px-6 py-8" style={{ borderColor: BORDER, background: "transparent" }}>
          <p>{t("login_required")}</p>
        </div>
      </div>
    );
  }

  const registrationDescription =
    locale === "en"
      ? "Basic information, password, and player card numbers"
      : locale === "zh"
        ? "基本信息、密码和玩家卡号"
        : locale === "hk"
          ? "基本信息、密碼和玩家卡號"
          : locale === "ko"
            ? "기본 정보, 비밀번호 및 플레이어 카드 번호"
            : "仮登録情報・パスワード・プレイヤーズカード番号";

  return (
    <div
      className="min-h-screen w-full min-w-0 px-4 py-10 max-w-3xl mx-auto lg:max-w-none lg:px-6"
      style={{ background: "var(--canvas)", color: INK }}
    >
      <PlayerAccountOverview />

      <PlayerPlayTimeSummary playerId={state.auth.playerId} className="mb-6" />

      <PlayerFavoritePromotions />

      {/* lg以上では設定カードを横並びにして、縦に伸びすぎないようにする */}
      <div className="lg:grid lg:grid-cols-[repeat(auto-fit,minmax(280px,1fr))] lg:items-stretch lg:gap-6">
      <Link
        href="/player/profile/registration"
        className="mb-6 flex min-h-[84px] w-full items-center justify-between gap-4 rounded-[6px] border px-5 py-4 transition-colors hover:bg-[color:var(--surface-4)] lg:mb-0"
        style={{ borderColor: "rgba(var(--overlay-rgb),0.1)", background: "transparent", color: INK }}
      >
        <div className="min-w-0">
          <p className="text-[10px] font-black tracking-[0.16em] mb-1" style={{ color: PINK }}>
            REGISTRATION INFO
          </p>
          <h2 className="text-[17px] font-bold">
            {locale === "en"
              ? "View Registration Information"
              : locale === "zh"
                ? "查看注册信息"
                : locale === "hk"
                  ? "查看註冊信息"
                  : locale === "ko"
                    ? "가입 정보 보기"
                    : "登録情報を見る"}
          </h2>
          <p className="mt-1 text-[12px] leading-5 opacity-50">{registrationDescription}</p>
        </div>
        <span
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full border text-[16px]"
          style={{ borderColor: "rgba(var(--overlay-rgb),0.14)", color: PINK }}
          aria-hidden="true"
        >
          &rarr;
        </span>
      </Link>

      {/* パスワード変更（メール認証）カード */}
      <Link
        href="/player/profile/change-password"
        className="mb-6 flex min-h-[84px] w-full items-center justify-between gap-4 rounded-[6px] border px-5 py-4 transition-colors hover:bg-[color:var(--surface-4)] lg:mb-0"
        style={{ borderColor: "rgba(var(--overlay-rgb),0.1)", background: "transparent", color: INK }}
      >
        <div className="min-w-0">
          <p className="text-[10px] font-black tracking-[0.16em] mb-1" style={{ color: PINK }}>
            PASSWORD SECURITY
          </p>
          <h2 className="text-[17px] font-bold">
            パスワードの変更 (メール認証)
          </h2>
          <p className="text-[12px] opacity-50 truncate mt-0.5">
            ご登録メールアドレスへの認証メール送信で安全に変更
          </p>
        </div>
        <span
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full border text-[16px]"
          style={{ borderColor: "rgba(var(--overlay-rgb),0.14)", color: PINK }}
          aria-hidden="true"
        >
          &rarr;
        </span>
      </Link>

      <div
        className="rounded-[6px] border px-6 py-6 mb-6 lg:mb-0"
        style={{ borderColor: "rgba(var(--overlay-rgb),0.1)", background: "transparent" }}
      >
        <p className="text-[10px] font-black tracking-[0.18em] mb-1" style={{ color: PINK }}>
          AVAILABILITY
        </p>
        <h2 className="text-[18px] font-bold mb-1">{t("availability")}</h2>
        <p className="text-[13px] opacity-50 mb-4">
          {locale === "en"
            ? "Register your play schedule dates and time slots"
            : locale === "zh"
              ? "登记您的活跃期间与时间段"
              : locale === "hk"
                ? "登記您的活躍期間與時間段"
                : locale === "ko"
                  ? "플레이 예정 기간 및 시간대 등록"
                  : "プレイ予定の期間と時間帯を登録"}
        </p>
        <Link
          href="/player/availability"
          className="inline-flex min-h-11 items-center rounded-full border-2 px-6 py-3 text-[14px] font-bold transition-opacity hover:opacity-80"
          style={{ borderColor: BORDER, background: "transparent", color: INK }}
        >
          {locale === "en"
            ? "Manage Availability"
            : locale === "zh"
              ? "管理活跃日程"
              : locale === "hk"
                ? "管理活躍日程"
                : locale === "ko"
                  ? "일정 관리하기"
                  : "稼働可能日を管理する"}
        </Link>
      </div>

      </div>

      <div className="mt-8">
        <MockResetButton />
      </div>
    </div>
  );
}
