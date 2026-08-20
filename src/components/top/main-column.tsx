"use client";

import Link from "next/link";
import Image from "next/image";
import { LanguageMenu } from "@/components/language-menu";
import { useAuth } from "@/lib/hooks/use-auth";
import { DARK, INK, PINK, SURFACE_MUTED, BORDER, headingEn } from "@/lib/theme";
import { formatJstDate } from "@/lib/mock-store/selectors";
import type { Promotion } from "@/lib/mock-store/types";
import { FramedSection } from "./framed-section";
import { InlineAdCard } from "./inline-ad-card";
import { AdBanner } from "./ad-banner";

function VerticalCardList({ items, label, accent }: { items: Promotion[]; label: string; accent: string }) {
  return (
    <div className="grid gap-4 px-4 py-3 sm:grid-cols-2">
      {items.map((item) => (
        <Link key={item.id} href={`/promotions/${item.id}`} className="block">
          <div className="overflow-hidden rounded-[5px] border transition-shadow hover:shadow-md" style={{ borderColor: "rgba(255,255,255,0.08)" }}>
            {item.imageKey && (
              <div className="relative aspect-[16/9]">
                <Image src={item.imageKey} alt={item.title} fill className="object-cover" sizes="100vw" />
              </div>
            )}
            <div className="p-4">
              <div className="flex items-center gap-2 mb-2">
                <span className="rounded-full px-2.5 py-0.5 text-[9px] font-black tracking-[0.14em]" style={{ background: accent, color: accent === SURFACE_MUTED ? INK : "#FFF8F6" }}>
                  {label}
                </span>
                {item.displayStart && (
                  <span className="text-[10px]" style={{ color: INK, opacity: 0.5 }}>
                    {formatPostDate(item.displayStart)}
                  </span>
                )}
              </div>
              <h3 className="text-[15px] font-black leading-tight" style={{ color: INK }}>{item.title}</h3>
              {item.summary && (
                <p className="mt-1.5 text-[12px] leading-5 line-clamp-2" style={{ color: INK, opacity: 0.6 }}>
                  {item.summary}
                </p>
              )}
            </div>
          </div>
        </Link>
      ))}
    </div>
  );
}

function formatPostDate(iso: string | undefined): string {
  if (!iso) return "";
  return formatJstDate(iso).replace(/\//g, ".");
}

function promotionHref(promotion?: Promotion) {
  return promotion ? `/promotions/${promotion.id}` : "/signup";
}

function LatestInfoPanel() {
  return (
    <section className="min-w-0 px-4 py-5 xl:col-start-1 xl:row-start-1">
      <div className="relative mx-auto max-w-[760px] px-5 py-6">
        <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>OFFICIAL SHARE</p>
        <h2 className="mt-2 whitespace-nowrap text-[clamp(28px,4vw,46px)]" style={{ ...headingEn, color: INK }}>
          STAY CONNECTED.
        </h2>
        <p className="mt-3 max-w-[28rem] text-[13px] leading-7" style={{ color: INK, opacity: 0.78 }}>
          新着プロモ、提携店舗、イベント情報をまとめてお届けしています。
        </p>
      </div>
    </section>
  );
}

export function MainColumn({
  heroPromotion,
  allPromos,
  allAds,
  navItems,
}: {
  heroPromotion?: Promotion;
  allPromos: Promotion[];
  allAds: Promotion[];
  navItems: { href: string; label: string }[];
}) {
  const { user } = useAuth();
  const accountDestination = user
    ? {
        admin: { href: "/admin/dashboard", label: "ADMIN DASHBOARD" },
        player: { href: "/player/home", label: "PLAYER HOME" },
        shop_staff: { href: "/shop/dashboard", label: "SHOP DASHBOARD" },
      }[user.role]
    : null;
  // Split promos into chunks for interleaving with ads
  const promoChunks = chunkArray(allPromos, 2);
  const adQueue = [...allAds];

  // Build interleaved content blocks
  const contentBlocks: (
    | { type: "promo-section"; items: Promotion[]; index: number }
    | { type: "ad"; item: Promotion }
  )[] = [];

  for (let i = 0; i < promoChunks.length; i++) {
    contentBlocks.push({ type: "promo-section", items: promoChunks[i], index: i });
    // Insert an ad after each chunk (if available)
    const ad = adQueue.shift();
    if (ad) {
      contentBlocks.push({ type: "ad", item: ad });
    }
  }

  // Append remaining ads at the end
  for (const ad of adQueue) {
    contentBlocks.push({ type: "ad", item: ad });
  }

  const lastAdBlock = [...contentBlocks].reverse().find((block) => block.type === "ad");
  const lastAdId = lastAdBlock?.type === "ad" ? lastAdBlock.item.id : undefined;

  const sectionTitles = ["TOPICS", "CAMPAIGN", "EVENT", "MORE"];
  const sectionBodies = [
    "注目のプロモーションやニュースをご紹介しています。",
    "SNSキャンペーンや登録促進企画をまとめています。",
    "提携店舗やイベント情報をご紹介しています。",
    "その他のプロモーション情報です。",
  ];
  const sectionIds = ["topics", "campaign", "event", "more"];

  return (
    <>
      <main>
        <div className="mx-auto grid max-w-[1600px] items-start lg:grid-cols-[minmax(360px,0.82fr)_minmax(480px,1.18fr)]">
          <div className="min-w-0 lg:sticky lg:top-0">
            {/* Brand header with CTA */}
            <section className="relative overflow-visible px-4 pb-4 pt-5 lg:px-3 lg:pt-6">
              <div className="mx-auto max-w-[820px] px-5 pt-6">
                <div className="relative overflow-visible rounded-[7px] px-4 pb-5 pt-4">
              <h1 className="relative z-10 text-[clamp(48px,7vw,104px)]" style={{ ...headingEn, color: INK }}>
                POKER
                <br />
                BANANA
              </h1>
              <p
                className="relative z-10 mt-4 max-w-[28rem] text-[15px] leading-8"
                style={{ color: INK, opacity: 0.82, wordBreak: "auto-phrase" }}
              >
                海外ポーカールームでのプレイ時間を、円建てポイントへ。
                <br />
                ニュースやキャンペーンを縦スクロールでお届けします。
              </p>

              {accountDestination ? (
                <div className="relative z-10 mt-5">
                  <p className="mb-2 text-[10px] font-black tracking-[0.14em]" style={{ color: INK, opacity: 0.5 }}>
                    LOGGED IN AS {user?.role === "admin" ? "ADMIN" : user?.role === "shop_staff" ? "SHOP STAFF" : "PLAYER"}
                  </p>
                  <Link
                    href={accountDestination.href}
                    className="flex h-12 items-center justify-center rounded-full text-[12px] font-black tracking-[0.12em]"
                    style={{ background: PINK, color: "#FFF8F6" }}
                  >
                    {accountDestination.label} →
                  </Link>
                </div>
              ) : (
                <div className="relative z-10 mt-5 grid grid-cols-2 gap-3">
                  <Link
                    href="/signup"
                    className="flex h-12 items-center justify-center rounded-full text-[12px] font-black tracking-[0.12em]"
                    style={{ background: PINK, color: "#FFF8F6" }}
                  >
                    SIGN UP / 新規登録
                  </Link>
                  <Link
                    href="/login"
                    className="flex h-12 items-center justify-center rounded-full text-[12px] font-black tracking-[0.12em]"
                    style={{ background: "rgba(255,255,255,0.08)", color: INK }}
                  >
                    LOGIN / ログイン
                  </Link>
                </div>
              )}
                </div>
              </div>
            </section>

            {/* 広告バナー: CMSのad一覧の先頭1件を使用。なければプレースホルダー */}
            {allAds.length > 0 ? (
              <section className="px-4 pb-3 lg:px-3">
                <div className="mx-auto max-w-[820px] px-5">
                  <Link href={promotionHref(allAds[0])} className="block group">
                    <div
                      className="relative flex h-[90px] items-center gap-4 overflow-hidden rounded-[5px] border px-4 transition-opacity group-hover:opacity-80"
                      style={{ borderColor: BORDER, background: "rgba(255,255,255,0.03)" }}
                    >
                  {/* 左: 広告ラベル */}
                  <div className="shrink-0">
                    <p className="text-[9px] font-black tracking-[0.22em] mb-0.5" style={{ color: INK, opacity: 0.35 }}>
                      ADVERTISEMENT
                    </p>
                    {allAds[0].sponsorName && (
                      <p className="text-[11px] font-black tracking-[0.1em]" style={{ color: PINK }}>
                        {allAds[0].sponsorName}
                      </p>
                    )}
                  </div>
                  {/* 中央: 画像 or タイトル */}
                  <div className="relative flex-1 min-w-0 overflow-hidden">
                    {allAds[0].imageKey ? (
                      <Image
                        src={allAds[0].imageKey}
                        alt={allAds[0].title}
                        fill
                        className="object-cover"
                        sizes="820px"
                        style={{ borderRadius: 5 }}
                      />
                    ) : (
                      <p className="text-[14px] font-bold truncate" style={{ color: INK }}>
                        {allAds[0].title}
                      </p>
                    )}
                  </div>
                  {/* 右: OPEN ボタン */}
                  <span
                    className="shrink-0 rounded-full px-4 py-2 text-[11px] font-black tracking-[0.12em]"
                    style={{ background: SURFACE_MUTED, color: INK }}
                  >
                    OPEN →
                  </span>
                  {/* 斜めストライプ装飾 */}
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      backgroundImage:
                        "repeating-linear-gradient(-45deg, rgba(255,255,255,0.01) 0px, rgba(255,255,255,0.01) 1px, transparent 1px, transparent 8px)",
                    }}
                  />
                    </div>
                  </Link>
                </div>
              </section>
            ) : (
              <AdBanner />
            )}
          </div>

          <div className="min-w-0">
            <div className="sticky top-0 z-40 hidden border-b px-6 py-4 lg:block xl:px-8" style={{ borderColor: BORDER, background: "rgba(11,14,17,0.96)", backdropFilter: "blur(14px) saturate(140%)" }}>
              <div className="flex items-center gap-2">
                <nav aria-label="メインメニュー" className="flex flex-1 items-center justify-start gap-1 xl:gap-2">
                  {navItems.map((item) => (
                    <a
                      key={item.href}
                      href={item.href}
                      className="flex min-h-12 items-center gap-2 rounded-[8px] border px-3 text-[14px] font-black transition-colors hover:bg-white/[0.04] focus:outline-none focus:ring-2 focus:ring-[#FACC15] xl:px-4 xl:text-[15px]"
                      style={{ borderColor: BORDER, color: INK }}
                    >
                      <span className="h-2 w-2 rounded-full" style={{ background: PINK }} />
                      {item.label}
                    </a>
                  ))}
                </nav>
                <div className="shrink-0">
                  <LanguageMenu />
                </div>
              </div>
            </div>

            {/* Hero visual */}
            {heroPromotion && (
              <section className="min-w-0 px-4 pb-6 pt-4 lg:px-3 lg:pb-5 lg:pt-4">
                <div className="mx-auto max-w-[920px] px-5">
                  <div className="p-3">
                <div className="flex items-center justify-between gap-3 text-[10px] font-black tracking-[0.16em]" style={{ color: PINK }}>
                  <span>PICK UP</span>
                </div>
                <div className="mt-3 relative overflow-hidden rounded-[5px]">
                  <div className="relative aspect-[16/10]">
                    {heroPromotion.imageKey ? (
                      <Image src={heroPromotion.imageKey} alt={heroPromotion.title} fill className="object-cover" sizes="100vw" />
                    ) : (
                      <div className="flex h-full items-center justify-center px-6 text-center" style={{ ...headingEn, color: INK, fontSize: 28 }}>
                        PLAYTIME = POINTS
                      </div>
                    )}
                  </div>
                  <span className="absolute bottom-3 left-3 rounded-full px-3 py-1 text-[10px] font-black tracking-[0.16em]" style={{ background: DARK, color: SURFACE_MUTED }}>
                    {formatPostDate(heroPromotion.displayStart) || "NOW OPEN"}
                  </span>
                </div>
                <div className="mt-3 flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-[16px] font-black leading-6" style={{ color: INK }}>
                      {heroPromotion.title}
                    </h2>
                    <p className="mt-2 text-[13px] leading-6" style={{ color: INK, opacity: 0.74 }}>
                      {heroPromotion.summary ?? "登録から現地利用までをワンストップでご案内いたします。"}
                    </p>
                  </div>
                  <Link
                    href={promotionHref(heroPromotion)}
                    className="shrink-0 rounded-full px-4 py-2 text-[11px] font-black tracking-[0.14em]"
                    style={{ background: SURFACE_MUTED, color: INK }}
                  >
                    OPEN
                  </Link>
                </div>
                  </div>
                </div>
              </section>
            )}
          </div>
        </div>

        <div className="mx-auto grid max-w-[1380px] items-start xl:grid-cols-2">
          {/* News/Topics first (ニュース最優先から変更、Hero visual の下へ) */}
          {contentBlocks.length > 0 && contentBlocks[0].type === "promo-section" && (
            <FramedSection
              id="topics"
              title="TOPICS"
              body="注目のプロモーションやニュースをご紹介しています。"
              background="transparent"
              dark={false}
            >
              <VerticalCardList items={contentBlocks[0].items} label="TOPICS" accent={PINK} />
            </FramedSection>
          )}

          {/* Remaining interleaved content (skip first promo section already shown as topics) */}
          {contentBlocks.slice(1).map((block) => {
            if (block.type === "ad") {
              if (block.item.id === lastAdId) {
                return (
                  <div key={`ad-${block.item.id}`} className="min-w-0 xl:col-span-2 xl:grid xl:grid-cols-2 xl:items-start">
                    <div className="min-w-0 xl:col-start-2 xl:row-start-1">
                      <InlineAdCard ad={block.item} />
                    </div>
                    <LatestInfoPanel />
                  </div>
                );
              }

              return (
                <div key={`ad-${block.item.id}`} className="min-w-0 xl:col-start-2">
                  <InlineAdCard ad={block.item} />
                </div>
              );
            }

            const sectionIdx = block.index;
            const title = sectionTitles[sectionIdx % sectionTitles.length];
            const body = sectionBodies[sectionIdx % sectionBodies.length];
            const sectionId = sectionIds[sectionIdx % sectionIds.length];
            const accent = sectionIdx % 2 === 0 ? PINK : SURFACE_MUTED;
            const label = sectionIdx % 2 === 0 ? "TOPICS" : "EVENT";

            return (
              <FramedSection
                key={`section-${sectionIdx}`}
                id={sectionId}
                title={title}
                body={body}
                background="transparent"
                dark={sectionIdx % 2 !== 0}
              >
                <VerticalCardList items={block.items} label={label} accent={accent} />
              </FramedSection>
            );
          })}
        </div>

        {allPromos.length === 0 && allAds.length === 0 && (
          <div className="px-4 py-12 text-center">
            <p className="text-[15px] font-black" style={{ color: INK }}>現在公開中のコンテンツはございません。</p>
          </div>
        )}
      </main>

      <footer id="contact" className="px-4 pb-10 pt-5 lg:px-3">
        <div className="mx-auto max-w-[1380px] overflow-hidden">
          <div className="grid gap-8 px-5 py-6">
            <div>
              <div style={{ ...headingEn, color: INK, fontSize: 40 }}>banana</div>
              <p className="mt-2 text-[12px] leading-6" style={{ color: INK, opacity: 0.72 }}>
                海外ポーカールームのプレイ時間を、宿泊や食事券へ変えるモバイル特化リワードLP。
              </p>
            </div>

            <div className="grid gap-6 sm:grid-cols-2">
              <div>
                <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>NAVIGATION</p>
                <ul className="mt-3 grid gap-2 text-[13px] font-bold">
                  <li><a href="#top" className="ants-uline inline-block">ホーム</a></li>
                  <li><a href="#topics" className="ants-uline inline-block">トピックス</a></li>
                  <li><a href="#campaign" className="ants-uline inline-block">SNSキャンペーン</a></li>
                  <li><a href="#event" className="ants-uline inline-block">イベント</a></li>
                </ul>
              </div>

              <div>
                <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>OFFICIAL</p>
                <ul className="mt-3 grid gap-2 text-[13px] font-bold">
                  <li><Link href="/signup" className="ants-uline inline-block">新規登録</Link></li>
                  <li><Link href="/login" className="ants-uline inline-block">ログイン</Link></li>
                  <li><Link href="/player/home" className="ants-uline inline-block">Player Home</Link></li>
                  <li><Link href="/shop/dashboard" className="ants-uline inline-block">Shop Dashboard</Link></li>
                </ul>
              </div>
            </div>
          </div>

            {/* デザイン選びボタン */}
            <div className="px-5 pt-6 pb-2">
              <Link
                href="/design-selector"
                className="flex items-center justify-center gap-2.5 w-full h-12 rounded-full text-[13px] font-black tracking-[0.1em] transition-all hover:scale-[1.02] active:scale-95"
                style={{
                  background: "rgba(255,255,255,0.06)",
                  border: "1px solid rgba(255,255,255,0.12)",
                  color: INK,
                }}
              >
                <span className="text-[16px]">🎨</span>
                <span>デザイン選び</span>
              </Link>
            </div>
        </div>
      </footer>
    </>
  );
}

function chunkArray<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}
