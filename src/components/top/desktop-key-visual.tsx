"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { INK, PINK, YELLOW, CREAM, SOFT_PINK, headingEn, BORDER } from "@/lib/theme";
import { formatJstDate } from "@/lib/mock-store/selectors";
import type { Promotion } from "@/lib/mock-store/types";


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
    <div className="sticky top-0 flex min-h-screen items-stretch border-r" style={{ borderColor: "rgba(255,255,255,0.05)" }}>
      <div className="relative flex-1 overflow-hidden" style={{ background: `linear-gradient(180deg, ${CREAM} 0%, ${SOFT_PINK} 50%, ${CREAM} 100%)` }}>
        <div className="absolute inset-x-0 top-0 h-[92px]" style={{ background: "radial-gradient(circle at 50% 0%, rgba(232,25,44,0.08), rgba(232,25,44,0) 72%)" }} />
        <div className="absolute inset-x-8 bottom-8 top-8 overflow-hidden rounded-[9px]" style={{ background: "rgba(255,255,255,0.02)" }}>
          <div className="absolute inset-0" style={{ background: "radial-gradient(circle at 50% 30%, rgba(255,255,255,0.03), rgba(255,255,255,0.02) 45%, transparent 100%)" }} />

          <div className="absolute inset-x-8 bottom-40 z-20 rounded-[7px] border bg-transparent p-5" style={{ borderColor: BORDER }}>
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

          <div className="absolute inset-x-8 bottom-8 z-20 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3 rounded-[4px] border bg-transparent px-4 py-2.5" style={{ borderColor: BORDER }}>
              <div>
                <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>AD SPACE</div>
                <div className="mt-0.5 text-[13px] font-black" style={{ color: INK }}>スポンサー広告枠</div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Previous ad"
                  onClick={() => moveAd("prev")}
                  className="flex h-7 w-7 items-center justify-center rounded-full border text-[12px] font-black"
                  style={{ borderColor: BORDER, background: "transparent", color: INK }}
                >
                  ←
                </button>
                <button
                  type="button"
                  aria-label="Next ad"
                  onClick={() => moveAd("next")}
                  className="flex h-7 w-7 items-center justify-center rounded-full border text-[12px] font-black"
                  style={{ borderColor: BORDER, background: "transparent", color: INK }}
                >
                  →
                </button>
                <span className="rounded-full px-2.5 py-0.5 text-[9px] font-black tracking-[0.14em]" style={{ background: YELLOW, color: INK }}>AUTO 4S</span>
              </div>
            </div>

            {[0, 1].map((offset) => {
              const idx = (adIndex + offset) % Math.max(adCarouselItems.length, 1);
              const ad = adCarouselItems[idx] ?? heroPromotion;
              return (
                <Link
                  key={ad?.id ?? offset}
                  href={ad?.linkUrl ?? promotionHref(ad)}
                  className="block overflow-hidden rounded-[4px] border bg-transparent transition-shadow hover:shadow-md"
                  style={{ borderColor: BORDER }}
                >
                  <div className="relative aspect-[5/3]" style={{ background: SOFT_PINK }}>
                    {ad?.imageKey ? (
                      <Image src={ad.imageKey} alt={ad.title} fill className="object-cover opacity-90" sizes="300px" />
                    ) : (
                      <div className="flex h-full items-center justify-center" style={{ ...headingEn, color: INK, fontSize: 20 }}>AD</div>
                    )}
                  </div>
                  <div className="border-t px-3 py-2.5" style={{ borderColor: "rgba(255,255,255,0.03)", background: "rgba(255,255,255,0.02)" }}>
                    <div className="text-[9px] font-black tracking-[0.14em]" style={{ color: PINK }}>
                      {formatPostDate(ad?.displayStart)}
                    </div>
                    <div className="mt-1 text-[13px] font-black leading-5 line-clamp-1" style={{ color: INK }}>
                      {ad?.title ?? "スポンサー広告"}
                    </div>
                    <div className="mt-0.5 text-[11px] leading-4 line-clamp-1" style={{ color: INK, opacity: 0.65 }}>
                      {ad?.summary ?? ""}
                    </div>
                  </div>
                </Link>
              );
            })}

            <div className="flex justify-center gap-1.5">
              {adCarouselItems.map((item, index) => (
                <span
                  key={item.id}
                  className="block h-1.5 rounded-full transition-all"
                  style={{
                    width: index === adIndex ? 22 : 8,
                    background: index === adIndex ? PINK : "rgba(255,255,255,0.15)",
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
