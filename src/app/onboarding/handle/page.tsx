"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { zScreenName } from "@/lib/validations/common";
import { setPlayerScreenName } from "@/lib/actions/players";
import { BORDER, INK, PINK, SURFACE_MUTED, headingEn } from "@/lib/theme";

const schema = z.object({ screenName: zScreenName });

export default function OnboardingHandlePage() {
  const router = useRouter();
  const [screenName, setScreenName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    const parsed = schema.safeParse({ screenName });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "ハンドルネームを確認してください");
      return;
    }

    setLoading(true);
    try {
      const formData = new FormData();
      formData.set("screenName", screenName.trim());
      const result = await setPlayerScreenName(formData);
      if (!result.success) {
        setError(result.error);
        return;
      }
      // ハンドルネーム決定後、チュートリアル（オンボーディング）へ
      router.push("/onboarding");
    } catch {
      setError("設定に失敗しました。時間をおいてもう一度お試しください");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-[100dvh]" style={{ background: "var(--canvas)", color: INK }}>
      <div className="mx-auto max-w-[560px] px-4 pt-12 pb-16">
        <span
          className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.18em]"
          style={{ background: SURFACE_MUTED, color: INK }}
        >
          STEP — HANDLE NAME
        </span>
        <h1 className="mt-3" style={{ ...headingEn, color: INK, fontSize: "clamp(32px, 11vw, 52px)" }}>
          YOUR HANDLE.
        </h1>
        <p className="mt-3 text-[14px] leading-7" style={{ color: INK, opacity: 0.72 }}>
          アプリ内で表示されるハンドルネームを決めてください。あとから変更もできます。
        </p>

        <form onSubmit={onSubmit} noValidate className="mt-8">
          <label htmlFor="handle" className="mb-1.5 block">
            <span className="text-[10px] font-black tracking-[0.14em]" style={{ color: error ? "#dc1e32" : PINK }}>
              HANDLE NAME
            </span>
          </label>
          <input
            id="handle"
            type="text"
            value={screenName}
            onChange={(e) => {
              setScreenName(e.target.value);
              if (error) setError("");
            }}
            placeholder="例: taro_poker"
            autoFocus
            maxLength={30}
            className="w-full rounded-[3px] border px-4 py-3 text-[16px] font-bold outline-none transition-colors"
            style={{
              borderColor: error ? "#dc1e32" : "rgba(var(--overlay-rgb),0.12)",
              background: "color-mix(in srgb, var(--surface-3) 60%, transparent)",
              color: INK,
            }}
            aria-invalid={!!error}
            aria-describedby={error ? "handle-error" : undefined}
          />
          {error ? (
            <p id="handle-error" className="mt-2 text-[12px] font-bold" style={{ color: "#dc1e32" }}>
              {error}
            </p>
          ) : (
            <p className="mt-2 text-[12px]" style={{ color: INK, opacity: 0.5 }}>
              2〜30文字で入力してください。
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-6 min-h-12 w-full rounded-full px-6 text-[13px] font-black tracking-[0.06em] transition-all hover:scale-[1.01] focus-visible:outline-none focus-visible:ring-2 disabled:opacity-50"
            style={{ background: "var(--accent-ink)", color: "#000" }}
          >
            {loading ? "設定中..." : "決定してチュートリアルへ →"}
          </button>
        </form>
      </div>
    </div>
  );
}
