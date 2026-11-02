"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { PlayerActivePromotions } from "@/components/player/player-active-promotions";
import { getPlayerPointsSummary } from "@/lib/actions/points";
import { getApprovedRoomsForPlayer } from "@/lib/actions/sessions";
import { useI18n } from "@/lib/i18n";
import { OFFICIAL_LINE_URL } from "@/lib/line";
import { useMockStore } from "@/lib/mock-store/provider";
import { getActiveSessionOfPlayer, getRoomById } from "@/lib/mock-store/selectors";
import { formatJst , withJstLabel } from "@/lib/time/format";
import { BORDER, DARK, INK, PINK, SURFACE_MUTED, headingEn, ACCENT } from "@/lib/theme";

type PlayerPointsSummary = Awaited<ReturnType<typeof getPlayerPointsSummary>>;

export function PlayerAccountOverview() {
  const { state } = useMockStore();
  const { t, locale } = useI18n();
  const playerId = state.auth.role === "player" ? state.auth.playerId : "";
  const player = state.players.find((item) => item.id === playerId);
  const [pointsState, setPointsState] = useState<{
    ownerId: string;
    data: PlayerPointsSummary | null;
    loading: boolean;
    error: string;
  }>({ ownerId: playerId, data: null, loading: Boolean(playerId), error: "" });
  const requestGeneration = useRef(0);
  const currentOwner = useRef(playerId);
  currentOwner.current = playerId;

  const loadPoints = useCallback(async () => {
    if (!playerId) return;
    const ownerId = playerId;
    const generation = ++requestGeneration.current;
    setPointsState((current) => current.ownerId === ownerId
      ? { ...current, loading: true, error: "" }
      : { ownerId, data: null, loading: true, error: "" });
    try {
      const data = await getPlayerPointsSummary(ownerId);
      if (generation !== requestGeneration.current || currentOwner.current !== ownerId) return;
      setPointsState({ ownerId, data, loading: false, error: "" });
    } catch {
      if (generation !== requestGeneration.current || currentOwner.current !== ownerId) return;
      setPointsState((current) => current.ownerId === ownerId
        ? { ...current, loading: false, error: "取得できませんでした" }
        : { ownerId, data: null, loading: false, error: "取得できませんでした" });
    }
  }, [playerId]);

  useEffect(() => {
    if (!playerId) {
      requestGeneration.current += 1;
      return;
    }
    void loadPoints();
    return () => {
      requestGeneration.current += 1;
    };
  }, [loadPoints, playerId]);

  // 稼働を始められる店舗は、稼働開始の画面と同じく、管理者が承認した特典の対象店舗で数える。
  // 読込中・失敗を 0 件と取り違えないよう、状態を分けて持つ。古い応答は世代で捨てる。
  const [roomsState, setRoomsState] = useState<{
    ownerId: string;
    status: "loading" | "ready" | "error";
    count: number;
  }>({ ownerId: playerId, status: "loading", count: 0 });
  const roomsGeneration = useRef(0);

  const loadRooms = useCallback(async () => {
    if (!playerId) return;
    const ownerId = playerId;
    const generation = ++roomsGeneration.current;
    setRoomsState({ ownerId, status: "loading", count: 0 });
    try {
      const rooms = await getApprovedRoomsForPlayer(ownerId);
      if (generation !== roomsGeneration.current || currentOwner.current !== ownerId) return;
      setRoomsState({ ownerId, status: "ready", count: rooms.length });
    } catch {
      if (generation !== roomsGeneration.current || currentOwner.current !== ownerId) return;
      setRoomsState({ ownerId, status: "error", count: 0 });
    }
  }, [playerId]);

  useEffect(() => {
    if (!playerId) {
      roomsGeneration.current += 1;
      return;
    }
    void loadRooms();
    return () => {
      roomsGeneration.current += 1;
    };
  }, [loadRooms, playerId]);

  if (!playerId || !player) return null;

  const active = getActiveSessionOfPlayer(state, playerId);
  const rooms = roomsState.ownerId === playerId
    ? roomsState
    : { ownerId: playerId, status: "loading" as const, count: 0 };
  const pendingApplication = state.promoApplications.find(
    (application) =>
      application.playerId === playerId && application.adminStatus === "pending",
  );
  const isCurrentOwner = pointsState.ownerId === playerId;
  const dbSummary = isCurrentOwner ? pointsState.data : null;
  const pointsLoading = isCurrentOwner ? pointsState.loading : true;
  const pointsError = isCurrentOwner ? pointsState.error : "";

  let nextTitle = "";
  let nextBody = "";
  let nextCta: { href: string; label: string } | null = null;
  let nextRetry = false;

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
              : "特典を申し込もう";
    nextBody =
      locale === "en"
        ? "Choose a promotion and submit the required documents."
        : locale === "zh"
          ? "选择推广活动并提交所需文件。"
          : locale === "hk"
            ? "選擇推廣活動並提交所需文件。"
            : locale === "ko"
              ? "프로모션을 선택하고 필요한 서류를 제출하세요."
              : "特典を選び、本名・パスポート・フライトチケットを提出します。";
    nextCta = {
      href: "/player/home",
      label:
        locale === "en"
          ? "View Member Benefits"
          : locale === "zh"
            ? "查看推广"
            : locale === "hk"
              ? "查看推廣"
              : locale === "ko"
                ? "프로모션 보기"
                : "特典を見る",
    };
  } else if (rooms.status === "ready" && rooms.count > 0) {
    // 承認済みの特典で稼働できる店舗があれば、別の申込が審査中でも稼働は始められる。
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
        ? "Choose a target room of your approved member benefit to start a session."
        : locale === "zh"
          ? "请选择已批准特典的对象店铺开始活动。"
          : locale === "hk"
            ? "請選擇已批准特典的對象店鋪開始活動。"
            : locale === "ko"
              ? "승인된 특전의 대상 매장을 선택해 세션을 시작해 주세요."
              : "承認された特典の対象店舗を選んで、稼働を開始してください。";
    nextCta = { href: "/player/session/start", label: t("start_session") };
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
  } else if (rooms.status === "loading") {
    nextTitle =
      locale === "en"
        ? "Checking Available Rooms"
        : locale === "zh"
          ? "正在确认可活动的店铺"
          : locale === "hk"
            ? "正在確認可活動的店鋪"
            : locale === "ko"
              ? "이용 가능한 매장을 확인 중입니다"
              : "稼働できる店舗を確認中";
    nextBody =
      locale === "en"
        ? "Please wait a moment."
        : locale === "zh"
          ? "请稍候。"
          : locale === "hk"
            ? "請稍候。"
            : locale === "ko"
              ? "잠시만 기다려 주세요."
              : "しばらくお待ちください。";
  } else if (rooms.status === "error") {
    nextTitle =
      locale === "en"
        ? "Could Not Load Available Rooms"
        : locale === "zh"
          ? "无法获取可活动的店铺"
          : locale === "hk"
            ? "無法取得可活動的店鋪"
            : locale === "ko"
              ? "이용 가능한 매장을 불러오지 못했습니다"
              : "稼働できる店舗を取得できませんでした";
    nextBody =
      locale === "en"
        ? "Please try again."
        : locale === "zh"
          ? "请重试。"
          : locale === "hk"
            ? "請重試。"
            : locale === "ko"
              ? "다시 시도해 주세요."
              : "もう一度お試しください。";
    nextRetry = true;
  } else {
    nextTitle =
      locale === "en"
        ? "No Rooms Available Yet"
        : locale === "zh"
          ? "暂无可开始活动的店铺"
          : locale === "hk"
            ? "暫無可開始活動的店鋪"
            : locale === "ko"
              ? "세션을 시작할 수 있는 매장이 없습니다"
              : "稼働できるポーカールームがありません";
    nextBody =
      locale === "en"
        ? "Once an admin approves your benefit application, you can start sessions at its target rooms."
        : locale === "zh"
          ? "管理员批准您的特典申请后，即可在对象店铺开始活动。"
          : locale === "hk"
            ? "管理員批准您的特典申請後，即可在對象店鋪開始活動。"
            : locale === "ko"
              ? "관리자가 특전 신청을 승인하면 대상 매장에서 세션을 시작할 수 있습니다."
              : "特典の申込が管理者に承認されると、その特典の対象店舗で稼働を始められます。";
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
  return (
    <>
      <div className="mb-8">
        <span
          className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.16em]"
          style={{ background: ACCENT, color: DARK }}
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
        <a
          href={OFFICIAL_LINE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full border-2 px-6 text-[14px] font-black tracking-[0.04em] shadow-[0_10px_30px_rgba(232,25,44,0.28)] transition-all hover:-translate-y-0.5 hover:brightness-110 sm:w-auto"
          style={{ borderColor: ACCENT, background: ACCENT, color: DARK }}
        >
          <span aria-hidden="true" className="text-[17px]">✉</span>
          LINEでお問い合わせ
        </a>
      </div>

      <PlayerActivePromotions />

      <section
        className="mb-6 rounded-[6px] border p-5"
        style={{ borderColor: "rgba(var(--overlay-rgb),0.1)", background: SURFACE_MUTED }}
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
            style={{ background: "var(--surface-1)", color: "var(--ink)", borderColor: BORDER }}
          >
            {nextCta.label}
          </Link>
        )}
        {nextRetry && (
          <button
            type="button"
            onClick={() => void loadRooms()}
            className="mt-4 inline-flex min-h-11 items-center justify-center rounded-full border px-6 text-[12px] font-black tracking-[0.08em] transition-colors"
            style={{ background: "var(--surface-1)", color: "var(--ink)", borderColor: BORDER }}
          >
            {locale === "en"
              ? "Retry"
              : locale === "zh"
                ? "重试"
                : locale === "hk"
                  ? "重試"
                  : locale === "ko"
                  ? "다시 시도"
                  : "再試行"}
          </button>
        )}
      </section>

      <section className="grid gap-3 md:grid-cols-3 mb-6" aria-label="アカウントサマリー">
        <div
          className="rounded-[6px] border p-5"
          style={{ borderColor: "rgba(var(--overlay-rgb),0.1)", background: "transparent" }}
        >
          <div className="text-[10px] font-black tracking-[0.14em]" style={{ color: PINK }}>
            {t("balance").toUpperCase()}
          </div>
          {dbSummary ? (
            <p className="mt-2 text-[28px] font-black tabular-nums">
              {dbSummary.currentBalance.toLocaleString()}
              <span className="text-[13px] font-bold" style={{ opacity: 0.7 }}>pt</span>
            </p>
          ) : (
            <p className="mt-2 text-[13px] font-bold">
              {pointsLoading ? "取得中" : "取得できませんでした"}
            </p>
          )}
          {dbSummary && dbSummary.pendingPoints > 0 && (
            <p className="mt-1 text-[12px] font-bold" style={{ color: PINK }}>
              {locale === "en"
                ? `Pending +${dbSummary.pendingPoints.toLocaleString()}pt`
                : locale === "zh"
                  ? `待审核 +${dbSummary.pendingPoints.toLocaleString()}pt`
                  : locale === "hk"
                    ? `待審核 +${dbSummary.pendingPoints.toLocaleString()}pt`
                    : locale === "ko"
                      ? `대기 +${dbSummary.pendingPoints.toLocaleString()}pt`
                      : `承認待ち +${dbSummary.pendingPoints.toLocaleString()}pt`}
            </p>
          )}
          {pointsError && (
            <div className="mt-2 text-[11px] font-bold" style={{ color: PINK }}>
              {dbSummary && <p>{pointsError}</p>}
              <button type="button" className="mt-1 underline" onClick={() => void loadPoints()}>
                再読み込み
              </button>
            </div>
          )}
        </div>

        <div
          className="rounded-[6px] border p-5"
          style={{ borderColor: "rgba(var(--overlay-rgb),0.1)", background: "transparent" }}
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
            {rooms.status === "ready" ? rooms.count : "-"}
            {/* ロケール別に確定済みの助数詞。DOM翻訳ブリッジに再変換させない。 */}
            <span className="text-[13px] font-bold" style={{ opacity: 0.7 }} data-no-translate>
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
          style={{ borderColor: "rgba(var(--overlay-rgb),0.1)", background: "transparent" }}
        >
          <div className="text-[10px] font-black tracking-[0.14em]" style={{ color: PINK }}>
            {t("last_active").toUpperCase()}
          </div>
          <p className="mt-2 text-[18px] font-black">{withJstLabel(formatJst(player.lastActiveAt))}</p>
        </div>
      </section>

      <Link
        href="/player/session"
        className="mb-6 flex min-h-[64px] items-center justify-between rounded-[6px] border px-5 py-3 text-[13px] font-bold transition-colors hover:bg-[color:var(--surface-4)]"
        style={{ borderColor: "rgba(var(--overlay-rgb),0.1)", color: INK }}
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
      </Link>
    </>
  );
}
