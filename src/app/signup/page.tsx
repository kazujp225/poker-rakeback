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

const signupSchema = z.object({
  email: zEmail,
  realName: zAlphaUpper,
  dateOfBirth: zDateOfBirth,
  screenName: zScreenName,
  password: zPassword,
});

type FieldConfig = {
  key: "email" | "realName" | "dateOfBirth" | "screenName" | "password";
  label: string;
  labelEn: string;
  type?: string;
  placeholder: string;
  help?: string;
  transform?: (v: string) => string;
};

const FIELDS: FieldConfig[] = [
  { key: "email", label: "メールアドレス", labelEn: "EMAIL", type: "email", placeholder: "taro@example.com" },
  { key: "realName", label: "本名（アルファベット大文字）", labelEn: "REAL NAME", placeholder: "TARO YAMADA", help: "パスポート記載の英字と完全一致させてください", transform: (v) => v.toUpperCase() },
  { key: "dateOfBirth", label: "生年月日（パスポート同一）", labelEn: "DATE OF BIRTH", type: "date", placeholder: "1990-01-01", help: "パスポートに記載の生年月日と一致させてください" },
  { key: "screenName", label: "スクリーンネーム", labelEn: "SCREEN NAME", placeholder: "taro_poker" },
  { key: "password", label: "パスワード", labelEn: "PASSWORD", type: "password", placeholder: "6文字以上" },
];

export default function SignupPage() {
  const router = useRouter();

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
        setServerError("登録は完了しましたが、自動ログインに失敗しました。ログインページからお試しください。");
        setLoading(false);
        return;
      }

      toast("登録しました（①仮登録）", "success");
      router.push("/player/home");
      router.refresh();
    } catch {
      setServerError("登録処理でエラーが発生しました");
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
          <Link
            href="/login"
            className="rounded-full border px-4 py-1.5 text-[11px] font-black tracking-[0.1em]"
            style={{ borderColor: BORDER, color: INK }}
          >
            LOG IN
          </Link>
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
            プロモ利用前の第1段階の登録です。ログイン後にパスポート情報などを追加できます。
          </p>
        </div>

        {/* Stepper */}
        <div className="mb-6 flex items-center gap-2">
          {["1. 仮登録", "2. プロモ申込", "3. カード登録"].map((step, i) => (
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
                  REGISTRATION FORM
                </div>
                <div className="mt-1 text-[13px] font-bold" style={{ opacity: 0.6 }}>
                  必須項目をすべて入力してください
                </div>
              </div>
            </div>

            <div className="px-4 pb-5">
              {FIELDS.map((field) => {
                const hasError = !!errors[field.key];
                const isFocused = focusedField === field.key;
                return (
                  <div key={field.key} className="mt-4 first:mt-2">
                    <label className="mb-1.5 block">
                      <span className="text-[10px] font-black tracking-[0.14em]" style={{ color: hasError ? "#dc1e32" : PINK }}>
                        {field.labelEn}
                      </span>
                      <span className="ml-2 text-[12px] font-bold" style={{ color: INK, opacity: 0.7 }}>
                        {field.label}
                      </span>
                    </label>
                    <input
                      type={field.type ?? "text"}
                      value={values[field.key]}
                      onChange={(e) => updateField(field.key, field.transform ? field.transform(e.target.value) : e.target.value)}
                      onFocus={() => setFocusedField(field.key)}
                      onBlur={() => setFocusedField(null)}
                      placeholder={field.placeholder}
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
                    {field.help && !hasError && (
                      <p className="mt-1 text-[11px]" style={{ color: INK, opacity: 0.45 }}>
                        {field.help}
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
              {loading ? "REGISTERING..." : "SIGN UP / 登録する"}
            </button>
          </div>
        </form>

        {/* Login CTA */}
        <div
          className="mt-4 rounded-[6px] border p-5 text-center"
          style={{ borderColor: BORDER, background: "transparent" }}
        >
          <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
            ALREADY HAVE AN ACCOUNT?
          </div>
          <p className="mt-2 text-[14px] font-bold">既にアカウントをお持ちの方</p>
          <Link
            href="/login"
            className="mt-4 inline-flex h-12 items-center justify-center rounded-full border px-8 text-[13px] font-black tracking-[0.1em] transition-colors"
            style={{ background: DARK, color: "#FFF8F6", borderColor: BORDER }}
          >
            LOG IN / ログイン
          </Link>
        </div>

        {/* Footer link */}
        <div className="mt-8 text-center">
          <Link
            href="/"
            className="text-[12px] font-bold"
            style={{ color: PINK }}
          >
            ← トップページへ戻る
          </Link>
        </div>
      </div>
    </div>
  );
}
