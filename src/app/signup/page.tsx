"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { signIn } from "next-auth/react";
import { toast } from "@/components/ui/toaster";
import { z } from "zod";
import {
  flatten,
  zAlphaUpper,
  zDateOfBirth,
  zEmail,
  zPassword,
  zScreenName,
} from "@/lib/validations/common";
import { DARK, INK, PINK, SURFACE_MUTED, headingEn, BORDER, SURFACE_SECONDARY } from "@/lib/theme";
import { useI18n, type Locale } from "@/lib/i18n";

const signupSchema = z.object({
  email: zEmail,
  realName: zAlphaUpper,
  dateOfBirth: zDateOfBirth,
  screenName: zScreenName,
  password: zPassword,
});

type FieldConfig = {
  key: "email" | "realName" | "dateOfBirth" | "screenName" | "password";
  labelKey: string;
  labelEn: string;
  type?: string;
  placeholderKey?: string;
  placeholderStatic?: string;
  helpKey?: string;
  transform?: (v: string) => string;
};

const FIELDS: FieldConfig[] = [
  { key: "email", labelKey: "email", labelEn: "EMAIL", type: "email", placeholderStatic: "taro@example.com" },
  { key: "realName", labelKey: "real_name", labelEn: "REAL NAME", placeholderStatic: "TARO YAMADA", helpKey: "real_name_help", transform: (v) => v.toUpperCase() },
  { key: "dateOfBirth", labelKey: "dob", labelEn: "DATE OF BIRTH", type: "date", placeholderStatic: "1990-01-01", helpKey: "dob_help" },
  { key: "screenName", labelKey: "screen_name", labelEn: "SCREEN NAME", placeholderStatic: "taro_poker" },
  { key: "password", labelKey: "password", labelEn: "PASSWORD", type: "password", placeholderKey: "password_placeholder" },
];

export default function SignupPage() {
  const router = useRouter();
  const { locale, setLocale, t } = useI18n();

  const [values, setValues] = useState({ email: "", realName: "", dateOfBirth: "", screenName: "", password: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [serverError, setServerError] = useState("");
  const [loading, setLoading] = useState(false);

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

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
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
      formData.set("password", values.password);
      formData.set("realName", values.realName);
      formData.set("dateOfBirth", values.dateOfBirth);
      formData.set("screenName", values.screenName.trim());

      const { signUpPlayer } = await import("@/lib/actions/auth");
      const result = await signUpPlayer(formData);

      if (!result.success) {
        if (result.fieldErrors) setErrors(result.fieldErrors);
        setServerError(result.error);
        setLoading(false);
        return;
      }

      // Sign in after successful registration
      const signInResult = await signIn("credentials", {
        email: values.email,
        password: values.password,
        redirect: false,
      });

      if (signInResult?.error) {
        setServerError(t("signup_success_auto_login_fail"));
        setLoading(false);
        return;
      }

      toast(t("success_registration"), "success");
      router.push("/player/home");
      router.refresh();
    } catch {
      setServerError(t("registration_error"));
      setLoading(false);
    }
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
            <button
              type="button"
              onClick={() => {
                const locales: Locale[] = ["ja", "en", "zh", "hk", "ko"];
                const next = locales[(locales.indexOf(locale) + 1) % locales.length];
                setLocale(next);
              }}
              className="rounded-full border px-2 py-0.5 text-[9px] font-black tracking-[0.05em] hover:bg-[#22262E] transition-colors flex items-center justify-center min-w-[32px] h-[26px]"
              style={{ borderColor: BORDER, color: INK }}
            >
              {locale === "ja" ? "JA" : locale === "en" ? "EN" : locale === "zh" ? "简" : locale === "hk" ? "繁" : "KO"}
            </button>
            <Link
              href="/login"
              className="rounded-full border px-4 py-1.5 text-[11px] font-black tracking-[0.1em]"
              style={{ borderColor: BORDER, color: INK }}
            >
              LOG IN
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[560px] px-4 pt-8 pb-16">
        {/* Hero */}
        <div className="mb-8">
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
            {t("signup_desc")}
          </p>
        </div>

        {/* Stepper */}
        <div className="mb-6 flex items-center gap-2">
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
        <form onSubmit={onSubmit} noValidate>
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
                  {t("required_fields_desc")}
                </div>
              </div>
            </div>

            <div className="px-4 pb-5">
              {FIELDS.map((field) => {
                const hasError = !!errors[field.key];
                const isFocused = focusedField === field.key;
                const label = t(field.labelKey);
                const placeholder = field.placeholderKey ? t(field.placeholderKey) : (field.placeholderStatic ?? "");
                const help = field.helpKey ? t(field.helpKey) : undefined;

                return (
                  <div key={field.key} className="mt-4 first:mt-2">
                    <label className="mb-1.5 block">
                      <span className="text-[10px] font-black tracking-[0.14em]" style={{ color: hasError ? "#dc1e32" : PINK }}>
                        {field.labelEn}
                      </span>
                      <span className="ml-2 text-[12px] font-bold" style={{ color: INK, opacity: 0.7 }}>
                        {label}
                      </span>
                    </label>
                    <input
                      type={field.type ?? "text"}
                      value={values[field.key]}
                      onChange={(e) => updateField(field.key, field.transform ? field.transform(e.target.value) : e.target.value)}
                      onFocus={() => setFocusedField(field.key)}
                      onBlur={() => setFocusedField(null)}
                      placeholder={placeholder}
                      className="w-full rounded-[3px] border px-4 py-3 text-[15px] font-bold outline-none transition-colors"
                      style={{
                        borderColor: hasError ? "#dc1e32" : isFocused ? PINK : "rgba(255,255,255,0.05)",
                        background: hasError ? "rgba(220,30,50,0.08)" : isFocused ? "rgba(232,25,44,0.04)" : "rgba(26,29,36,0.6)",
                        color: INK,
                      }}
                    />
                    {hasError && (
                      <p className="mt-1 text-[11px] font-bold" style={{ color: "#dc1e32" }}>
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
              className="h-9 px-8 inline-flex items-center justify-center rounded-full border text-[11px] font-black tracking-[0.1em] transition-colors disabled:opacity-50"
              style={{ background: PINK, color: "#FFF8F6", borderColor: BORDER }}
            >
              {loading ? t("registering_button") : `${t("register_button").toUpperCase()}`}
            </button>
          </div>
        </form>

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
            {locale === "en" ? "LOG IN" : `LOG IN / ${t("login")}`}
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
