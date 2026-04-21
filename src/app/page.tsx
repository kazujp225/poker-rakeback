"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { formatJstDate } from "@/lib/mock-store/selectors";
import type { Promotion } from "@/lib/mock-store/types";

const INK = "#241916";
const PINK = "#e4007f";
const YELLOW = "#faee00";
const CREAM = "#fff8df";
const SOFT_PINK = "#ffe2f1";
const SAGE = "#768d73";

const headingEn = {
  fontFamily: '"Libre Franklin", sans-serif',
  fontStyle: "italic" as const,
  fontWeight: 900 as const,
  letterSpacing: "-0.03em",
  lineHeight: 0.92,
} as const;

function formatPostDate(iso: string | undefined): string {
  if (!iso) return "";
  return formatJstDate(iso).replace(/\//g, ".");
}

function promotionHref(promotion?: Promotion) {
  return promotion ? `/promotions/${promotion.id}` : "/signup";
}

function BrandMark() {
  return (
    <>
      <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
        POKER RAKEBACK
      </div>
      <div style={{ ...headingEn, color: INK, fontSize: 24 }}>banana.</div>
    </>
  );
}

function SectionIntro({
  id,
  label,
  title,
  body,
  accent = PINK,
}: {
  id: string;
  label: string;
  title: string;
  body: string;
  accent?: string;
}) {
  return (
    <div id={id} className="relative px-5 pt-8 pb-6">
      <span
        className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.18em]"
        style={{ background: accent, color: accent === YELLOW ? INK : "#fff" }}
      >
        {label}
      </span>
      <h2 className="mt-3 text-[clamp(34px,10vw,52px)]" style={{ ...headingEn, color: INK }}>
        {title}
      </h2>
      <p className="mt-3 max-w-[32rem] text-[13px] leading-7" style={{ color: INK, opacity: 0.82 }}>
        {body}
      </p>
    </div>
  );
}

function FramedSection({
  id,
  label,
  title,
  body,
  accent,
  background,
  children,
  monkey,
  monkeyStyle,
}: {
  id: string;
  label: string;
  title: string;
  body: string;
  accent: string;
  background: string;
  children: ReactNode;
  monkey?: string;
  monkeyStyle?: CSSProperties;
}) {
  return (
    <section className="relative px-4 py-4">
      <div
        className="relative mx-auto max-w-[760px] overflow-hidden rounded-[28px] border"
        style={{ background, borderColor: INK, boxShadow: "0 10px 30px rgba(36,25,22,0.08)" }}
      >
        {monkey && (
          <span className="pointer-events-none absolute z-20 block" style={monkeyStyle} aria-hidden>
            <span className="ants-bob relative block h-full w-full">
              <Image src={monkey} alt="" fill className="object-contain" />
            </span>
          </span>
        )}
        <SectionIntro id={id} label={label} title={title} body={body} accent={accent} />
        <div className="px-5 pb-6">{children}</div>
      </div>
    </section>
  );
}

function CarouselCard({
  promotion,
  label,
  accent,
  dark = false,
}: {
  promotion: Promotion;
  label: string;
  accent: string;
  dark?: boolean;
}) {
  return (
    <Link
      href={promotion.linkUrl ?? `/promotions/${promotion.id}`}
      className="group block min-w-[280px] max-w-[320px] snap-start overflow-hidden rounded-[24px] border"
      style={{
        borderColor: dark ? "rgba(255,255,255,0.24)" : INK,
        background: dark ? "rgba(255,255,255,0.08)" : "#fff",
      }}
    >
      <div className="relative aspect-[5/4] overflow-hidden border-b" style={{ borderColor: dark ? "rgba(255,255,255,0.22)" : INK }}>
        {promotion.imageKey ? (
          <Image
            src={promotion.imageKey}
            alt={promotion.title}
            fill
            sizes="320px"
            className="object-cover transition-transform duration-500 group-hover:scale-[1.05]"
          />
        ) : (
          <div className="flex h-full items-center justify-center" style={{ ...headingEn, color: dark ? YELLOW : INK, fontSize: 26 }}>
            {label}
          </div>
        )}
      </div>
      <div className="p-4">
        <div className="flex items-center justify-between gap-3 text-[10px] font-black tracking-[0.16em]">
          <span style={{ color: accent }}>{label}</span>
          <span style={{ color: dark ? "rgba(255,255,255,0.72)" : "rgba(36,25,22,0.54)" }}>{formatPostDate(promotion.displayStart)}</span>
        </div>
        <h3 className="mt-2 text-[17px] font-black leading-6" style={{ color: dark ? "#fff" : INK }}>
          {promotion.title}
        </h3>
        <p className="mt-2 text-[13px] leading-6" style={{ color: dark ? "rgba(255,255,255,0.84)" : "rgba(36,25,22,0.72)" }}>
          {promotion.summary ?? promotion.body}
        </p>
      </div>
    </Link>
  );
}

function SwipeCarousel({
  items,
  label,
  accent,
  dark = false,
}: {
  items: Promotion[];
  label: string;
  accent: string;
  dark?: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);

  const scrollByCard = (direction: "prev" | "next") => {
    const node = scrollRef.current;
    if (!node) return;
    const amount = Math.max(node.clientWidth * 0.86, 260);
    node.scrollBy({
      left: direction === "next" ? amount : -amount,
      behavior: "smooth",
    });
  };

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-[11px] font-black tracking-[0.16em]" style={{ color: dark ? "rgba(255,255,255,0.78)" : "rgba(36,25,22,0.58)" }}>
          SWIPE TO MOVE
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            aria-label={`${label} previous`}
            onClick={() => scrollByCard("prev")}
            className="flex h-10 w-10 items-center justify-center rounded-full border"
            style={{ borderColor: dark ? "rgba(255,255,255,0.24)" : INK, background: dark ? "rgba(255,255,255,0.08)" : "#fff", color: dark ? "#fff" : INK }}
          >
            ←
          </button>
          <button
            type="button"
            aria-label={`${label} next`}
            onClick={() => scrollByCard("next")}
            className="flex h-10 w-10 items-center justify-center rounded-full border"
            style={{ borderColor: dark ? "rgba(255,255,255,0.24)" : INK, background: dark ? "rgba(255,255,255,0.08)" : "#fff", color: dark ? "#fff" : INK }}
          >
            →
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-3"
        style={{ WebkitOverflowScrolling: "touch", scrollbarWidth: "none" }}
      >
        {items.map((promotion) => (
          <CarouselCard
            key={promotion.id}
            promotion={promotion}
            label={label}
            accent={accent}
            dark={dark}
          />
        ))}
      </div>
    </div>
  );
}

function MobileHeader({
  menuOpen,
  setMenuOpen,
  navItems,
}: {
  menuOpen: boolean;
  setMenuOpen: (value: boolean | ((prev: boolean) => boolean)) => void;
  navItems: { href: string; label: string }[];
}) {
  return (
    <header
      className="sticky top-0 z-50 border-b lg:hidden"
      style={{ background: "rgba(255,253,247,0.92)", borderColor: INK, backdropFilter: "blur(14px) saturate(140%)" }}
    >
      <div className="mx-auto flex h-16 max-w-[820px] items-center justify-between px-4">
        <Link href="/" className="flex items-center gap-3" onClick={() => setMenuOpen(false)}>
          <span className="relative block h-9 w-9 rounded-full border" style={{ borderColor: INK, background: YELLOW }}>
            <span className="ants-bob absolute inset-0 block">
              <Image src="/monkey/monkey-01.png" alt="" fill className="object-contain p-1" />
            </span>
          </span>
          <div>
            <BrandMark />
          </div>
        </Link>

        <button
          type="button"
          aria-label="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((prev) => !prev)}
          className="flex h-11 w-11 items-center justify-center rounded-full border"
          style={{ borderColor: INK, background: menuOpen ? PINK : "#fff" }}
        >
          <span className="flex w-5 flex-col gap-[4px]">
            {[0, 1, 2].map((line) => (
              <span key={line} className="block h-[2px] rounded-full transition-all" style={{ background: menuOpen ? "#fff" : INK }} />
            ))}
          </span>
        </button>
      </div>

      {menuOpen && (
        <div className="border-t" style={{ borderColor: INK, background: "rgba(255,255,255,0.98)" }}>
          <div className="mx-auto max-w-[820px] px-4 py-5">
            <nav className="grid gap-2">
              {navItems.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center justify-between rounded-[18px] border px-4 py-4 text-[14px] font-bold"
                  style={{ borderColor: INK, background: "#fff" }}
                >
                  <span>{item.label}</span>
                  <span style={{ color: PINK }}>→</span>
                </a>
              ))}
            </nav>
          </div>
        </div>
      )}
    </header>
  );
}

function DesktopKeyVisual({
  heroPromotion,
  adCarouselItems,
}: {
  heroPromotion?: Promotion;
  adCarouselItems: Promotion[];
}) {
  const [adIndex, setAdIndex] = useState(0);

  useEffect(() => {
    if (adCarouselItems.length <= 1) return;
    const timer = window.setInterval(() => {
      setAdIndex((prev) => (prev + 1) % adCarouselItems.length);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [adCarouselItems.length]);

  const currentAd = adCarouselItems[adIndex] ?? heroPromotion;

  const moveAd = (direction: "prev" | "next") => {
    if (adCarouselItems.length === 0) return;
    setAdIndex((prev) => {
      if (direction === "next") return (prev + 1) % adCarouselItems.length;
      return (prev - 1 + adCarouselItems.length) % adCarouselItems.length;
    });
  };

  return (
    <div className="sticky top-0 flex min-h-screen items-stretch border-r" style={{ borderColor: "rgba(36,25,22,0.18)" }}>
      <div className="relative flex-1 overflow-hidden" style={{ background: `linear-gradient(180deg, #f6d6c8 0%, ${CREAM} 42%, #dde6d1 100%)` }}>
        <div className="absolute inset-x-0 top-0 h-[92px]" style={{ background: "radial-gradient(circle at 50% 0%, rgba(228,0,127,0.24), rgba(228,0,127,0) 72%)" }} />
        <div className="absolute left-8 top-8 z-20 rounded-[24px] border bg-white/75 px-5 py-4 backdrop-blur-sm" style={{ borderColor: INK }}>
          <BrandMark />
          <p className="mt-2 max-w-[16rem] text-[12px] leading-6" style={{ color: INK, opacity: 0.76 }}>
            左側は広告枠つきのキービジュアル。動くオブジェクトは上側に集めて整理した。
          </p>
        </div>

        <div className="absolute inset-x-8 bottom-8 top-32 overflow-hidden rounded-[36px] border" style={{ borderColor: INK, background: "rgba(255,255,255,0.32)" }}>
          <div className="absolute inset-0" style={{ background: "radial-gradient(circle at 50% 30%, rgba(255,255,255,0.95), rgba(255,255,255,0.48) 45%, rgba(255,255,255,0.14) 100%)" }} />
          <div className="absolute inset-x-8 top-10 h-[180px] rounded-[50%]" style={{ background: "rgba(118,141,115,0.32)" }} />
          <div className="absolute inset-x-14 bottom-[-10px] h-[220px] rounded-t-[50%]" style={{ background: "rgba(118,141,115,0.76)" }} />

          <span className="absolute left-[8%] top-[10%] block h-[108px] w-[108px]" aria-hidden>
            <span className="ants-bob relative block h-full w-full">
              <Image src="/monkey/monkey-02.png" alt="" fill className="object-contain" />
            </span>
          </span>
          <span className="absolute right-[10%] top-[8%] block h-[132px] w-[132px] rotate-[7deg]" aria-hidden>
            <span className="ants-bob relative block h-full w-full" style={{ animationDuration: "1.5s" }}>
              <Image src="/monkey/monkey-05.png" alt="" fill className="object-contain" />
            </span>
          </span>
          <span className="absolute left-[22%] top-[23%] block h-[152px] w-[152px]" aria-hidden>
            <span className="ants-crawl relative block h-full w-full" style={{ animationDuration: "3.8s" }}>
              <Image src="/monkey/monkey-03.png" alt="" fill className="object-contain" />
            </span>
          </span>
          <span className="absolute right-[18%] top-[28%] block h-[132px] w-[132px]" aria-hidden>
            <span className="ants-bob relative block h-full w-full" style={{ animationDuration: "1.3s" }}>
              <Image src="/monkey/monkey-04.png" alt="" fill className="object-contain" />
            </span>
          </span>
          <span className="absolute left-[10%] top-[44%] block h-[110px] w-[110px] -rotate-[12deg]" aria-hidden>
            <span className="ants-bob relative block h-full w-full">
              <Image src="/monkey/monkey-01.png" alt="" fill className="object-contain" />
            </span>
          </span>

          <div className="absolute inset-x-8 bottom-40 z-20 rounded-[28px] border bg-white/82 p-5 backdrop-blur-sm" style={{ borderColor: INK }}>
            <div className="text-[10px] font-black tracking-[0.2em]" style={{ color: PINK }}>
              KEY VISUAL
            </div>
            <h2 className="mt-2 text-[40px]" style={{ ...headingEn, color: INK }}>
              PLAY.
              <br />
              EARN.
            </h2>
            <p className="mt-2 text-[13px] leading-7" style={{ color: INK, opacity: 0.74 }}>
              {heroPromotion?.title ?? "スマホ導線を中央に閉じ込めて、PCでは左右で世界観とナビを支える見せ方。"}
            </p>
          </div>

          <div className="absolute inset-x-8 bottom-8 z-20 rounded-[24px] border bg-white/88 p-4 backdrop-blur-sm" style={{ borderColor: INK }}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>AD SPACE</div>
                <div className="mt-1 text-[15px] font-black" style={{ color: INK }}>スポンサー広告枠</div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Previous ad"
                  onClick={() => moveAd("prev")}
                  className="flex h-8 w-8 items-center justify-center rounded-full border text-[14px] font-black"
                  style={{ borderColor: INK, background: "#fff", color: INK }}
                >
                  ←
                </button>
                <button
                  type="button"
                  aria-label="Next ad"
                  onClick={() => moveAd("next")}
                  className="flex h-8 w-8 items-center justify-center rounded-full border text-[14px] font-black"
                  style={{ borderColor: INK, background: "#fff", color: INK }}
                >
                  →
                </button>
                <span className="rounded-full px-3 py-1 text-[10px] font-black tracking-[0.14em]" style={{ background: YELLOW, color: INK }}>AUTO 4S</span>
              </div>
            </div>
            <Link
              href={currentAd?.linkUrl ?? promotionHref(currentAd)}
              className="mt-3 block overflow-hidden rounded-[18px] border"
              style={{ borderColor: INK, background: SOFT_PINK }}
            >
              <div className="relative aspect-[6/5]">
                {currentAd?.imageKey ? (
                  <Image src={currentAd.imageKey} alt={currentAd.title} fill className="object-cover opacity-90" sizes="300px" />
                ) : (
                  <div className="flex h-full items-center justify-center" style={{ ...headingEn, color: INK, fontSize: 24 }}>AD</div>
                )}
              </div>
              <div className="border-t px-3 py-3" style={{ borderColor: INK, background: "rgba(255,255,255,0.88)" }}>
                <div className="text-[10px] font-black tracking-[0.14em]" style={{ color: PINK }}>
                  {formatPostDate(currentAd?.displayStart)}
                </div>
                <div className="mt-1 text-[14px] font-black leading-5" style={{ color: INK }}>
                  {currentAd?.title ?? "スポンサー広告"}
                </div>
                <div className="mt-1 text-[12px] leading-5" style={{ color: INK, opacity: 0.72 }}>
                  {currentAd?.summary ?? "4秒ごとに自動で記事が切り替わる広告枠。"}
                </div>
                <div className="mt-3 flex gap-1.5">
                  {adCarouselItems.map((item, index) => (
                    <span
                      key={item.id}
                      className="block h-1.5 rounded-full transition-all"
                      style={{
                        width: index === adIndex ? 22 : 8,
                        background: index === adIndex ? PINK : "rgba(36,25,22,0.18)",
                      }}
                    />
                  ))}
                </div>
              </div>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

function DesktopSidebar({ navItems }: { navItems: { href: string; label: string }[] }) {
  return (
    <aside className="sticky top-0 hidden h-screen self-start border-l lg:block" style={{ borderColor: "rgba(36,25,22,0.18)", background: SAGE }}>
      <div className="flex h-screen flex-col px-6 py-8 text-white">
        <div className="rounded-[24px] border px-4 py-4" style={{ borderColor: "rgba(255,255,255,0.28)", background: "rgba(255,255,255,0.08)" }}>
          <div className="text-[10px] font-black tracking-[0.2em]" style={{ color: YELLOW }}>OFFICIAL MENU</div>
          <div className="mt-3 text-[28px]" style={{ ...headingEn, color: "#fff" }}>MENU.</div>
        </div>

        <nav className="mt-6 grid gap-3 text-[15px] font-black">
          {navItems.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="rounded-[18px] border px-4 py-4 transition-colors hover:bg-white/10"
              style={{ borderColor: "rgba(255,255,255,0.22)", background: "rgba(255,255,255,0.04)" }}
            >
              <span className="flex items-center gap-3">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: PINK }} />
                {item.label}
              </span>
            </a>
          ))}
        </nav>

        <div className="mt-auto rounded-[24px] border p-4" style={{ borderColor: "rgba(255,255,255,0.22)", background: "rgba(255,255,255,0.08)" }}>
          <div className="text-[10px] font-black tracking-[0.2em]" style={{ color: YELLOW }}>START</div>
          <Link
            href="/signup"
            className="mt-4 flex h-12 items-center justify-center rounded-full border text-[12px] font-black tracking-[0.12em]"
            style={{ background: PINK, color: "#fff", borderColor: "rgba(255,255,255,0.24)" }}
          >
            ENTRY / 新規登録
          </Link>
          <Link
            href="/login"
            className="mt-3 flex h-12 items-center justify-center rounded-full border text-[12px] font-black tracking-[0.12em]"
            style={{ background: YELLOW, color: INK, borderColor: "rgba(255,255,255,0.24)" }}
          >
            LOGIN
          </Link>
        </div>
      </div>
    </aside>
  );
}

function MainColumn({
  heroPromotion,
  spotlightPromotions,
  campaignPromotions,
  adPromotions,
}: {
  heroPromotion?: Promotion;
  spotlightPromotions: Promotion[];
  campaignPromotions: Promotion[];
  adPromotions: Promotion[];
}) {
  return (
    <>
      <main>
        <section className="relative overflow-hidden px-4 pb-6 pt-5 lg:px-3 lg:pb-5 lg:pt-6">
          <div className="mx-auto max-w-[820px] rounded-[32px] border px-5 pb-6 pt-6" style={{ borderColor: INK, background: `linear-gradient(180deg, ${CREAM} 0%, #fff 100%)` }}>
            <div className="relative overflow-hidden rounded-[28px] px-4 pb-5 pt-4" style={{ background: `linear-gradient(180deg, ${YELLOW} 0%, #fff4a3 100%)`, border: `1px solid ${INK}` }}>
              <span className="absolute -right-2 top-3 block h-[72px] w-[72px] rotate-[8deg]" aria-hidden>
                <span className="ants-bob relative block h-full w-full">
                  <Image src="/monkey/monkey-02.png" alt="" fill className="object-contain" />
                </span>
              </span>
              <span className="absolute left-2 top-[22%] block h-[58px] w-[58px] -rotate-[10deg]" aria-hidden>
                <span className="ants-crawl relative block h-full w-full" style={{ animationDuration: "3.8s" }}>
                  <Image src="/monkey/monkey-03.png" alt="" fill className="object-contain" />
                </span>
              </span>

              <p className="relative z-10 text-[10px] font-black tracking-[0.22em]" style={{ color: PINK }}>
                1ST STRUCTURE / MOBILE FIRST
              </p>
              <h1 className="relative z-10 mt-3 text-[clamp(52px,18vw,104px)]" style={{ ...headingEn, color: INK }}>
                POKER
                <br />
                BANANA.
              </h1>
              <p className="relative z-10 mt-4 max-w-[24rem] text-[13px] leading-7" style={{ color: INK }}>
                海外ポーカールームでのプレイ時間を、円建てポイントへ。
                下部は画像付き記事を横スクロールで読めるカルーセル構造に組み替えたで。
              </p>

              <div className="relative z-10 mt-5 grid grid-cols-2 gap-3">
                <Link
                  href={promotionHref(heroPromotion)}
                  className="flex h-12 items-center justify-center rounded-full border text-[12px] font-black tracking-[0.12em]"
                  style={{ background: PINK, color: "#fff", borderColor: INK }}
                >
                  START NOW
                </Link>
                <a
                  href="#topics"
                  className="flex h-12 items-center justify-center rounded-full border text-[12px] font-black tracking-[0.12em]"
                  style={{ background: "#fff", color: INK, borderColor: INK }}
                >
                  CONTENTS
                </a>
              </div>

              <div className="relative z-10 mt-6 rounded-[24px] border bg-white/85 p-3" style={{ borderColor: INK }}>
                <div className="flex items-center justify-between gap-3 text-[10px] font-black tracking-[0.16em]" style={{ color: PINK }}>
                  <span>HOME</span>
                  <span style={{ color: INK, opacity: 0.65 }}>SMARTPHONE LP</span>
                </div>
                <div className="mt-3 relative overflow-hidden rounded-[20px] border" style={{ borderColor: INK, background: SOFT_PINK }}>
                  <div className="relative aspect-[16/10]">
                    {heroPromotion?.imageKey ? (
                      <Image src={heroPromotion.imageKey} alt={heroPromotion.title} fill className="object-cover" sizes="100vw" />
                    ) : (
                      <div className="flex h-full items-center justify-center px-6 text-center" style={{ ...headingEn, color: INK, fontSize: 28 }}>
                        PLAYTIME = POINTS
                      </div>
                    )}
                  </div>
                  <span className="absolute bottom-3 left-3 rounded-full px-3 py-1 text-[10px] font-black tracking-[0.16em]" style={{ background: INK, color: YELLOW }}>
                    {heroPromotion ? formatPostDate(heroPromotion.displayStart) : "NOW OPEN"}
                  </span>
                </div>
                <div className="mt-3 flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-[16px] font-black leading-6" style={{ color: INK }}>
                      {heroPromotion?.title ?? "プレイ時間を宿泊と食事に変える、新しいリワード導線"}
                    </h2>
                    <p className="mt-2 text-[13px] leading-6" style={{ color: INK, opacity: 0.74 }}>
                      {heroPromotion?.summary ?? "登録、参加、現地利用までを1画面の導線で整理して、申込率を上げる構造に寄せてる。"}
                    </p>
                  </div>
                  <Link
                    href={promotionHref(heroPromotion)}
                    className="shrink-0 rounded-full border px-4 py-2 text-[11px] font-black tracking-[0.14em]"
                    style={{ background: YELLOW, color: INK, borderColor: INK }}
                  >
                    OPEN
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        <FramedSection
          id="topics"
          label="TOPICS"
          title="TOPICS."
          body="中央から下は画像つき記事を横スクロールで読ませる構造へ。主役プロモをカルーセル化して一覧しやすくした。"
          accent={PINK}
          background={CREAM}
          monkey="/monkey/monkey-05.png"
          monkeyStyle={{ right: 18, top: 18, width: 84, height: 84, transform: "rotate(8deg)" }}
        >
          {spotlightPromotions.length > 0 ? (
            <SwipeCarousel items={spotlightPromotions} label="TOPICS" accent={PINK} />
          ) : (
            <div className="rounded-[24px] border bg-white p-5" style={{ borderColor: INK }}>
              <p className="text-[15px] font-black" style={{ color: INK }}>現在公開中のプロモーションは準備中やで。</p>
            </div>
          )}
        </FramedSection>

        <FramedSection
          id="campaign"
          label="SNS CAMPAIGN"
          title="CAMPAIGN."
          body="拡散、登録促進、配布企画みたいな軽めの記事群をまとめて横に流せるようにした。"
          accent={PINK}
          background={SOFT_PINK}
          monkey="/monkey/monkey-03.png"
          monkeyStyle={{ right: 18, top: 18, width: 78, height: 78 }}
        >
          {campaignPromotions.length > 0 ? (
            <SwipeCarousel items={campaignPromotions} label="SHARE" accent={PINK} />
          ) : (
            <div className="rounded-[24px] border bg-white p-5" style={{ borderColor: INK }}>
              <p className="text-[15px] font-black" style={{ color: INK }}>SNSキャンペーンは準備中やで。</p>
            </div>
          )}
        </FramedSection>

        <FramedSection
          id="event"
          label="EVENT"
          title="EVENT."
          body="現地店舗や提携先を見せる区画。画像付き記事カードを横に流して、実在感をここで出す。"
          accent={YELLOW}
          background={INK}
          monkey="/monkey/monkey-04.png"
          monkeyStyle={{ right: 14, top: 22, width: 76, height: 76 }}
        >
          {adPromotions.length > 0 ? (
            <SwipeCarousel items={adPromotions} label="EVENT" accent={YELLOW} dark />
          ) : (
            <div className="rounded-[24px] border p-5" style={{ borderColor: "rgba(255,255,255,0.22)", background: "rgba(255,255,255,0.06)", color: "#fff" }}>
              提携店舗情報は準備中やで。
            </div>
          )}
        </FramedSection>
      </main>

      <footer id="contact" className="px-4 pb-10 pt-5 lg:px-3">
        <div className="mx-auto max-w-[820px] overflow-hidden rounded-[32px] border" style={{ borderColor: INK, background: "#fff" }}>
          <div className="relative border-b px-5 py-6" style={{ borderColor: INK, background: `linear-gradient(180deg, ${SOFT_PINK} 0%, #fff 100%)` }}>
            <span className="absolute right-5 top-3 block h-[82px] w-[82px] rotate-[8deg]" aria-hidden>
              <span className="ants-bob relative block h-full w-full">
                <Image src="/monkey/monkey-05.png" alt="" fill className="object-contain" />
              </span>
            </span>
            <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>OFFICIAL SHARE</p>
            <h2 className="mt-2 text-[clamp(32px,10vw,46px)]" style={{ ...headingEn, color: INK }}>
              STAY
              <br />
              CONNECTED.
            </h2>
            <p className="mt-3 max-w-[28rem] text-[13px] leading-7" style={{ color: INK, opacity: 0.78 }}>
              新着プロモ、提携店舗、イベント情報をまとめて追えるように、下部はシェアと公式導線をまとめたで。
            </p>
          </div>

          <div className="grid gap-8 px-5 py-6">
            <div>
              <div style={{ ...headingEn, color: INK, fontSize: 40 }}>banana.</div>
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
        </div>
      </footer>
    </>
  );
}

export default function TopPage() {
  const { state } = useMockStore();
  const [menuOpen, setMenuOpen] = useState(false);

  const activePromotions = useMemo(
    () => state.promotions.filter((p) => p.status === "active").sort((a, b) => a.sortOrder - b.sortOrder),
    [state.promotions],
  );

  const featured = activePromotions.filter((p) => p.kind === "promo");
  const ads = activePromotions.filter((p) => p.kind === "ad");
  const heroPromotion = featured[0] ?? activePromotions[0];

  const samplePromotions = useMemo<Promotion[]>(() => {
    const baseDate = new Date().toISOString();
    return [
      {
        id: "sample-topics-1",
        kind: "promo",
        title: "マニラ週末レース, 参加者向け宿泊サポート",
        summary: "金土の稼働時間に応じてホテル優待を獲得できるサンプル記事。",
        body: "ホテル優待とミール券をまとめて案内する記事カード。",
        imageKey: "/promo/manila-low-rate.jpeg",
        linkUrl: "#topics",
        placement: "inline",
        displayStart: baseDate,
        displayEnd: baseDate,
        sortOrder: 100,
        status: "active",
        createdAt: baseDate,
      },
      {
        id: "sample-topics-2",
        kind: "promo",
        title: "ソウル遠征組向け, 新規登録ボーナス導線",
        summary: "初回登録から現地カード連携までを一気に見せるサンプル記事。",
        body: "現地利用前に読む想定の紹介記事。",
        imageKey: "/promo/newport-resort.jpeg",
        linkUrl: "#topics",
        placement: "inline",
        displayStart: baseDate,
        displayEnd: baseDate,
        sortOrder: 101,
        status: "active",
        createdAt: baseDate,
      },
      {
        id: "sample-campaign-1",
        kind: "promo",
        title: "LINE登録で抽選参加, 旅費サポート企画",
        summary: "SNSキャンペーン帯に流す用のサンプル記事。",
        body: "登録促進と拡散の見本。",
        imageKey: "/promo/monkey-jackpot.jpeg",
        linkUrl: "#campaign",
        placement: "inline",
        displayStart: baseDate,
        displayEnd: baseDate,
        sortOrder: 102,
        status: "active",
        createdAt: baseDate,
      },
      {
        id: "sample-campaign-2",
        kind: "promo",
        title: "紹介コード共有で, 食事券ポイント上乗せ",
        summary: "SNS上の共有を促す見本カード。",
        body: "サンプル用のキャンペーン記事。",
        imageKey: "/promo/monkey-standup.jpeg",
        linkUrl: "#campaign",
        placement: "inline",
        displayStart: baseDate,
        displayEnd: baseDate,
        sortOrder: 103,
        status: "active",
        createdAt: baseDate,
      },
      {
        id: "sample-event-1",
        kind: "ad",
        title: "台北提携ルーム, 深夜帯フードサービス案内",
        summary: "イベント帯に流す店舗紹介のサンプル記事。",
        body: "提携先の雰囲気を見せるカード。",
        imageKey: "/promo/prime-poker-club.jpeg",
        linkUrl: "#event",
        placement: "inline",
        displayStart: baseDate,
        displayEnd: baseDate,
        sortOrder: 104,
        status: "active",
        createdAt: baseDate,
      },
      {
        id: "sample-event-2",
        kind: "ad",
        title: "リゾート連携, 宿泊交換メニューの使い方",
        summary: "イベントと交換先を結ぶ説明カードの見本。",
        body: "カルーセル表示用のサンプル。",
        imageKey: "/promo/manila-low-rate.jpeg",
        linkUrl: "#event",
        placement: "inline",
        displayStart: baseDate,
        displayEnd: baseDate,
        sortOrder: 105,
        status: "active",
        createdAt: baseDate,
      },
    ];
  }, []);

  const spotlightPromotions = ((featured.length > 0 ? featured : activePromotions).slice(0, 5).concat(samplePromotions.slice(0, 3))).slice(0, 6);
  const campaignPromotions = ((featured.slice(1).length > 0 ? featured.slice(1) : activePromotions).slice(0, 4).concat(samplePromotions.slice(2, 4))).slice(0, 6);
  const adPromotions = ((ads.length > 0 ? ads : activePromotions).slice(0, 4).concat(samplePromotions.slice(4, 6))).slice(0, 6);
  const desktopAdItems = ((ads.length > 0 ? ads : []).concat(samplePromotions.slice(4, 6), samplePromotions.slice(0, 2))).slice(0, 4);

  const navItems = [
    { href: "#top", label: "ホーム" },
    { href: "#topics", label: "トピックス" },
    { href: "#campaign", label: "SNSキャンペーン" },
    { href: "#event", label: "イベント" },
  ];

  return (
    <div id="top" className="min-h-screen" style={{ background: "#fffdf7", color: INK }}>
      <MobileHeader menuOpen={menuOpen} setMenuOpen={setMenuOpen} navItems={navItems} />

      <div className="mx-auto lg:grid lg:min-h-screen lg:max-w-[1600px] lg:grid-cols-[minmax(280px,0.86fr)_minmax(520px,640px)_minmax(220px,280px)]">
        <div className="hidden lg:block">
          <DesktopKeyVisual heroPromotion={heroPromotion} adCarouselItems={desktopAdItems} />
        </div>

        <div className="min-w-0 lg:border-x" style={{ borderColor: "rgba(36,25,22,0.18)" }}>
          <MainColumn
            heroPromotion={heroPromotion}
            spotlightPromotions={spotlightPromotions}
            campaignPromotions={campaignPromotions}
            adPromotions={adPromotions}
          />
        </div>

        <DesktopSidebar navItems={navItems} />
      </div>
    </div>
  );
}
