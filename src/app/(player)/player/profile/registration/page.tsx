"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PlayerCardsCard } from "../_components/player-cards-card";
import { KycCard } from "../_components/kyc-card";
import { toast } from "@/components/ui/toaster";
import { useI18n } from "@/lib/i18n";
import { useMockStore } from "@/lib/mock-store/provider";
import { registerPlayerCard } from "@/lib/actions/player-cards";
import { completeInitialRegistration, getMyPlayerProfile } from "@/lib/actions/players";
import { changePlayerPassword } from "@/lib/actions/auth";
import { getApprovedRoomsForPlayer } from "@/lib/actions/sessions";
import { BORDER, INK, PINK, SURFACE_MUTED, inputCls, DARK, ACCENT } from "@/lib/theme";

export default function RegistrationInfoPage() {
  const { state, setState } = useMockStore();
  const { t, locale } = useI18n();
  const { auth } = state;

  const [player, setPlayer] = useState<any>(null);
  const [approvedRooms, setApprovedRooms] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [initialValues, setInitialValues] = useState({
    dateOfBirth: "",
    phone: "",
  });
  const [initialErrors, setInitialErrors] = useState<Record<string, string>>({});
  const [initialSaving, setInitialSaving] = useState(false);
  const [passwordValues, setPasswordValues] = useState({
    currentPassword: "",
    newPassword: "",
    newPasswordConfirmation: "",
  });
  const [passwordErrors, setPasswordErrors] = useState<Record<string, string>>({});
  const [passwordSaving, setPasswordSaving] = useState(false);

  const playerId = auth.role === "player" ? auth.playerId : "";

  async function loadProfile() {
    if (!playerId) return;
    setIsLoading(true);
    try {
      const [profileData, approvedRoomsData] = await Promise.all([
        getMyPlayerProfile(),
        getApprovedRoomsForPlayer(playerId),
      ]);
      setPlayer(profileData);
      if (profileData) {
        setInitialValues({
          dateOfBirth: profileData.dateOfBirth ?? "",
          phone: profileData.phone ?? "",
        });
      }
      setApprovedRooms(approvedRoomsData);
    } catch {
      const message =
        locale === "en"
          ? "Failed to retrieve profile info"
          : locale === "zh"
            ? "获取个人资料失败"
            : locale === "hk"
              ? "獲取個人資料失敗"
              : locale === "ko"
                ? "프로필 정보를 가져오는데 실패했습니다"
                : "プロファイル情報の取得に失敗しました";
      toast(message, "danger");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadProfile();
  }, [playerId]);

  if (auth.role !== "player") {
    return (
      <div className="min-h-screen px-4 py-10" style={{ background: "var(--canvas)", color: INK }}>
        <div className="rounded-[6px] border px-6 py-8" style={{ borderColor: BORDER, background: "transparent" }}>
          <p>{t("login_required")}</p>
        </div>
      </div>
    );
  }

  if (isLoading || !player) {
    return (
      <div className="min-h-screen px-4 py-10 max-w-3xl mx-auto" style={{ background: "var(--canvas)", color: INK }}>
        <p className="text-center text-[color:var(--ink-4)]">{t("loading")}</p>
      </div>
    );
  }

  const initialRegistrationComplete = Boolean(player.dateOfBirth);
  const stepLabels = [t("step_pre_reg"), t("step_card")];
  const completedText =
    locale === "en"
      ? "COMPLETED"
      : locale === "zh"
        ? "已完成"
        : locale === "hk"
          ? "已完成"
          : locale === "ko"
            ? "완료됨"
            : "完了";
  const basicInfoTitle =
    locale === "en"
      ? "Basic Registration Info"
      : locale === "zh"
        ? "基本注册信息"
        : locale === "hk"
          ? "基本註冊信息"
          : locale === "ko"
            ? "기본 가입 정보"
            : "仮登録情報";
  const basicInfoDescription =
    locale === "en"
      ? "Basic profile details entered during signup"
      : locale === "zh"
        ? "注册时填写的基本资料"
        : locale === "hk"
          ? "註冊時填寫的基本資料"
          : locale === "ko"
            ? "가입 시 입력한 기본 정보"
            : "登録時に入力した基本情報";

  return (
    <div className="min-h-screen px-4 py-8 max-w-3xl mx-auto" style={{ background: "var(--canvas)", color: INK }}>
      <Link
        href="/player/profile"
        className="inline-flex min-h-10 items-center text-[12px] font-bold"
        style={{ color: PINK }}
      >
        ← マイページへ戻る
      </Link>

      <div className="mb-7 mt-3">
        <p className="text-[10px] font-black tracking-[0.18em] mb-1" style={{ color: PINK }}>
          REGISTRATION INFO
        </p>
        <h1 className="text-[30px] font-bold leading-tight">登録情報</h1>
        <p className="text-[13px] mt-2 opacity-60">
          基本情報、本人確認、ログインパスワード、プレイヤーズカード番号
        </p>
      </div>

      <div
        className="rounded-[6px] border px-5 py-5 mb-5"
        style={{ borderColor: BORDER, background: "transparent" }}
      >
        <p className="text-[10px] font-black tracking-[0.18em] mb-3" style={{ color: PINK }}>
          REGISTRATION STATUS
        </p>
        <div className="flex items-center gap-2 flex-wrap">
          <StepBadge label={stepLabels[0]} active done={initialRegistrationComplete} />
          <span className="text-[12px] opacity-30">&rarr;</span>
          <StepBadge
            label={stepLabels[1]}
            active={player.registrationStage === "tier2_approved" || player.registrationStage === "tier3"}
            done={player.registrationStage === "tier3"}
          />
        </div>
      </div>

      <div
        className="rounded-[6px] border px-5 py-5 mb-5"
        style={{ borderColor: BORDER, background: "transparent" }}
      >
        <div className="flex items-center justify-between gap-3 mb-1">
          <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>STEP 1</p>
          <span
            className="inline-block rounded-full px-3 py-0.5 text-[10px] font-black tracking-[0.12em]"
            style={{
              background: initialRegistrationComplete ? "#e6f9ec" : "rgba(232,25,44,0.12)",
              color: initialRegistrationComplete ? "#00772f" : PINK,
            }}
          >
            {initialRegistrationComplete ? completedText : "INPUT REQUIRED"}
          </span>
        </div>
        <h2 className="text-[18px] font-bold mb-1">{basicInfoTitle}</h2>
        <p className="text-[13px] opacity-70 mb-4">
          {initialRegistrationComplete
            ? basicInfoDescription
            : "アカウント登録が完了しました。生年月日を登録すると次のステップへ進めます。本名は特典申請時に提出します。"}
        </p>

        <form
          className="grid md:grid-cols-2 gap-4"
          onSubmit={async (event) => {
            event.preventDefault();
            setInitialSaving(true);
            setInitialErrors({});

            const formData = new FormData();
            formData.set("dateOfBirth", initialValues.dateOfBirth);
            formData.set("phone", initialValues.phone);

            const result = await completeInitialRegistration(formData);
            setInitialSaving(false);
            if (!result.success) {
              setInitialErrors(result.fieldErrors ?? {});
              toast(result.error || "初回登録情報の保存に失敗しました", "danger");
              return;
            }

            toast("初回登録情報を保存しました", "success");
            setState((previous) => ({
              ...previous,
              players: previous.players.map((item) =>
                item.id === playerId
                  ? {
                      ...item,
                      dateOfBirth: initialValues.dateOfBirth,
                      phone: initialValues.phone || undefined,
                    }
                  : item,
              ),
            }));
            await loadProfile();
          }}
        >
          <div>
            <label htmlFor="registration-dob" className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              {t("dob")}
            </label>
            <input id="registration-dob"
              type="date"
              className={inputCls}
              style={{
                borderColor: initialErrors.dateOfBirth ? "#dc1e32" : BORDER,
                background: "transparent",
                color: INK,
              }}
              value={initialValues.dateOfBirth}
              onChange={(event) =>
                setInitialValues((previous) => ({ ...previous, dateOfBirth: event.target.value }))
              }
            />
            {initialErrors.dateOfBirth && (
              <p className="mt-1 text-[11px] font-bold" style={{ color: "#dc1e32" }}>
                {initialErrors.dateOfBirth}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="registration-screen-name" className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              {t("screen_name")}
            </label>
            <input id="registration-screen-name"
              className={`${inputCls} disabled:opacity-50`}
              style={{ borderColor: BORDER, background: "transparent", color: INK }}
              defaultValue={player.screenName}
              disabled
            />
          </div>

          <div>
            <label htmlFor="registration-email" className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              {locale === "en"
                ? "Email"
                : locale === "zh"
                  ? "电子邮箱"
                  : locale === "hk"
                    ? "電子郵箱"
                    : locale === "ko"
                      ? "이메일"
                      : "メール"}
            </label>
            <input id="registration-email"
              className={`${inputCls} disabled:opacity-50`}
              style={{ borderColor: BORDER, background: "transparent", color: INK }}
              defaultValue={player.email}
              disabled
            />
          </div>

          <div>
            <label htmlFor="registration-phone" className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              {locale === "en"
                ? "Phone Number (Optional)"
                : locale === "zh"
                  ? "电话号码（选填）"
                  : locale === "hk"
                    ? "電話號碼（選填）"
                    : locale === "ko"
                      ? "전화번호 (선택)"
                      : "電話番号（任意）"}
            </label>
            <input id="registration-phone"
              className={inputCls}
              style={{
                borderColor: initialErrors.phone ? "#dc1e32" : BORDER,
                background: "transparent",
                color: INK,
              }}
              value={initialValues.phone}
              onChange={(event) =>
                setInitialValues((previous) => ({ ...previous, phone: event.target.value }))
              }
              placeholder="+81..."
            />
            {initialErrors.phone && (
              <p className="mt-1 text-[11px] font-bold" style={{ color: "#dc1e32" }}>
                {initialErrors.phone}
              </p>
            )}
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={initialSaving}
              className="rounded-full border px-6 py-3 text-[13px] font-black tracking-[0.08em] disabled:opacity-50"
              style={{ background: ACCENT, color: DARK, borderColor: BORDER }}
            >
              {initialSaving ? "保存中..." : initialRegistrationComplete ? "更新" : "保存して次へ"}
            </button>
          </div>
        </form>
      </div>

      <KycCard
        playerId={playerId}
        kyc={state.kycVerifications.find((item) => item.playerId === playerId)}
        onMockSubmit={(passportImageKey, selfieImageKey) => {
          setState((previous) => ({
            ...previous,
            kycVerifications: [
              ...previous.kycVerifications,
              {
                id: `kyc-${playerId}-${Date.now()}`,
                playerId,
                passportImageKey,
                selfieImageKey: selfieImageKey || undefined,
                status: "pending" as const,
                createdAt: new Date().toISOString(),
              },
            ],
          }));
        }}
      />

      <div
        className="mb-5 rounded-[6px] border px-5 py-5"
        style={{ borderColor: BORDER, background: "transparent" }}
      >
        <p className="mb-1 text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
          SECURITY
        </p>
        <h2 className="text-[18px] font-bold">パスワード変更</h2>
        <p className="mb-4 mt-1 text-[13px] opacity-70">
          本人確認のため、現在のパスワードを入力してから変更してください。
        </p>
        <form
          className="grid gap-4 md:grid-cols-2"
          onSubmit={async (event) => {
            event.preventDefault();
            setPasswordSaving(true);
            setPasswordErrors({});
            const formData = new FormData();
            formData.set("currentPassword", passwordValues.currentPassword);
            formData.set("newPassword", passwordValues.newPassword);
            formData.set("newPasswordConfirmation", passwordValues.newPasswordConfirmation);
            const result = await changePlayerPassword(formData);
            setPasswordSaving(false);
            if (!result.success) {
              setPasswordErrors(result.fieldErrors ?? {});
              toast(result.error, "danger");
              return;
            }
            setPasswordValues({
              currentPassword: "",
              newPassword: "",
              newPasswordConfirmation: "",
            });
            toast("パスワードを変更しました", "success");
          }}
        >
          {[
            ["currentPassword", "現在のパスワード", "current-password"],
            ["newPassword", "新しいパスワード（6文字以上）", "new-password"],
            ["newPasswordConfirmation", "新しいパスワード（確認）", "new-password"],
          ].map(([key, label, autoComplete]) => (
            <div key={key}>
              <label htmlFor={key} className="mb-2 block text-[10px] font-black tracking-[0.12em]" style={{ color: PINK }}>
                {label}
              </label>
              <input
                id={key}
                type="password"
                autoComplete={autoComplete}
                value={passwordValues[key as keyof typeof passwordValues]}
                onChange={(event) => setPasswordValues((previous) => ({ ...previous, [key]: event.target.value }))}
                className={inputCls}
                style={{
                  borderColor: passwordErrors[key] ? "#dc1e32" : BORDER,
                  background: "transparent",
                  color: INK,
                }}
                required
                aria-invalid={Boolean(passwordErrors[key])}
              />
              {passwordErrors[key] && (
                <p className="mt-1 text-[11px] font-bold" style={{ color: "#dc1e32" }}>
                  {passwordErrors[key]}
                </p>
              )}
            </div>
          ))}
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={passwordSaving}
              className="min-h-11 rounded-full border px-6 py-3 text-[13px] font-black disabled:opacity-50"
              style={{ borderColor: BORDER, background: ACCENT, color: DARK }}
            >
              {passwordSaving ? "変更中..." : "本人確認して変更する"}
            </button>
          </div>
        </form>
      </div>

      <PlayerCardsCard
        playerId={playerId}
        approvedRooms={approvedRooms}
        onRegister={async (roomId, cardNumber) => {
          const result = await registerPlayerCard(playerId, roomId, cardNumber);
          if (!result.success) {
            toast(result.error || "カード番号の保存に失敗しました", "danger");
            return;
          }
          toast("プレイヤーズカード番号を保存しました", "success");

          setState((previous) => {
            const exists = previous.playerCards.some(
              (card) => card.playerId === playerId && card.roomId === roomId,
            );
            const newCard = {
              id: result.data?.cardId || `card-${playerId}-${roomId}`,
              playerId,
              roomId,
              cardNumber,
              registeredByActorType: "player" as const,
              registeredByActorId: playerId,
              createdAt: new Date().toISOString(),
            };
            const playerCards = exists
              ? previous.playerCards.map((card) =>
                  card.playerId === playerId && card.roomId === roomId ? newCard : card,
                )
              : [...previous.playerCards, newCard];

            return {
              ...previous,
              players: previous.players.map((item) =>
                item.id === playerId ? { ...item, registrationStage: "tier3" } : item,
              ),
              playerCards,
            };
          });

          await loadProfile();
        }}
      />
    </div>
  );
}

function StepBadge({ label, active, done }: { label: string; active: boolean; done: boolean }) {
  const background = done ? ACCENT : active ? SURFACE_MUTED : "var(--surface-4)";
  const color = done ? DARK : active ? INK : "#999";
  return (
    <span
      className="inline-flex min-h-7 items-center rounded-full px-3 text-[11px] font-black tracking-[0.06em]"
      style={{ background, color }}
    >
      {label}
    </span>
  );
}
