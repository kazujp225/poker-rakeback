"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { INK, PINK, YELLOW, CREAM, SOFT_PINK, headingEn } from "@/lib/theme";
import { formatJstDate } from "@/lib/mock-store/selectors";
import type { Promotion } from "@/lib/mock-store/types";
import { BrandMark } from "./brand-mark";

function formatPostDate(iso: string | undefined): string {
  if (!iso) return "";
  return formatJstDate(iso).replace(/\//g, ".");
}

function promotionHref(promotion?: Promotion) {
  return promotion ? `/promotions/${promotion.id}` : "/signup";
}

export function DesktopKeyVisual({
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
              <Image src="/monkey/monkey-02.png" alt="" fill unoptimized className="object-contain" />
            </span>
          </span>
          <span className="absolute right-[10%] top-[8%] block h-[132px] w-[132px] rotate-[7deg]" aria-hidden>
            <span className="ants-bob relative block h-full w-full" style={{ animationDuration: "1.5s" }}>
              <Image src="/monkey/monkey-05.png" alt="" fill unoptimized className="object-contain" />
            </span>
          </span>
          <span className="absolute left-[22%] top-[23%] block h-[152px] w-[152px]" aria-hidden>
            <span className="ants-crawl relative block h-full w-full" style={{ animationDuration: "3.8s" }}>
              <Image src="/monkey/monkey-03.png" alt="" fill unoptimized className="object-contain" />
            </span>
          </span>
          <span className="absolute right-[18%] top-[28%] block h-[132px] w-[132px]" aria-hidden>
            <span className="ants-bob relative block h-full w-full" style={{ animationDuration: "1.3s" }}>
              <Image src="/monkey/monkey-04.png" alt="" fill unoptimized className="object-contain" />
            </span>
          </span>
          <span className="absolute left-[10%] top-[44%] block h-[110px] w-[110px] -rotate-[12deg]" aria-hidden>
            <span className="ants-bob relative block h-full w-full">
              <Image src="/monkey/monkey-01.png" alt="" fill unoptimized className="object-contain" />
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
