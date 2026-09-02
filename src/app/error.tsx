"use client";

import { useEffect } from "react";
import { PINK, INK, BORDER, ACCENT } from "@/lib/theme";

export default function GlobalErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Server Action ID 不一致エラーなら自動リロードで最新のビルドを取得
    if (
      error.message?.includes("was not found on the server") ||
      error.message?.includes("UnrecognizedActionError") ||
      error.message?.includes("Failed to fetch")
    ) {
      const lastReload = sessionStorage.getItem("last_action_reload");
      const now = Date.now();
      if (!lastReload || now - Number(lastReload) > 10_000) {
        sessionStorage.setItem("last_action_reload", String(now));
        window.location.reload();
      }
    }
  }, [error]);

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-[color:var(--canvas)] text-[color:var(--ink-1)]">
      <div className="max-w-md w-full rounded-2xl border p-6 text-center space-y-4 shadow-xl" style={{ borderColor: BORDER, background: "color-mix(in srgb, var(--surface-2) 90%, transparent)" }}>
        <div className="text-3xl">⚠️</div>
        <h2 className="text-lg font-black text-[color:var(--ink)]">最新バージョンの読み込みが必要です</h2>
        <p className="text-xs text-[color:var(--ink-3)] leading-relaxed">
          システムの更新が行われました。最新の環境を反映するため、画面を更新してください。
        </p>
        <div className="flex gap-3 pt-2">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="flex-1 rounded-full py-2.5 text-xs font-black text-black transition-transform hover:scale-105"
            style={{ background: ACCENT }}
          >
            ページを更新する
          </button>
          <button
            type="button"
            onClick={() => reset()}
            className="rounded-full border px-4 py-2.5 text-xs font-bold text-[color:var(--ink-2)] hover:bg-[color:rgba(var(--overlay-rgb),0.05)]"
            style={{ borderColor: BORDER }}
          >
            再試行
          </button>
        </div>
      </div>
    </div>
  );
}
