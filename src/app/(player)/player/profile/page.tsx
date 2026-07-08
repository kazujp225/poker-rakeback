"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMockStore } from "@/lib/mock-store/provider";
import { INK, PINK, SURFACE_MUTED, headingEn, BORDER, inputCls } from "@/lib/theme";
import { toast } from "@/components/ui/toaster";
import { MockResetButton } from "@/components/mock-reset-button";
import { KycCard } from "./_components/kyc-card";
import { Tier2Card } from "./_components/tier2-card";
import { PlayerCardsCard } from "./_components/player-cards-card";
import { registerPlayerCard } from "@/lib/actions/player-cards";
import { completeInitialRegistration, getMyPlayerProfile } from "@/lib/actions/players";
import { getMyKycVerification } from "@/lib/actions/kyc";
import { getApprovedRoomsForPlayer } from "@/lib/actions/sessions";
import { useI18n } from "@/lib/i18n";

export default function ProfilePage() {
  const { state, setState } = useMockStore();
  const { t, locale } = useI18n();
  const { auth } = state;

  const [player, setPlayer] = useState<any>(null);
  const [kycVerification, setKycVerification] = useState<any>(null);
  const [application, setApplication] = useState<any>(null);
  const [shopApprovals, setShopApprovals] = useState<any[]>([]);
  const [approvedRooms, setApprovedRooms] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [initialValues, setInitialValues] = useState({
    realName: "",
    dateOfBirth: "",
    phone: "",
    password: "",
  });
  const [initialErrors, setInitialErrors] = useState<Record<string, string>>({});
  const [initialSaving, setInitialSaving] = useState(false);

  if (auth.role !== "player") {
    return (
      <div className="min-h-screen px-4 py-10" style={{ background: "#0B0E11", color: INK }}>
        <div className="rounded-[6px] border px-6 py-8" style={{ borderColor: BORDER, background: "transparent" }}>
          <p>{t("login_required")}</p>
        </div>
      </div>
    );
  }

  const playerId = auth.playerId;

  const getProfileErrorMsg = () => {
    if (locale === "en") return "Failed to retrieve profile info";
    if (locale === "zh") return "获取个人资料失败";
    if (locale === "hk") return "獲取個人資料失敗";
    if (locale === "ko") return "프로필 정보를 가져오는데 실패했습니다";
    return "プロファイル情報の取得に失敗しました";
  };

  async function loadProfile() {
    setIsLoading(true);
    try {
      const [profileData, kycData, approvedRoomsData] = await Promise.all([
        getMyPlayerProfile(),
        getMyKycVerification(),
        getApprovedRoomsForPlayer(playerId),
      ]);
      setPlayer(profileData);
      if (profileData) {
        setInitialValues({
          realName: profileData.realNameAlpha ?? "",
          dateOfBirth: profileData.dateOfBirth ?? "",
          phone: profileData.phone ?? "",
          password: "",
        });
      }
      setKycVerification(kycData);
      setApprovedRooms(approvedRoomsData);

      const res = await fetch("/api/promo/me");
      const promoData = await res.json();
      if (promoData?.application) {
        setApplication(promoData.application);
        setShopApprovals(promoData.application.shopApprovals ?? []);
      } else {
        setApplication(null);
        setShopApprovals([]);
      }
    } catch (e) {
      toast(getProfileErrorMsg(), "danger");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    if (playerId) {
      loadProfile();
    }
  }, [playerId]);

  if (isLoading || !player) {
    return (
      <div className="min-h-screen px-4 py-10 max-w-3xl mx-auto" style={{ background: "#0B0E11", color: INK }}>
        <p className="text-center text-[#6B7280]">{t("loading")}</p>
      </div>
    );
  }

  const getSubtitle = () => {
    if (locale === "en") return "Progress of 3-step registration and settings";
    if (locale === "zh") return "3阶段注册进度与设置";
    if (locale === "hk") return "3階段註冊進度與設置";
    if (locale === "ko") return "3단계 가입 진행 상황 및 설정";
    return "3段階登録の進捗と各種設定";
  };

  const getStepLabels = () => {
    if (locale === "en") return ["1. Reg", "2. Promo App", "3. Card Number"];
    if (locale === "zh") return ["1. 注册", "2. 申请推广", "3. 会员卡号"];
    if (locale === "hk") return ["1. 註冊", "2. 申請推廣", "3. 會員卡號"];
    if (locale === "ko") return ["1. 가입", "2. 프로모션 신청", "3. 카드 번호"];
    return ["1. 仮登録", "2. プロモ申込", "3. プレイヤーズカード"];
  };
  const stepLabels = getStepLabels();
  const initialRegistrationComplete = Boolean(player.realNameAlpha && player.dateOfBirth);

  const getCompletedText = () => {
    if (locale === "en") return "COMPLETED";
    if (locale === "zh") return "已完成";
    if (locale === "hk") return "已完成";
    if (locale === "ko") return "완료됨";
    return "完了";
  };

  const getStep1Title = () => {
    if (locale === "en") return "Basic Registration Info";
    if (locale === "zh") return "基本注册信息";
    if (locale === "hk") return "基本註冊信息";
    if (locale === "ko") return "기본 가입 정보";
    return "仮登録情報";
  };

  const getStep1Desc = () => {
    if (locale === "en") return "Basic profile details entered during signup";
    if (locale === "zh") return "注册时填写的基本资料";
    if (locale === "hk") return "註冊時填寫的基本資料";
    if (locale === "ko") return "가입 시 입력한 기본 정보";
    return "登録時に入力した基本情報";
  };

  return (
    <div className="min-h-screen px-4 py-10 max-w-3xl mx-auto" style={{ background: "#0B0E11", color: INK }}>
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-[40px] md:text-[56px] leading-none" style={headingEn}>My Page</h1>
        <p className="text-[13px] mt-2 opacity-60">
          {getSubtitle()}
        </p>
      </div>

      {/* Step progress */}
      <div
        className="rounded-[6px] border px-6 py-5 mb-6"
        style={{ borderColor: BORDER, background: "transparent" }}
      >
        <p className="text-[10px] font-black tracking-[0.18em] mb-3" style={{ color: PINK }}>REGISTRATION STATUS</p>
        <div className="flex items-center gap-2 flex-wrap">
          <StepBadge label={stepLabels[0]} active done={initialRegistrationComplete} />
          <span className="text-[12px] opacity-30">&rarr;</span>
          <StepBadge
            label={stepLabels[1]}
            active={player.registrationStage !== "tier1"}
            done={player.registrationStage === "tier2_approved" || player.registrationStage === "tier3"}
          />
          <span className="text-[12px] opacity-30">&rarr;</span>
          <StepBadge
            label={stepLabels[2]}
            active={player.registrationStage === "tier2_approved" || player.registrationStage === "tier3"}
            done={player.registrationStage === "tier3"}
          />
        </div>
      </div>

      {/* Stage 1: Basic info */}
      <div
        className="rounded-[6px] border px-6 py-6 mb-6"
        style={{ borderColor: BORDER, background: "transparent" }}
      >
        <div className="flex items-center justify-between mb-1">
          <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>STEP 1</p>
          <span
            className="inline-block rounded-full px-3 py-0.5 text-[10px] font-black tracking-[0.18em]"
            style={{
              background: initialRegistrationComplete ? "#e6f9ec" : "rgba(232,25,44,0.12)",
              color: initialRegistrationComplete ? "#00772f" : PINK,
            }}
          >
            {initialRegistrationComplete ? getCompletedText() : "INPUT REQUIRED"}
          </span>
        </div>
        <h3 className="text-[18px] font-bold mb-1">{getStep1Title()}</h3>
        <p className="text-[13px] opacity-50 mb-4">
          {initialRegistrationComplete
            ? getStep1Desc()
            : "仮登録が完了しました。本名・生年月日・ログイン用パスワードを登録すると次のステップへ進めます。"}
        </p>
        <form
          className="grid md:grid-cols-2 gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setInitialSaving(true);
            setInitialErrors({});

            const formData = new FormData();
            formData.set("realName", initialValues.realName);
            formData.set("dateOfBirth", initialValues.dateOfBirth);
            formData.set("phone", initialValues.phone);
            formData.set("password", initialValues.password);

            const res = await completeInitialRegistration(formData);
            setInitialSaving(false);
            if (!res.success) {
              setInitialErrors(res.fieldErrors ?? {});
              toast(res.error || "初回登録情報の保存に失敗しました", "danger");
              return;
            }

            toast("初回登録情報を保存しました", "success");
            setState((prev) => ({
              ...prev,
              players: prev.players.map((p) =>
                p.id === playerId
                  ? {
                      ...p,
                      realNameAlpha: initialValues.realName,
                      dateOfBirth: initialValues.dateOfBirth,
                      phone: initialValues.phone || undefined,
                    }
                  : p
              ),
            }));
            await loadProfile();
          }}
        >
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>{t("real_name")}</label>
            <input
              className={inputCls}
              style={{ borderColor: initialErrors.realName ? "#dc1e32" : BORDER, background: "transparent", color: INK }}
              value={initialValues.realName}
              onChange={(e) => setInitialValues((prev) => ({ ...prev, realName: e.target.value.toUpperCase() }))}
              placeholder="TARO YAMADA"
            />
            {initialErrors.realName && <p className="mt-1 text-[11px] font-bold" style={{ color: "#dc1e32" }}>{initialErrors.realName}</p>}
          </div>
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>{t("dob")}</label>
            <input
              type="date"
              className={inputCls}
              style={{ borderColor: initialErrors.dateOfBirth ? "#dc1e32" : BORDER, background: "transparent", color: INK }}
              value={initialValues.dateOfBirth}
              onChange={(e) => setInitialValues((prev) => ({ ...prev, dateOfBirth: e.target.value }))}
            />
            {initialErrors.dateOfBirth && <p className="mt-1 text-[11px] font-bold" style={{ color: "#dc1e32" }}>{initialErrors.dateOfBirth}</p>}
          </div>
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>{t("screen_name")}</label>
            <input className={inputCls + " disabled:opacity-50"} style={{ borderColor: BORDER, background: "transparent", color: INK }} defaultValue={player.screenName} disabled />
          </div>
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>{locale === "en" ? "Email" : locale === "zh" ? "电子邮箱" : locale === "hk" ? "電子郵箱" : locale === "ko" ? "이메일" : "メール"}</label>
            <input className={inputCls + " disabled:opacity-50"} style={{ borderColor: BORDER, background: "transparent", color: INK }} defaultValue={player.email} disabled />
          </div>
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              {locale === "en" ? "Phone Number (Optional)"
               : locale === "zh" ? "电话号码（选填）"
               : locale === "hk" ? "電話號碼（選填）"
               : locale === "ko" ? "전화번호 (선택)"
               : "電話番号（任意）"}
            </label>
            <input
              className={inputCls}
              style={{ borderColor: initialErrors.phone ? "#dc1e32" : BORDER, background: "transparent", color: INK }}
              value={initialValues.phone}
              onChange={(e) => setInitialValues((prev) => ({ ...prev, phone: e.target.value }))}
              placeholder="+81..."
            />
            {initialErrors.phone && <p className="mt-1 text-[11px] font-bold" style={{ color: "#dc1e32" }}>{initialErrors.phone}</p>}
          </div>
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              {t("password")}
            </label>
            <input
              type="password"
              className={inputCls}
              style={{ borderColor: initialErrors.password ? "#dc1e32" : BORDER, background: "transparent", color: INK }}
              value={initialValues.password}
              onChange={(e) => setInitialValues((prev) => ({ ...prev, password: e.target.value }))}
              placeholder={initialRegistrationComplete ? "変更する場合のみ入力" : "6文字以上"}
            />
            {initialErrors.password && <p className="mt-1 text-[11px] font-bold" style={{ color: "#dc1e32" }}>{initialErrors.password}</p>}
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={initialSaving}
              className="rounded-full border px-6 py-3 text-[13px] font-black tracking-[0.1em] disabled:opacity-50"
              style={{ background: PINK, color: "#FFF8F6", borderColor: BORDER }}
            >
              {initialSaving ? "SAVING..." : initialRegistrationComplete ? "UPDATE" : "SAVE & CONTINUE"}
            </button>
          </div>
        </form>
      </div>

      {/* KYC: Identity verification */}
      <KycCard
        playerId={playerId}
        kyc={kycVerification}
        onMockSubmit={() => {
          loadProfile();
        }}
      />

      {/* Stage 2: Promo application */}
      <Tier2Card
        player={player}
        application={application}
        shopApprovals={shopApprovals}
        kycApproved={kycVerification?.status === "approved"}
        onMockSubmit={() => {
          loadProfile();
        }}
      />

      {/* Stage 3: Player cards */}
      <PlayerCardsCard
        playerId={playerId}
        approvedRooms={approvedRooms}
        onRegister={async (roomId, cardNumber) => {
          const res = await registerPlayerCard(playerId, roomId, cardNumber);
          if (!res.success) {
            toast(res.error || "カード番号の保存に失敗しました", "danger");
            return;
          }
          toast("プレイヤーズカード番号を保存しました", "success");

          // クライアントモックストアの同期
          setState((prev) => {
            const exists = prev.playerCards.some(
              (c) => c.playerId === playerId && c.roomId === roomId
            );
            const newCard = {
              id: res.data?.cardId || `card-${playerId}-${roomId}`,
              playerId,
              roomId,
              cardNumber,
              registeredByActorType: "player" as const,
              registeredByActorId: playerId,
              createdAt: new Date().toISOString(),
            };
            const updatedCards = exists
              ? prev.playerCards.map((c) =>
                  c.playerId === playerId && c.roomId === roomId ? newCard : c
                )
              : [...prev.playerCards, newCard];

            const updatedPlayers = prev.players.map((p) =>
              p.id === playerId ? { ...p, registrationStage: "tier3" as const } : p
            );

            return {
              ...prev,
              playerCards: updatedCards,
              players: updatedPlayers,
            };
          });

          await loadProfile();
        }}
      />

      {/* Availability link */}
      <div
        className="rounded-[6px] border px-6 py-6 mb-6"
        style={{ borderColor: BORDER, background: "transparent" }}
      >
        <p className="text-[10px] font-black tracking-[0.18em] mb-1" style={{ color: PINK }}>AVAILABILITY</p>
        <h3 className="text-[18px] font-bold mb-1">{t("availability")}</h3>
        <p className="text-[13px] opacity-50 mb-4">
          {locale === "en" ? "Register your play schedule dates and time slots"
           : locale === "zh" ? "登记您的活跃期间与时间段"
           : locale === "hk" ? "登記您的活躍期間與時間段"
           : locale === "ko" ? "플레이 예정 기간 및 시간대 등록"
           : "プレイ予定の期間と時間帯を登録"}
        </p>
        <Link href="/player/availability">
          <button
            className="rounded-full border-2 px-6 py-3 text-[14px] font-bold transition-opacity hover:opacity-80"
            style={{ borderColor: BORDER, background: "transparent", color: INK }}
          >
            {locale === "en" ? "Manage Availability"
             : locale === "zh" ? "管理活跃日程"
             : locale === "hk" ? "管理活躍日程"
             : locale === "ko" ? "일정 관리하기"
             : "稼働可能日を管理する"}
          </button>
        </Link>
      </div>

      <div className="mt-8">
        <MockResetButton />
      </div>
    </div>
  );
}

function StepBadge({ label, active, done }: { label: string; active: boolean; done: boolean }) {
  const bg = done ? PINK : active ? SURFACE_MUTED : "#22262E";
  const fg = done ? "#fff" : active ? INK : "#999";
  return (
    <span
      className="inline-flex items-center h-7 px-3 rounded-full text-[11px] font-black tracking-[0.08em]"
      style={{ background: bg, color: fg }}
    >
      {label}
    </span>
  );
}
