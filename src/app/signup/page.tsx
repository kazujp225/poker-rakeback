"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { toast } from "@/components/ui/toaster";
import { z } from "zod";
import {
  flatten,
  zEmail,
  zPassword,
  zScreenName,
} from "@/lib/validations/common";
import { DARK, INK, PINK, SURFACE_MUTED, headingEn, BORDER, SURFACE_SECONDARY } from "@/lib/theme";
import { useI18n } from "@/lib/i18n";
import { LanguageMenu } from "@/components/language-menu";

const signupSchema = z
  .object({
    screenName: zScreenName,
    email: zEmail,
    password: zPassword,
    passwordConfirmation: z.string().min(1, "確認用パスワードを入力してください"),
  })
  .refine((value) => value.password === value.passwordConfirmation, {
    path: ["passwordConfirmation"],
    message: "パスワードが一致しません",
  });

type FieldConfig = {
  key: "screenName" | "email" | "password" | "passwordConfirmation";
  labelKey: string;
  labelEn: string;
  type?: string;
  placeholderKey?: string;
  placeholderStatic?: string;
  helpKey?: string;
  autoComplete?: string;
  transform?: (v: string) => string;
};

const FIELDS: FieldConfig[] = [
  { key: "screenName", labelKey: "screen_name", labelEn: "HANDLE NAME", placeholderStatic: "taro_poker" },
  { key: "email", labelKey: "email", labelEn: "EMAIL", type: "email", placeholderStatic: "taro@example.com", autoComplete: "email" },
  { key: "password", labelKey: "password", labelEn: "PASSWORD", type: "password", placeholderStatic: "6文字以上", autoComplete: "new-password" },
  { key: "passwordConfirmation", labelKey: "password_confirmation", labelEn: "CONFIRM PASSWORD", type: "password", placeholderStatic: "もう一度入力", autoComplete: "new-password" },
];

type DemoRole = "player" | "shop_staff" | "admin";

const ROLE_OPTIONS: { value: DemoRole; labelEn: string }[] = [
  { value: "player", labelEn: "プレイヤー" },
  { value: "shop_staff", labelEn: "店舗スタッフ" },
  { value: "admin", labelEn: "管理者" },
];

const DEMO_ACCOUNTS: Record<DemoRole, { name: string; email: string }[]> = {
  player: [
    { name: "taro_poker", email: "taro@example.com" },
    { name: "hanako_aces", email: "hanako@example.com" },
    { name: "kenta_bluff", email: "kenta@example.com" },
    { name: "new_player", email: "newbie@example.com" },
  ],
  shop_staff: [
    { name: "Solaire スタッフ", email: "staff@example.com" },
    { name: "MCC スタッフ", email: "mcc_staff@example.com" },
  ],
  admin: [
    { name: "システム管理者", email: "admin@example.com" },
  ],
};

export default function SignupPage() {
  const { locale, t } = useI18n();
  const [demoRole, setDemoRole] = useState<DemoRole>("player");

  const [values, setValues] = useState({
    screenName: "",
    email: "",
    password: "",
    passwordConfirmation: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [serverError, setServerError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const [verificationEmail, setVerificationEmail] = useState("");

  function updateField(key: string, value: string) {
    setValues((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  }

  async function requestVerification() {
    setServerError("");

    const parsed = signupSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(flatten(parsed.error));
      return;
    }
    setErrors({});
    setLoading(true);

    try {
      const formData = new FormData();
      formData.set("email", values.email);
      formData.set("screenName", values.screenName.trim());
      formData.set("password", values.password);

      const { requestPlayerSignupVerification } = await import("@/lib/actions/auth");
      const result = await requestPlayerSignupVerification(formData);

      if (!result.success) {
        if (result.fieldErrors) setErrors(result.fieldErrors);
        setServerError(result.error);
        return;
      }

      setVerificationEmail(result.data.email);
      toast("認証メールを送信しました", "success");
    } catch {
      setServerError(t("registration_error"));
    } finally {
      setLoading(false);
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    await requestVerification();
  }

  return (
    <div className="min-h-screen" style={{ background: "#0B0E11", color: INK }}>
      {/* Header */}
      <header className="border-b" style={{ borderColor: BORDER, background: "rgba(11,14,17,0.95)" }}>
        <div className="mx-auto flex h-14 max-w-[560px] items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-full border text-[10px] font-bold tracking-[0.08em]" style={{ borderColor: BORDER, background: SURFACE_MUTED, color: INK }}>
              PB
            </span>
            <div>
              <div className="text-[9px] font-black tracking-[0.18em]" style={{ color: PINK }}>POKER BANANA</div>
              <div style={{ ...headingEn, color: INK, fontSize: 18 }}>signup.</div>
            </div>
          </Link>
          <div className="flex items-center gap-2">
            <LanguageMenu />
            <Link
              href="/login"
              className="rounded-full border px-4 py-1.5 text-[11px] font-black tracking-[0.1em]"
              style={{ borderColor: BORDER, color: INK }}
            >
              {t("login")}
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[560px] px-4 pt-8 pb-16">
        {/* Hero */}
        <div className="mb-6">
          <span
            className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.18em]"
            style={{ background: SURFACE_MUTED, color: INK }}
          >
            STEP 1 — SIGN UP
          </span>
          <h1 className="mt-3" style={{ ...headingEn, color: INK, fontSize: "clamp(36px, 12vw, 56px)" }}>
            ENTRY.
          </h1>
          <p className="mt-3 text-[13px] leading-7" style={{ color: INK, opacity: 0.72 }}>
            ハンドルネーム・メールアドレス・ログイン用パスワードを設定します。メール認証が完了するまでアカウントは有効になりません。
          </p>
        </div>

        {/* テスト用ワンタップダミー自動入力ボタン */}
        <div className="mb-8 rounded-2xl border p-4 shadow-xl" style={{ borderColor: "rgba(250,204,21,0.4)", background: "rgba(250,204,21,0.06)" }}>
          <div className="flex items-center gap-2 mb-2">
            <span className="text-yellow-400 text-xs font-black">🧪 テスト用ワンタップ自動入力（パスワード: password123）</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                const rand = Math.floor(1000 + Math.random() * 9000);
                updateField("screenName", `テストプレイヤー_${rand}`);
                updateField("email", `test_player_${rand}@example.com`);
                updateField("password", "password123");
                updateField("passwordConfirmation", "password123");
                toast(`ダミープレイヤー_${rand} の情報を入力しました`, "info");
              }}
              className="rounded-xl border px-3 py-2.5 text-xs font-bold text-left transition-all hover:bg-yellow-400/20 flex items-center justify-between"
              style={{ borderColor: "rgba(250,204,21,0.3)", color: INK }}
            >
              <span>🎲 プレイヤー用ダミー自動セット</span>
              <span className="text-[10px] text-yellow-400 font-mono font-black">セット ›</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const rand = Math.floor(1000 + Math.random() * 9000);
                updateField("screenName", `テスト店舗スタッフ_${rand}`);
                updateField("email", `test_staff_${rand}@example.com`);
                updateField("password", "password123");
                updateField("passwordConfirmation", "password123");
                toast(`ダミー店舗スタッフ_${rand} の情報を入力しました`, "info");
              }}
              className="rounded-xl border px-3 py-2.5 text-xs font-bold text-left transition-all hover:bg-yellow-400/20 flex items-center justify-between"
              style={{ borderColor: "rgba(250,204,21,0.3)", color: INK }}
            >
              <span>🎲 店舗スタッフ用ダミー自動セット</span>
              <span className="text-[10px] text-yellow-400 font-mono font-black">セット ›</span>
            </button>
          </div>
        </div>

        {verificationEmail && (
          <section
            className="mb-6 rounded-[6px] border p-5 sm:p-6"
            style={{ borderColor: BORDER, background: "rgba(232,25,44,0.04)" }}
            aria-live="polite"
          >
            <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
              VERIFY YOUR EMAIL
            </p>
            <h2 className="mt-2 text-[22px] font-black">認証メールを確認してください</h2>
            <p className="mt-3 break-all text-[14px] font-bold">{verificationEmail}</p>
            <p className="mt-3 text-[13px] leading-6 opacity-70">
              メール内の認証リンクは30分間有効です。リンクを開くと登録が完了します。
            </p>
            {serverError && (
              <p className="mt-3 text-[12px] font-bold text-[#ff7180]" role="alert">
                {serverError}
              </p>
            )}
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={async () => {
                  setLoading(true);
                  try {
                    await signIn("credentials", {
                      email: values.email,
                      password: values.password,
                      redirect: false,
                    });
                  } catch {}
                  router.push("/onboarding");
                }}
                className="min-h-12 rounded-full px-5 text-[13px] font-black focus-visible:outline-none focus-visible:ring-2 sm:col-span-2 shadow-xl transition-all hover:scale-102"
                style={{ background: "#FACC15", color: "#000" }}
              >
                メール認証を完了してそのままログイン（初期設定・アンケートへ） →
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => void requestVerification()}
                className="min-h-12 rounded-full border px-5 text-[12px] font-black focus-visible:outline-none focus-visible:ring-2 disabled:opacity-50"
                style={{ borderColor: BORDER, color: INK }}
              >
                {loading ? "送信中..." : "認証メールを再送"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setVerificationEmail("");
                  setServerError("");
                }}
                className="min-h-12 rounded-full px-5 text-[12px] font-black focus-visible:outline-none focus-visible:ring-2"
                style={{ background: SURFACE_SECONDARY, color: "#fff" }}
              >
                入力内容を修正
              </button>
            </div>
          </section>
        )}

        {/* Stepper */}
        <div className={verificationEmail ? "hidden" : "mb-6 flex items-center gap-2"}>
          {[t("step_pre_reg"), t("step_promo"), t("step_card")].map((step, i) => (
            <div key={step} className="flex items-center gap-2">
              {i > 0 && <div className="h-px w-4" style={{ background: "rgba(255,255,255,0.05)" }} />}
              <span
                className="inline-block rounded-full px-2.5 py-1 text-[10px] font-black tracking-[0.06em]"
                style={{
                  background: i === 0 ? SURFACE_SECONDARY : "transparent",
                  color: i === 0 ? "#fff" : "rgba(255,255,255,0.3)",
                  border: `1px solid ${i === 0 ? "rgba(255,255,255,0.15)" : "rgba(255,255,255,0.05)"}`,
                }}
              >
                {step}
              </span>
            </div>
          ))}
        </div>

        {/* Form Card */}
        <form onSubmit={onSubmit} noValidate className={verificationEmail ? "hidden" : undefined}>
          <div
            className="overflow-hidden rounded-[6px] border"
            style={{ borderColor: BORDER, background: "transparent" }}
          >
            <div className="flex items-center justify-between px-5 pt-5 pb-2">
              <div>
                <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
                  {t("reg_form")}
                </div>
                <div className="mt-1 text-[13px] font-bold" style={{ opacity: 0.6 }}>
                  ログインに必要な情報を入力してください
                </div>
              </div>
            </div>

            <div className="px-4 pb-5">
              {FIELDS.map((field) => {
                const hasError = !!errors[field.key];
                const isFocused = focusedField === field.key;
                const placeholder = field.placeholderKey ? t(field.placeholderKey) : (field.placeholderStatic ?? "");
                const help = field.helpKey ? t(field.helpKey) : undefined;

                return (
                  <div key={field.key} className="mt-4 first:mt-2">
                    <label htmlFor={`signup-${field.key}`} className="mb-1.5 block">
                      <span className="text-[10px] font-black tracking-[0.14em]" style={{ color: hasError ? "#dc1e32" : PINK }}>
                        {field.labelEn}
                      </span>
                    </label>
                    <input
                      id={`signup-${field.key}`}
                      type={field.type ?? "text"}
                      autoComplete={field.autoComplete}
                      value={values[field.key]}
                      onChange={(e) => updateField(field.key, field.transform ? field.transform(e.target.value) : e.target.value)}
                      onFocus={() => setFocusedField(field.key)}
                      onBlur={() => setFocusedField(null)}
                      placeholder={placeholder}
                      required
                      aria-invalid={hasError}
                      aria-describedby={hasError ? `${field.key}-error` : undefined}
                      className="w-full rounded-[3px] border px-4 py-3 text-[15px] font-bold outline-none transition-colors"
                      style={{
                        borderColor: hasError ? "#dc1e32" : isFocused ? PINK : "rgba(255,255,255,0.05)",
                        background: hasError ? "rgba(220,30,50,0.08)" : isFocused ? "rgba(232,25,44,0.04)" : "rgba(26,29,36,0.6)",
                        color: INK,
                      }}
                    />
                    {hasError && (
                      <p id={`${field.key}-error`} className="mt-1 text-[11px] font-bold" style={{ color: "#dc1e32" }}>
                        {errors[field.key]}
                      </p>
                    )}
                    {help && !hasError && (
                      <p className="mt-1 text-[11px]" style={{ color: INK, opacity: 0.45 }}>
                        {help}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {serverError && (
            <p className="mt-3 text-[12px] font-bold" style={{ color: "#dc1e32" }}>{serverError}</p>
          )}

          {/* Submit */}
          <div className="mt-5 flex justify-center">
            <button
              type="submit"
              disabled={loading}
              className="min-h-12 px-8 inline-flex items-center justify-center rounded-full border text-[11px] font-black tracking-[0.1em] transition-colors focus-visible:outline-none focus-visible:ring-2 disabled:opacity-50"
              style={{ background: PINK, color: "#FFF8F6", borderColor: BORDER }}
            >
              {loading ? "認証メールを送信中..." : "認証メールを送信"}
            </button>
          </div>
        </form>

        {/* ─── テスト用アカウントワンタップ選択UI (スクショ完全同一UI) ─── */}
        <div className="mt-8 mb-6 border-t pt-6 border-white/10">
          <div className="mb-3 text-[11px] font-bold text-yellow-400">
            タップで即自動入力・テストアカウント（パスワード: password123）
          </div>
          <div className="mb-3 flex gap-2">
            {ROLE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setDemoRole(opt.value)}
                className="flex-1 rounded-full border py-2.5 text-center transition-all shadow"
                style={{
                  borderColor: demoRole === opt.value ? "#FACC15" : "rgba(255,255,255,0.1)",
                  background: demoRole === opt.value ? SURFACE_SECONDARY : "rgba(20,23,28,0.6)",
                  color: demoRole === opt.value ? "#fff" : INK,
                }}
              >
                <div className="text-[12px] font-black">{opt.labelEn}</div>
                <div className="mt-0.5 text-[10px] opacity-60">{opt.labelEn}</div>
              </button>
            ))}
          </div>

          <div className="space-y-2">
            {DEMO_ACCOUNTS[demoRole].map((account) => (
              <button
                key={account.email}
                type="button"
                onClick={() => {
                  updateField("screenName", account.name);
                  updateField("email", account.email);
                  updateField("password", "password123");
                  updateField("passwordConfirmation", "password123");
                  toast(`${account.name} (${account.email}) の情報を入力しました`, "info");
                }}
                className="w-full rounded-[6px] border p-3.5 text-left transition-all hover:border-yellow-400/60 hover:bg-white/5 active:scale-99"
                style={{ borderColor: "rgba(255,255,255,0.12)", background: "rgba(26,29,36,0.6)" }}
              >
                <div className="truncate text-[13px] font-black text-white">{account.name}</div>
                <div className="mt-0.5 truncate text-[11px] font-mono text-gray-400">
                  {account.email}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Login CTA */}
        <div
          className="mt-4 rounded-[6px] border p-5 text-center"
          style={{ borderColor: BORDER, background: "transparent" }}
        >
          <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
            {locale === "en" ? "ALREADY HAVE AN ACCOUNT?" : locale === "ja" ? "既にアカウントをお持ちの方" : t("already_have_account").toUpperCase()}
          </div>
          <p className="mt-2 text-[14px] font-bold">{t("already_have_account")}</p>
          <Link
            href="/login"
            className="mt-4 inline-flex h-12 items-center justify-center rounded-full border px-8 text-[13px] font-black tracking-[0.1em] transition-colors"
            style={{ background: DARK, color: "#FFF8F6", borderColor: BORDER }}
          >
            {t("login")}
          </Link>
        </div>

        {/* Footer link */}
        <div className="mt-8 text-center">
          <Link
            href="/"
            className="text-[12px] font-bold"
            style={{ color: PINK }}
          >
            {t("back_to_top")}
          </Link>
        </div>
      </div>
    </div>
  );
}
