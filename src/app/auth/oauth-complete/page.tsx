"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getMyPlayerProfile } from "@/lib/actions/players";
import { INK } from "@/lib/theme";

// Google等のOAuthサインイン直後の中継ページ。
// ハンドルネーム未設定の新規ユーザー → ハンドルネーム設定へ、
// 既存ユーザー → プレイヤーホームへ振り分ける。
export default function OAuthCompletePage() {
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;

    async function route(attempt = 0) {
      try {
        const profile = await getMyPlayerProfile();
        if (cancelled) return;
        if (!profile) {
          // セッションがまだ確立していない可能性 → 少し待って再試行
          if (attempt < 3) {
            setTimeout(() => route(attempt + 1), 500);
            return;
          }
          router.replace("/login");
          return;
        }
        if (!profile.screenName || profile.screenName.trim() === "") {
          router.replace("/onboarding/handle");
        } else {
          router.replace("/player/home");
        }
      } catch {
        if (cancelled) return;
        if (attempt < 3) {
          setTimeout(() => route(attempt + 1), 500);
          return;
        }
        router.replace("/player/home");
      }
    }

    void route();
    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <div
      className="flex min-h-[100dvh] items-center justify-center"
      style={{ background: "#0B0E11", color: INK }}
    >
      <div className="flex flex-col items-center gap-4">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-yellow-400" />
        <p className="text-[13px] font-bold opacity-70">ログイン処理中...</p>
      </div>
    </div>
  );
}
