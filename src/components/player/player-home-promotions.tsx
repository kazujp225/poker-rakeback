"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { useMockStore } from "@/lib/mock-store/provider";
import type { Promotion } from "@/lib/mock-store/types";
import { BORDER, INK, PINK, SURFACE_MUTED, headingEn } from "@/lib/theme";

const SECTION_COPY = [
  {
    id: "topics",
    title: "トピックス",
    eyebrow: "TOPICS",
    body: "注目のプロモーションやニュースをご紹介しています。",
    label: "トピックス",
  },
  {
    id: "campaign",
    title: "キャンペーン",
    eyebrow: "CAMPAIGN",
    body: "SNSキャンペーンや登録促進企画をまとめています。",
    label: "イベント",
  },
  {
    id: "event",
    title: "イベント",
    eyebrow: "EVENT",
    body: "提携店舗やイベント情報をご紹介しています。",
    label: "トピックス",
  },
  {
    id: "more",
    title: "その他",
    eyebrow: "MORE",
    body: "公開中のプロモーション情報をまとめています。",
    label: "イベント",
  },
] as const;

function formatDate(value: string | undefined) {
  return value ? value.slice(0, 10).replace(/-/g, ".") : "";
}

function contentHref(item: Promotion) {
  return `/promotions/${item.id}`;
}

function promotionVenue(item: Promotion) {
  if (item.kind !== "promo") return "";
  if (item.targetAllRooms) return "全店舗";
  if (item.rooms) return item.rooms;
  if (item.targetRooms?.length) {
    return item.targetRooms
      .map((room) => `${room.name}（${room.countryName}）`)
      .join("、");
  }
  if (item.targetAllRooms === false) return "会場未設定";
  return "全店舗";
}

function normalizePublishedItem(item: Promotion): Promotion {
  return {
    ...item,
    imageKey: item.imageKey ?? undefined,
    sponsorName: item.sponsorName ?? undefined,
    summary: item.summary ?? undefined,
    body: item.body ?? undefined,
  };
}

function ContentImage({
  src,
  alt,
  sizes,
  fallback,
  priority = false,
}: {
  src: string;
  alt: string;
  sizes: string;
  fallback: string;
  priority?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed) {
    return (
      <div
        className="flex h-full items-center justify-center px-6 text-center"
        style={{ background: "#181C22", color: SURFACE_MUTED }}
      >
        <span className="max-w-full break-words text-[18px] font-black leading-7">{fallback}</span>
      </div>
    );
  }

  return (
    <Image
      src={src}
      alt={alt}
      fill
      priority={priority}
      sizes={sizes}
      className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
      onError={() => setFailed(true)}
    />
  );
}

function PromotionCard({
  promotion,
  label,
  openLabel,
  isFavorite,
  canFavorite,
  favoritePending,
  onToggleFavorite,
}: {
  promotion: Promotion;
  label: string;
  openLabel: string;
  isFavorite: boolean;
  canFavorite: boolean;
  favoritePending: boolean;
  onToggleFavorite: (promotionId: string) => void;
}) {
  return (
    <article
      className="overflow-hidden rounded-[6px] border transition-colors hover:bg-white/[0.03]"
      style={{ borderColor: "rgba(255,255,255,0.09)", color: INK }}
    >
      <Link href={contentHref(promotion)} className="group block">
        {promotion.imageKey && (
          <div className="relative aspect-[16/9] overflow-hidden">
            <ContentImage
              src={promotion.imageKey}
              alt={promotion.title}
              sizes="(max-width: 640px) 100vw, 560px"
              fallback={promotion.title}
            />
          </div>
        )}
        <div className="p-4">
          <div className="flex items-center justify-between gap-3">
            <span
              className="rounded-full px-2.5 py-1 text-[9px] font-black tracking-[0.12em]"
              style={{ background: PINK, color: "#FFF8F6" }}
            >
              {label}
            </span>
            {promotion.displayStart && (
              <span className="text-[10px] tabular-nums opacity-45">
                {formatDate(promotion.displayStart)}
              </span>
            )}
          </div>
          <h3 className="mt-3 text-[16px] font-black leading-6">{promotion.title}</h3>
          {promotion.summary && (
            <p className="mt-1.5 text-[12px] leading-5 opacity-65">{promotion.summary}</p>
          )}
          <p className="mt-2 text-[11px] font-bold leading-5" style={{ color: PINK }}>
            会場：{promotionVenue(promotion)}
          </p>
          <div className="mt-3 text-right text-[11px] font-black" style={{ color: PINK }}>
            {openLabel} &rarr;
          </div>
        </div>
      </Link>
      {canFavorite && (
        <div className="border-t px-4 py-3" style={{ borderColor: BORDER }}>
          <button
            type="button"
            className="w-full rounded-full border px-4 py-2 text-[11px] font-black transition-opacity hover:opacity-75 disabled:opacity-45"
            style={{
              borderColor: isFavorite ? PINK : "rgba(255,255,255,0.2)",
              background: isFavorite ? `${PINK}1C` : "transparent",
              color: isFavorite ? PINK : INK,
            }}
            onClick={() => onToggleFavorite(promotion.id)}
            disabled={favoritePending}
            aria-pressed={isFavorite}
          >
            {favoritePending
              ? "更新中..."
              : isFavorite
                ? "お気に入り済み・解除する"
                : "お気に入りに追加"}
          </button>
        </div>
      )}
    </article>
  );
}

function AdvertisementCard({
  advertisement,
  openLabel,
  compact = false,
}: {
  advertisement: Promotion;
  openLabel: string;
  compact?: boolean;
}) {
  return (
    <Link
      href={contentHref(advertisement)}
      className="group block overflow-hidden rounded-[6px] border transition-colors hover:bg-white/[0.03]"
      style={{ borderColor: "rgba(255,255,255,0.1)", color: INK }}
    >
      {advertisement.imageKey ? (
        <div className={`relative overflow-hidden ${compact ? "aspect-[16/7]" : "aspect-[2/1]"}`}>
          <ContentImage
            src={advertisement.imageKey}
            alt={advertisement.title}
            sizes="(max-width: 640px) 100vw, 560px"
            fallback={advertisement.sponsorName || advertisement.title}
          />
        </div>
      ) : (
        <div
          className={`flex items-center justify-center border-b px-5 ${compact ? "h-20" : "h-28"}`}
          style={{ borderColor: "rgba(255,255,255,0.08)", background: "#181C22" }}
        >
          <span
            className="max-w-full break-words text-center text-[22px]"
            style={{ ...headingEn, color: SURFACE_MUTED }}
          >
            {advertisement.sponsorName || "ADVERTISEMENT"}
          </span>
        </div>
      )}
      <div className="p-4">
        <div className="flex items-center justify-between gap-3">
          <span
            className="rounded-full border px-2.5 py-1 text-[9px] font-black tracking-[0.14em]"
            style={{ borderColor: "rgba(255,255,255,0.16)", color: INK }}
          >
            広告
          </span>
          {advertisement.displayStart && (
            <span className="text-[10px] tabular-nums opacity-45">
              {formatDate(advertisement.displayStart)}
            </span>
          )}
        </div>
        <h3 className="mt-3 text-[15px] font-black leading-6">{advertisement.title}</h3>
        {advertisement.summary && (
          <p className="mt-1 text-[12px] leading-5 opacity-65">{advertisement.summary}</p>
        )}
        <div className="mt-3 text-right text-[11px] font-black" style={{ color: PINK }}>
          {openLabel} &rarr;
        </div>
      </div>
    </Link>
  );
}

export function PlayerHomePromotions() {
  const { state } = useMockStore();
  const { locale } = useI18n();
  const [publishedItems, setPublishedItems] = useState<Promotion[] | null>(null);
  const [favoritePromotionIds, setFavoritePromotionIds] = useState<string[]>([]);
  const [appliedPromotionIds, setAppliedPromotionIds] = useState<string[]>([]);
  const [favoritePendingId, setFavoritePendingId] = useState("");
  const playerId = state.auth.role === "player" ? state.auth.playerId : "";

  useEffect(() => {
    const controller = new AbortController();

    fetch("/api/content/published", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error("Failed to fetch published content");
        return response.json();
      })
      .then((items: Promotion[]) => {
        setPublishedItems(Array.isArray(items) ? items.map(normalizePublishedItem) : []);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setPublishedItems([]);
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!playerId) {
      setFavoritePromotionIds([]);
      setAppliedPromotionIds([]);
      return;
    }

    const controller = new AbortController();
    fetch("/api/player/favorite-promotions", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error("Failed to fetch favorites");
        return response.json();
      })
      .then((data: { promotionIds?: string[]; appliedPromotionIds?: string[] }) => {
        setFavoritePromotionIds(data.promotionIds ?? []);
        setAppliedPromotionIds(data.appliedPromotionIds ?? []);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setFavoritePromotionIds([]);
        setAppliedPromotionIds([]);
      });

    return () => controller.abort();
  }, [playerId]);

  const activeContent = useMemo(() => {
    const fetched = publishedItems ?? [];
    if (fetched.length === 0) {
      // DBにデータがない場合はモックのプロモーションアイテムを全て表示
      return state.promotions;
    }
    const publishedIds = new Set(fetched.map((item) => item.id));
    const fallback = state.promotions.filter(
      (item) => item.status === "active" && !publishedIds.has(item.id),
    );

    return [...fetched, ...fallback].sort(
      (a, b) => (a.sortOrder ?? Number.MAX_SAFE_INTEGER) - (b.sortOrder ?? Number.MAX_SAFE_INTEGER),
    );
  }, [publishedItems, state.promotions]);

  const promotions = activeContent.filter((item) => item.kind === "promo");
  const advertisements = activeContent.filter((item) => item.kind === "ad");
  const favoriteIdSet = useMemo(() => new Set(favoritePromotionIds), [favoritePromotionIds]);
  const appliedIdSet = useMemo(() => new Set(appliedPromotionIds), [appliedPromotionIds]);
  const heroPromotion =
    promotions.find((item) => item.placement === "top_hero") ?? promotions[0];
  const promotionGroups = Array.from(
    { length: Math.ceil(promotions.length / 2) },
    (_, index) => promotions.slice(index * 2, index * 2 + 2),
  );
  const openLabel =
    locale === "en"
      ? "OPEN"
      : locale === "zh"
        ? "打开"
        : locale === "hk"
          ? "開啟"
          : locale === "ko"
            ? "열기"
            : "開く";

  const toggleFavorite = async (promotionId: string) => {
    if (!playerId || favoritePendingId) return;
    const isFavorite = favoriteIdSet.has(promotionId);
    setFavoritePendingId(promotionId);
    try {
      const response = await fetch("/api/player/favorite-promotions", {
        method: isFavorite ? "DELETE" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ promotionId }),
      });
      if (!response.ok) throw new Error("Failed to update favorite");
      setFavoritePromotionIds((current) =>
        isFavorite
          ? current.filter((id) => id !== promotionId)
          : [...current, promotionId],
      );
    } finally {
      setFavoritePendingId("");
    }
  };

  if (activeContent.length === 0) {
    return (
      <section className="mb-8 border-y px-5 py-10 text-center" style={{ borderColor: BORDER }}>
        <p className="text-[13px] font-bold opacity-60">現在公開中のコンテンツはありません。</p>
      </section>
    );
  }

  return (
    <div className="mb-8">
      <section
        className="-mx-4 overflow-hidden border-y"
        style={{ borderColor: "rgba(255,255,255,0.1)", background: "#101318" }}
        aria-labelledby="player-home-key-visual"
      >
        {heroPromotion?.imageKey && (
          <Link href={contentHref(heroPromotion)} className="block">
            <div className="relative aspect-[16/9] overflow-hidden">
              <ContentImage
                src={heroPromotion.imageKey}
                alt={heroPromotion.title}
                priority
                sizes="(max-width: 640px) 100vw, 640px"
                fallback={heroPromotion.title}
              />
              <span
                className="absolute left-4 top-4 rounded-full border px-3 py-1.5 text-[9px] font-black tracking-[0.14em]"
                style={{ borderColor: "rgba(255,255,255,0.32)", background: "rgba(11,14,17,0.86)", color: INK }}
              >
                キービジュアル
              </span>
            </div>
          </Link>
        )}
        <div className="px-5 py-6">
          {!heroPromotion?.imageKey && (
            <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
              キービジュアル
            </p>
          )}
          <h1
            id="player-home-key-visual"
            className="text-[38px] sm:text-[44px]"
            style={{ ...headingEn, color: INK }}
          >
            プレイ
            <br />
            獲得
          </h1>
          {heroPromotion && (
            <Link
              href={contentHref(heroPromotion)}
              className="mt-3 flex items-center justify-between gap-4"
              style={{ color: INK }}
            >
              <div className="min-w-0">
                <p className="text-[14px] font-black leading-6">{heroPromotion.title}</p>
                <p className="mt-1 text-[11px] font-bold leading-5" style={{ color: PINK }}>
                  会場：{promotionVenue(heroPromotion)}
                </p>
              </div>
              <span className="shrink-0 text-[15px]" style={{ color: PINK }} aria-hidden="true">
                &rarr;
              </span>
            </Link>
          )}
        </div>
      </section>

      <section className="py-8" aria-labelledby="sponsor-ads-title">
        <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
          AD SPACE
        </p>
        <div className="mt-1 flex items-end justify-between gap-4">
          <h2 id="sponsor-ads-title" className="text-[22px] font-black">
            スポンサー広告枠
          </h2>
          <span className="text-[11px] font-bold opacity-40">{advertisements.length} ADS</span>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {advertisements.slice(0, 2).map((advertisement) => (
            <AdvertisementCard
              key={`sponsor-${advertisement.id}`}
              advertisement={advertisement}
              openLabel={openLabel}
              compact
            />
          ))}
          {advertisements.length === 0 && (
            <div
              className="flex min-h-28 items-center justify-center rounded-[6px] border text-[13px] font-black opacity-50 sm:col-span-2"
              style={{ borderColor: BORDER }}
            >
              広告枠
            </div>
          )}
        </div>
      </section>

      {heroPromotion && (
        <section className="border-y py-7" style={{ borderColor: "rgba(255,255,255,0.08)" }}>
          <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
            注目
          </p>
          <div className="mt-3">
            <PromotionCard
              promotion={heroPromotion}
              label="注目"
              openLabel={openLabel}
              isFavorite={favoriteIdSet.has(heroPromotion.id)}
              canFavorite={Boolean(playerId) && !appliedIdSet.has(heroPromotion.id)}
              favoritePending={favoritePendingId === heroPromotion.id}
              onToggleFavorite={toggleFavorite}
            />
          </div>
        </section>
      )}

      {promotionGroups.map((group, index) => {
        const copy = SECTION_COPY[index % SECTION_COPY.length];
        const advertisement = advertisements[index];

        return (
          <div key={`${copy.id}-${index}`}>
            <section id={copy.id} className="py-9">
              <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
                {copy.eyebrow}
              </p>
              <h2 className="mt-2 text-[30px] font-black leading-tight">{copy.title}</h2>
              <p className="mt-2 text-[13px] leading-6 opacity-65">{copy.body}</p>
              <div className="mt-5 grid gap-4">
                {group.map((promotion) => (
                  <PromotionCard
                    key={promotion.id}
                    promotion={promotion}
                    label={copy.label}
                    openLabel={openLabel}
                    isFavorite={favoriteIdSet.has(promotion.id)}
                    canFavorite={Boolean(playerId) && !appliedIdSet.has(promotion.id)}
                    favoritePending={favoritePendingId === promotion.id}
                    onToggleFavorite={toggleFavorite}
                  />
                ))}
              </div>
            </section>

            {advertisement && (
              <section className="border-y py-6" style={{ borderColor: "rgba(255,255,255,0.08)" }}>
                <AdvertisementCard advertisement={advertisement} openLabel={openLabel} />
              </section>
            )}
          </div>
        );
      })}

      {advertisements.slice(promotionGroups.length).map((advertisement) => (
        <section
          key={`remaining-${advertisement.id}`}
          className="border-b py-6"
          style={{ borderColor: "rgba(255,255,255,0.08)" }}
        >
          <AdvertisementCard advertisement={advertisement} openLabel={openLabel} />
        </section>
      ))}
    </div>
  );
}
