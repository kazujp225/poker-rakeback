"use client";

import { useEffect } from "react";

export function GlobalErrorListener() {
  useEffect(() => {
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reasonStr = String(event.reason?.message || event.reason || "");
      // NextAuth の ClientFetchError (未ログイン時のセッション確認等) は正常なため無視
      if (reasonStr.includes("autherror") || reasonStr.includes("ClientFetchError")) {
        event.preventDefault();
        return;
      }

      // Next.js の Server Action ID 不一致 (デプロイ後の古いキャッシュエラー) を検知
      if (
        reasonStr.includes("was not found on the server") ||
        reasonStr.includes("UnrecognizedActionError") ||
        reasonStr.includes("fetchServerAction")
      ) {
        console.warn("Server Action の更新を検知しました。最新バージョンを読み込みます...");
        event.preventDefault();
        // 無限リロードを防ぎつつ、最新のJSビルドを取得するため1度だけリロード
        const lastReload = sessionStorage.getItem("last_action_reload");
        const now = Date.now();
        if (!lastReload || now - Number(lastReload) > 10_000) {
          sessionStorage.setItem("last_action_reload", String(now));
          window.location.reload();
        }
      }
    };

    window.addEventListener("unhandledrejection", handleUnhandledRejection);
    return () => {
      window.removeEventListener("unhandledrejection", handleUnhandledRejection);
    };
  }, []);

  return null;
}
