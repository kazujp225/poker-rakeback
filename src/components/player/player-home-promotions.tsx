"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { publicImageUrl } from "@/lib/storage/public-image-url";
import Link from "next/link";
import { PlayerRoomScroller } from "@/components/player/player-room-scroller";
import { toast } from "@/components/ui/toaster";
import { useI18n } from "@/lib/i18n";
import { useMockStore } from "@/lib/mock-store/provider";
import type { Promotion } from "@/lib/mock-store/types";
import {
  BORDER,
  INK,
  PINK,
  ACCENT,
  DARK,
  TEXT_SECONDARY,
  headingEn,
} from "@/lib/theme";

// プレイヤーホームの表示枠は管理者が編集・追加できるマスタ（/api/content/sections）。
// hero(最上部)は別枠として上部に出すため、名前付きセクションからは除外する。
type HomeSection = {
  key: string;
  label: string;
  eyebrow: string | null;
  sortOrder: number;
};

const HERO_SECTION_KEY = "top_hero";
const FALLBACK_SECTION_KEY = "other";

// マスタが取れないとき（未マイグレーション・通信失敗）でも従来通り表示するための既定値。
const FALLBACK_SECTIONS: HomeSection[] = [
  {
    key: "top_hero",
    label: "最上部（ヒーロー）",
    eyebrow: "KEY VISUAL",
    sortOrder: 0,
  },
  {
    key: "sponsor",
    label: "スポンサー広告枠",
    eyebrow: "AD SPACE",
    sortOrder: 1,
  },
  { key: "topics", label: "トピックス", eyebrow: "TOPICS", sortOrder: 2 },
  { key: "event", label: "イベント", eyebrow: "EVENT", sortOrder: 3 },
  { key: "other", label: "その他", eyebrow: "MORE", sortOrder: 4 },
];

// placement の正規化。旧値 inline / 削除済みの枠 / 未設定は「その他(other)」に寄せる。
function normalizePlacement(sections: HomeSection[], value?: string) {
  if (value && sections.some((section) => section.key === value)) return value;
  return FALLBACK_SECTION_KEY;
}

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
        style={{ background: "var(--surface-1)", color: TEXT_SECONDARY }}
      >
        <span className="max-w-full break-words text-[18px] font-black leading-7">
          {fallback}
        </span>
      </div>
    );
  }

  return (
    <Image
      src={publicImageUrl(src, priority ? 1600 : 960)}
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
      className="overflow-hidden rounded-[6px] border transition-colors duration-200 hover:bg-[color:rgba(var(--overlay-rgb),0.04)]"
      style={{ borderColor: "rgba(var(--overlay-rgb),0.09)", color: INK }}
    >
      <Link href={contentHref(promotion)} className="group block">
        {promotion.imageKey && (
          <div className="relative aspect-[16/9] overflow-hidden">
            <ContentImage
              src={promotion.imageKey}
              alt={promotion.title}
              sizes="(min-width: 1280px) 360px, (min-width: 768px) 50vw, 100vw"
              fallback={promotion.title}
            />
          </div>
        )}
        <div className="p-4">
          <div className="flex items-center justify-between gap-3">
            <span
              className="rounded-full px-2.5 py-1 text-[9px] font-black tracking-[0.12em]"
              style={{ background: ACCENT, color: DARK }}
            >
              {label}
            </span>
            {promotion.displayStart && (
              <span className="text-[10px] tabular-nums opacity-45">
                {formatDate(promotion.displayStart)}
              </span>
            )}
          </div>
          <h3 className="mt-3 text-[16px] font-black leading-6">
            {promotion.title}
          </h3>
          {promotion.summary && (
            <p className="mt-1.5 text-[12px] leading-5 opacity-65">
              {promotion.summary}
            </p>
          )}
          <p
            className="mt-2 text-[11px] font-bold leading-5"
            style={{ color: PINK }}
          >
            会場：{promotionVenue(promotion)}
          </p>
          <div
            className="mt-3 text-right text-[11px] font-black"
            style={{ color: PINK }}
          >
            {openLabel}
          </div>
        </div>
      </Link>
      {canFavorite && promotion.kind === "promo" && (
        <div className="border-t px-4 py-3" style={{ borderColor: BORDER }}>
          <button
            type="button"
            className="w-full rounded-full border px-4 py-2 text-[11px] font-black transition-opacity hover:opacity-75 disabled:opacity-45"
            style={{
              borderColor: isFavorite
                ? ACCENT
                : "rgba(var(--overlay-rgb),0.2)",
              background: isFavorite
                ? `color-mix(in srgb, var(--accent) 11%, transparent)`
                : "transparent",
              color: isFavorite ? PINK : INK,
            }}
            onClick={() => onToggleFavorite(promotion.id)}
            disabled={favoritePending}
            aria-pressed={isFavorite}
            aria-label={
              isFavorite ? "お気に入りから解除" : "お気に入りに追加"
            }
          >
            {favoritePending
              ? "更新中..."
              : isFavorite
                ? "追加済み"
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
      className="group block overflow-hidden rounded-[6px] border transition-colors duration-200 hover:bg-[color:rgba(var(--overlay-rgb),0.04)]"
      style={{ borderColor: "rgba(var(--overlay-rgb),0.1)", color: INK }}
    >
      {advertisement.imageKey ? (
        <div
          className={`relative overflow-hidden ${compact ? "aspect-[16/7]" : "aspect-[2/1]"}`}
        >
          <ContentImage
            src={advertisement.imageKey}
            alt={advertisement.title}
            sizes="(min-width: 1280px) 360px, (min-width: 640px) 50vw, 100vw"
            fallback={advertisement.sponsorName || advertisement.title}
          />
        </div>
      ) : (
        <div
          className={`flex items-center justify-center border-b px-5 ${compact ? "h-20" : "h-28"}`}
          style={{
            borderColor: "rgba(var(--overlay-rgb),0.08)",
            background: "var(--surface-3)",
          }}
        >
          <span
            className="max-w-full break-words text-center text-[22px]"
            style={{ ...headingEn, color: INK, opacity: 0.7 }}
          >
            {advertisement.sponsorName || "ADVERTISEMENT"}
          </span>
        </div>
      )}
      <div className="p-4">
        <div className="flex items-center justify-between gap-3">
          <span
            className="rounded-full px-2.5 py-1 text-[9px] font-black tracking-[0.14em]"
            style={{ background: ACCENT, color: DARK }}
          >
            広告
          </span>
          {advertisement.displayStart && (
            <span className="text-[10px] tabular-nums opacity-45">
              {formatDate(advertisement.displayStart)}
            </span>
          )}
        </div>
        <h3 className="mt-3 text-[15px] font-black leading-6">
          {advertisement.title}
        </h3>
        {advertisement.summary && (
          <p className="mt-1 text-[12px] leading-5 opacity-65">
            {advertisement.summary}
          </p>
        )}
        <div
          className="mt-3 text-right text-[11px] font-black"
          style={{ color: PINK }}
        >
          {openLabel}
        </div>
      </div>
    </Link>
  );
}

export function PlayerHomePromotions() {
  const { state } = useMockStore();
  const { locale } = useI18n();
  const [publishedItems, setPublishedItems] = useState<Promotion[] | null>(
    null,
  );
  const [sections, setSections] = useState<HomeSection[]>(FALLBACK_SECTIONS);
  const [favoritePromotionIds, setFavoritePromotionIds] = useState<string[]>(
    [],
  );
  const [appliedPromotionIds, setAppliedPromotionIds] = useState<string[]>([]);
  const [favoritePendingId, setFavoritePendingId] = useState("");
  const playerId =
    state.auth.role === "player" ? state.auth.playerId : "";

  useEffect(() => {
    const controller = new AbortController();

    fetch("/api/content/published", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok)
          throw new Error("Failed to fetch published content");
        return response.json();
      })
      .then((items: Promotion[]) => {
        setPublishedItems(
          Array.isArray(items) ? items.map(normalizePublishedItem) : [],
        );
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError")
          return;
        setPublishedItems([]);
      });

    return () => controller.abort();
  }, []);

  // 表示枠（名称・並び順・追加された枠）を取得する
  useEffect(() => {
    const controller = new AbortController();

    fetch("/api/content/sections", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok)
          throw new Error("Failed to fetch content sections");
        return response.json();
      })
      .then((rows: HomeSection[]) => {
        if (Array.isArray(rows) && rows.length > 0) setSections(rows);
      })
      .catch(() => {
        // 取得できなければ既定の枠のまま表示する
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
      .then(
        (data: {
          promotionIds?: string[];
          appliedPromotionIds?: string[];
        }) => {
          setFavoritePromotionIds(data.promotionIds ?? []);
          setAppliedPromotionIds(data.appliedPromotionIds ?? []);
        },
      )
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError")
          return;
        setFavoritePromotionIds([]);
        setAppliedPromotionIds([]);
      });

    return () => controller.abort();
  }, [playerId]);

  // 表示するのは公開済みの実データ(DB)だけにする。
  // モックストアのシード特典を混ぜると、本番で「マニラ春キャンペーン 2026」等の
  // 架空の特典が実コンテンツとして並び、開いても申し込めない行き止まりになる。
  // 取得失敗時も同様で、ダミーを出すと障害が「特典が出ている」ように見えてしまう。
  const activeContent = useMemo(() => {
    const fetched = publishedItems ?? [];
    return [...fetched].sort(
      (a, b) =>
        (a.sortOrder ?? Number.MAX_SAFE_INTEGER) -
        (b.sortOrder ?? Number.MAX_SAFE_INTEGER),
    );
  }, [publishedItems]);

  const favoriteIdSet = useMemo(
    () => new Set(favoritePromotionIds),
    [favoritePromotionIds],
  );
  const appliedIdSet = useMemo(
    () => new Set(appliedPromotionIds),
    [appliedPromotionIds],
  );

  // 表示枠(placement)ごとにコンテンツを振り分ける。
  const itemsBySlot = useMemo(() => {
    const buckets: Record<string, Promotion[]> = {};
    for (const section of sections) buckets[section.key] = [];
    buckets[FALLBACK_SECTION_KEY] ??= [];
    for (const item of activeContent) {
      buckets[normalizePlacement(sections, item.placement)].push(item);
    }
    return buckets;
  }, [activeContent, sections]);

  // hero 以外を並び順どおりに表示する
  const namedSections = useMemo(
    () => sections.filter((section) => section.key !== HERO_SECTION_KEY),
    [sections],
  );

  const heroPromotion = itemsBySlot[HERO_SECTION_KEY]?.[0];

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
      const result = (await response.json().catch(() => null)) as {
        favorited?: boolean;
        error?: string;
      } | null;
      if (!response.ok) {
        toast(
          result?.error ?? "お気に入りを更新できませんでした",
          "danger",
        );
        return;
      }
      const favorited = result?.favorited ?? !isFavorite;
      setFavoritePromotionIds((current) =>
        favorited
          ? current.includes(promotionId)
            ? current
            : [...current, promotionId]
          : current.filter((id) => id !== promotionId),
      );
      toast(
        favorited
          ? "お気に入りに追加しました"
          : "お気に入りから解除しました",
        "success",
      );
    } catch {
      toast("お気に入りを更新できませんでした", "danger");
    } finally {
      setFavoritePendingId("");
    }
  };

  if (activeContent.length === 0) {
    return (
      <section
        className="mb-8 border-y px-5 py-10 text-center"
        style={{ borderColor: BORDER }}
      >
        <p className="text-[13px] font-bold opacity-60">
          現在公開中のコンテンツはありません。
        </p>
      </section>
    );
  }

  return (
    <div className="mb-8">
      {/* ── Hero Section ── */}
      {heroPromotion && (
        <section className="pb-10" aria-labelledby="featured-promo-heading">
          <div className="grid gap-6 lg:grid-cols-[3fr_2fr] lg:items-center">
            {/* Image */}
            <Link
              href={contentHref(heroPromotion)}
              className="group block overflow-hidden rounded-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]"
            >
              <div className="relative aspect-[16/9] max-h-[280px] overflow-hidden rounded-[3px] lg:max-h-[400px]">
                <ContentImage
                  src={heroPromotion.imageKey ?? ""}
                  alt={heroPromotion.title}
                  priority
                  sizes="(min-width: 1024px) 60vw, 100vw"
                  fallback={heroPromotion.title}
                />
              </div>
            </Link>
            {/* Info */}
            <div className="flex flex-col gap-3">
              <span
                className="text-[11px] font-black uppercase tracking-widest"
                style={{ color: ACCENT }}
              >
                FEATURED
              </span>
              <h2
                id="featured-promo-heading"
                className="text-[clamp(22px,3vw,28px)] font-bold leading-[1.35]"
                style={{ color: INK }}
              >
                {heroPromotion.title}
              </h2>
              {heroPromotion.summary && (
                <p
                  className="text-[14px] leading-[1.75]"
                  style={{ color: TEXT_SECONDARY }}
                >
                  {heroPromotion.summary}
                </p>
              )}
              {heroPromotion.kind === "promo" && (
                <p
                  className="text-[12px] font-bold"
                  style={{ color: PINK }}
                >
                  会場：{promotionVenue(heroPromotion)}
                </p>
              )}
              {heroPromotion.displayStart && (
                <span
                  className="text-[12px] tabular-nums"
                  style={{ color: TEXT_SECONDARY, opacity: 0.6 }}
                >
                  {formatDate(heroPromotion.displayStart)}
                </span>
              )}
              <Link
                href={contentHref(heroPromotion)}
                className="mt-1 inline-flex items-center gap-2 text-[13px] font-bold transition-opacity duration-200 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]"
                style={{ color: ACCENT }}
              >
                詳しく見る
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* ── Named Sections ── */}
      {namedSections.map((section) => {
        const items = itemsBySlot[section.key] ?? [];
        const isSponsor = section.key === "sponsor";

        const sectionEl =
          items.length === 0 ? null : (
            <section
              id={
                section.key === FALLBACK_SECTION_KEY ? "more" : section.key
              }
              className="border-t py-10"
              style={{ borderColor: "rgba(var(--overlay-rgb),0.08)" }}
            >
              {section.eyebrow && (
                <p
                  className="text-[10px] font-black tracking-[0.18em]"
                  style={{ color: PINK }}
                >
                  {section.eyebrow}
                </p>
              )}
              <div className="mt-2 flex items-end justify-between gap-4">
                <h2 className="text-[30px] font-black leading-tight">
                  {section.label}
                </h2>
                {isSponsor && (
                  <span className="text-[11px] font-bold opacity-40">
                    {items.length} ADS
                  </span>
                )}
              </div>

              {isSponsor ? (
                /* Sponsor section: simple grid */
                <div className="mt-5 grid gap-4 sm:grid-cols-[repeat(auto-fit,minmax(280px,1fr))]">
                  {items.map((item) =>
                    item.kind === "ad" ? (
                      <AdvertisementCard
                        key={item.id}
                        advertisement={item}
                        openLabel={openLabel}
                        compact
                      />
                    ) : (
                      <PromotionCard
                        key={item.id}
                        promotion={item}
                        label={section.label}
                        openLabel={openLabel}
                        isFavorite={favoriteIdSet.has(item.id)}
                        canFavorite={
                          Boolean(playerId) &&
                          !appliedIdSet.has(item.id)
                        }
                        favoritePending={favoritePendingId === item.id}
                        onToggleFavorite={toggleFavorite}
                      />
                    ),
                  )}
                </div>
              ) : items.length >= 2 ? (
                /* 2+ items: main card + side list on desktop */
                <div className="mt-5 grid gap-6 lg:grid-cols-[2fr_1fr]">
                  {/* Main item */}
                  <div>
                    {items[0].kind === "ad" ? (
                      <AdvertisementCard
                        advertisement={items[0]}
                        openLabel={openLabel}
                      />
                    ) : (
                      <PromotionCard
                        promotion={items[0]}
                        label={section.label}
                        openLabel={openLabel}
                        isFavorite={favoriteIdSet.has(items[0].id)}
                        canFavorite={
                          Boolean(playerId) &&
                          !appliedIdSet.has(items[0].id)
                        }
                        favoritePending={
                          favoritePendingId === items[0].id
                        }
                        onToggleFavorite={toggleFavorite}
                      />
                    )}
                  </div>
                  {/* Side list */}
                  <div className="flex flex-col gap-3">
                    {items.slice(1, 4).map((item) => (
                      <Link
                        key={item.id}
                        href={contentHref(item)}
                        className="group flex gap-3 rounded-[3px] p-2 transition-colors duration-200 hover:bg-[color:rgba(var(--overlay-rgb),0.05)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]"
                      >
                        {item.imageKey && (
                          <div className="relative h-16 w-24 shrink-0 overflow-hidden rounded-[2px]">
                            <ContentImage
                              src={item.imageKey}
                              alt={item.title}
                              sizes="96px"
                              fallback={item.title}
                            />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <h3
                            className="line-clamp-2 text-[13px] font-bold leading-5"
                            style={{ color: INK }}
                          >
                            {item.title}
                          </h3>
                          {item.displayStart && (
                            <span
                              className="mt-1 block text-[11px] tabular-nums"
                              style={{
                                color: TEXT_SECONDARY,
                                opacity: 0.5,
                              }}
                            >
                              {formatDate(item.displayStart)}
                            </span>
                          )}
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              ) : (
                /* Single item: simple grid */
                <div className="mt-5 grid gap-4 sm:grid-cols-[repeat(auto-fit,minmax(320px,1fr))]">
                  {items.map((item) =>
                    item.kind === "ad" ? (
                      <AdvertisementCard
                        key={item.id}
                        advertisement={item}
                        openLabel={openLabel}
                      />
                    ) : (
                      <PromotionCard
                        key={item.id}
                        promotion={item}
                        label={section.label}
                        openLabel={openLabel}
                        isFavorite={favoriteIdSet.has(item.id)}
                        canFavorite={
                          Boolean(playerId) &&
                          !appliedIdSet.has(item.id)
                        }
                        favoritePending={favoritePendingId === item.id}
                        onToggleFavorite={toggleFavorite}
                      />
                    ),
                  )}
                </div>
              )}
            </section>
          );

        return (
          <Fragment key={section.key}>
            {sectionEl}
            {/* 広告枠(スポンサー)の下に、店舗横スクロールを差し込む */}
            {isSponsor && <PlayerRoomScroller />}
          </Fragment>
        );
      })}
    </div>
  );
}
