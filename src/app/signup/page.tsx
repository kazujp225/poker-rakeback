"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { toast } from "@/components/ui/toaster";
import { nanoid } from "nanoid";
import { z } from "zod";
import {
  flatten,
  zAlphaUpper,
  zDateOfBirth,
  zEmail,
  zPassword,
  zScreenName,
} from "@/lib/validations/common";
import { INK, PINK, YELLOW, CREAM, headingEn } from "@/lib/theme";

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
  { key: "password", label: "パスワード", labelEn: "PASSWORD", type: "password", placeholder: "（モックなので適当でOK）" },
];

export default function SignupPage() {
  const router = useRouter();
  const { state, signInAs, setState } = useMockStore();

  const [values, setValues] = useState({ email: "", realName: "", dateOfBirth: "", screenName: "", password: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [focusedField, setFocusedField] = useState<string | null>(null);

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

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = signupSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(flatten(parsed.error));
      return;
    }
    // Check for duplicate email
    const existingEmail = state.players.find((p) => p.email === values.email);
    if (existingEmail) {
      setErrors({ email: "このメールアドレスは既に登録されています" });
      return;
    }
    setErrors({});

    const id = `p-${nanoid(8)}`;
    setState((prev) => ({
      ...prev,
      players: [
        ...prev.players,
        {
          id,
          email: values.email,
          realNameAlpha: values.realName,
          dateOfBirth: values.dateOfBirth,
          screenName: values.screenName.trim(),
          status: "active",
          registrationStage: "tier1",
          createdAt: new Date().toISOString(),
        },
      ],
    }));
    signInAs({ role: "player", playerId: id });
    toast("登録しました（①仮登録）", "success");
    router.push("/player/home");
  }

  return (
    <div className="min-h-screen" style={{ background: "#fffdf7", color: INK }}>
      {/* Header */}
      <header className="border-b" style={{ borderColor: INK, background: "rgba(255,253,247,0.92)", backdropFilter: "blur(14px)" }}>
        <div className="mx-auto flex h-14 max-w-[560px] items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="relative block h-8 w-8 rounded-full border" style={{ borderColor: INK, background: YELLOW }}>
              <span className="ants-bob absolute inset-0 block">
                <Image src="/monkey/monkey-01.png" alt="" fill unoptimized className="object-contain p-0.5" />
              </span>
            </span>
            <div>
              <div className="text-[9px] font-black tracking-[0.18em]" style={{ color: PINK }}>POKER BANANA</div>
              <div style={{ ...headingEn, color: INK, fontSize: 18 }}>signup.</div>
            </div>
          </Link>
          <Link
            href="/login"
            className="rounded-full border px-4 py-1.5 text-[11px] font-black tracking-[0.1em]"
            style={{ borderColor: INK, color: INK }}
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
            style={{ background: YELLOW, color: INK }}
          >
            STEP ① — SIGN UP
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
          {["① 仮登録", "② プロモ申込", "③ カード登録"].map((step, i) => (
            <div key={step} className="flex items-center gap-2">
              {i > 0 && <div className="h-px w-4" style={{ background: "rgba(36,25,22,0.18)" }} />}
              <span
                className="inline-block rounded-full px-2.5 py-1 text-[10px] font-black tracking-[0.06em]"
                style={{
                  background: i === 0 ? INK : "transparent",
                  color: i === 0 ? "#fff" : "rgba(36,25,22,0.35)",
                  border: `1px solid ${i === 0 ? INK : "rgba(36,25,22,0.18)"}`,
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
            className="overflow-hidden rounded-[24px] border"
            style={{ borderColor: INK, background: "#fff" }}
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
              <span className="ants-bob relative block h-[40px] w-[40px]">
                <Image src="/monkey/monkey-02.png" alt="" fill unoptimized className="object-contain" />
              </span>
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
                      className="w-full rounded-[14px] border px-4 py-3 text-[15px] font-bold outline-none transition-colors"
                      style={{
                        borderColor: hasError ? "#dc1e32" : isFocused ? PINK : "rgba(36,25,22,0.18)",
                        background: hasError ? "rgba(220,30,50,0.03)" : isFocused ? "rgba(228,0,127,0.02)" : "rgba(255,253,247,0.6)",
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

          {/* Submit */}
          <button
            type="submit"
            className="mt-5 flex h-14 w-full items-center justify-center rounded-full border text-[14px] font-black tracking-[0.12em] transition-colors"
            style={{ background: PINK, color: "#fff", borderColor: INK }}
          >
            SIGN UP / 登録する
          </button>
        </form>

        {/* Monkey */}
        <div className="mt-6 flex items-center justify-center">
          <span className="ants-bob relative block h-[56px] w-[56px]">
            <Image src="/monkey/monkey-04.png" alt="" fill unoptimized className="object-contain" />
          </span>
        </div>

        {/* Login CTA */}
        <div
          className="mt-4 rounded-[24px] border p-5 text-center"
          style={{ borderColor: INK, background: CREAM }}
        >
          <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
            ALREADY HAVE AN ACCOUNT?
          </div>
          <p className="mt-2 text-[14px] font-bold">既にアカウントをお持ちの方</p>
          <Link
            href="/login"
            className="mt-4 inline-flex h-12 items-center justify-center rounded-full border px-8 text-[13px] font-black tracking-[0.1em] transition-colors"
            style={{ background: INK, color: "#fff", borderColor: INK }}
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
