"use client";

import Link from "next/link";
import { toast } from "@/components/ui/toaster";
import { useCallback, useEffect, useState } from "react";
import { BORDER, INK, PINK, TEXT_SECONDARY } from "@/lib/theme";

type FavoritePromotion = {
  promotionId: string;
  title: string;
  summary: string | null;
  status: string;
  venue: string;
};

export function PlayerFavoritePromotions() {
  const [favorites, setFavorites] = useState<FavoritePromotion[] | null>(null);
  const [removingId, setRemovingId] = useState("");
  const [loadError, setLoadError] = useState(false);

  const loadFavorites = useCallback(async () => {
    setLoadError(false);
    try {
      const response = await fetch("/api/player/favorite-promotions", { cache: "no-store" });
      if (!response.ok) throw new Error("Failed to load favorites");
      const data = await response.json() as { favorites?: FavoritePromotion[] };
      setFavorites(data.favorites ?? []);
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    void loadFavorites();
  }, [loadFavorites]);

  const removeFavorite = async (promotionId: string) => {
    setRemovingId(promotionId);
    try {
      const response = await fetch("/api/player/favorite-promotions", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ promotionId }),
      });
      if (!response.ok) throw new Error("Failed to remove favorite");
      setFavorites((current) => current?.filter((favorite) => favorite.promotionId !== promotionId) ?? []);
    } catch {
      toast("お気に入り解除に失敗しました。もう一度お試しください。", "danger");
    } finally {
      setRemovingId("");
    }
  };

  return (
    <section className="mb-6 rounded-[6px] border p-5" style={{ borderColor: BORDER, background: "transparent" }}>
      <div>
        <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
          FAVORITES
        </p>
        {/* 狭い画面でもリンクが説明文の下へ回り込まないよう、見出しと同じ行に固定する */}
        <div className="mt-1 flex items-center justify-between gap-3">
          <h2 className="min-w-0 text-[20px] font-black">お気に入りの特典</h2>
          <Link href="/player/home" className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap text-[12px] font-black" style={{ color: PINK }}>
            特典を探す
          </Link>
        </div>
        <p className="mt-1 text-[12px] leading-5 opacity-60">
          気になる特典を保存して、あとで申し込めます。
        </p>
      </div>

      {loadError ? (
        <div className="py-6 text-center text-[13px]">
          <p role="alert">お気に入りを取得できませんでした。</p>
          <button type="button" className="mt-2 min-h-11 px-4 font-bold underline" onClick={() => void loadFavorites()}>再試行</button>
        </div>
      ) : !favorites ? (
        <p className="py-6 text-center text-[13px] opacity-70">読み込み中...</p>
      ) : favorites.length === 0 ? (
        <div className="mt-4 rounded-[4px] border px-4 py-6 text-center text-[13px]" style={{ borderColor: BORDER, color: TEXT_SECONDARY }}>
          お気に入りの特典はまだありません
        </div>
      ) : (
        <div className="mt-4 divide-y" style={{ borderColor: BORDER }}>
          {favorites.map((favorite) => (
            <div key={favorite.promotionId} className="flex items-center gap-4 py-4 first:pt-0 last:pb-0">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-black">
                  {favorite.status === "active" ? <Link href={`/promotions/${favorite.promotionId}`}>{favorite.title}</Link> : favorite.title}
                </p>
                {favorite.summary && (
                  <p className="mt-1 line-clamp-2 text-[12px] leading-5 opacity-60">{favorite.summary}</p>
                )}
                <p className="mt-2 text-[10px] font-bold" style={{ color: PINK }}>
                  会場：{favorite.venue}
                </p>
                {favorite.status !== "active" && (
                  <p className="mt-1 text-[10px] font-bold" style={{ color: TEXT_SECONDARY }}>現在非公開</p>
                )}
              </div>
              <button
                type="button"
                className="shrink-0 rounded-full border px-3 py-2 text-[11px] font-black disabled:opacity-45"
                style={{ borderColor: BORDER, color: INK }}
                onClick={() => void removeFavorite(favorite.promotionId)}
                disabled={removingId === favorite.promotionId}
              >
                {removingId === favorite.promotionId ? "解除中..." : "解除"}
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
