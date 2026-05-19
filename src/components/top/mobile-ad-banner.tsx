"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { INK, PINK, SURFACE_MUTED, headingEn, BORDER } from "@/lib/theme";
import type { Promotion } from "@/lib/mock-store/types";

export function MobileAdBanner({ ads }: { ads: Promotion[] }) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (ads.length <= 1) return;
    const timer = setInterval(() => {
      setIndex((prev) => (prev + 1) % ads.length);
    }, 4000);
    return () => clearInterval(timer);
  }, [ads.length]);

  if (ads.length === 0) return null;

  const current = ads[index];

  return (
    <section className="px-4 py-3">
      <div
        className="mx-auto max-w-[820px] overflow-hidden rounded-[6px] border"
        style={{ borderColor: BORDER, background: "transparent" }}
      >
        <div className="flex items-center justify-between px-4 pt-3 pb-2">
          <div className="flex items-center gap-2">
            <span
              className="inline-block rounded-full px-2.5 py-0.5 text-[9px] font-black tracking-[0.18em]"
              style={{ background: SURFACE_MUTED, color: INK }}
            >
              AD
            </span>
            <span className="text-[10px] font-black tracking-[0.14em]" style={{ color: PINK }}>
              SPONSOR
            </span>
          </div>
          <div className="flex items-center gap-2">
            {ads.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Previous ad"
                  onClick={() => setIndex((prev) => (prev - 1 + ads.length) % ads.length)}
                  className="flex h-7 w-7 items-center justify-center rounded-full border text-[12px] font-black"
                  style={{ borderColor: "rgba(255,255,255,0.05)", color: INK }}
                >
                  &larr;
                </button>
                <button
                  type="button"
                  aria-label="Next ad"
                  onClick={() => setIndex((prev) => (prev + 1) % ads.length)}
                  className="flex h-7 w-7 items-center justify-center rounded-full border text-[12px] font-black"
                  style={{ borderColor: "rgba(255,255,255,0.05)", color: INK }}
                >
                  &rarr;
                </button>
              </>
            )}
            <span className="text-[9px] font-black tracking-[0.1em]" style={{ color: INK, opacity: 0.35 }}>
              {index + 1}/{ads.length}
            </span>
          </div>
        </div>

        <Link
          href={current.linkUrl ?? `/promotions/${current.id}`}
          className="block px-3 pb-3"
        >
          <div className="overflow-hidden rounded-[4px] border" style={{ borderColor: "rgba(36,25,22,0.12)" }}>
            <div className="relative aspect-[2/1]">
              {current.imageKey ? (
                <Image
                  src={current.imageKey}
                  alt={current.title}
                  fill
                  sizes="(max-width: 768px) 100vw, 600px"
                  className="object-cover"
                />
              ) : (
                <div
                  className="flex h-full items-center justify-center"
                  style={{ background: `linear-gradient(135deg, ${SURFACE_MUTED}, ${PINK})` }}
                >
                  <span style={{ ...headingEn, color: "#FFF8F6", fontSize: 22 }}>AD</span>
                </div>
              )}
            </div>
            <div className="border-t px-3.5 py-3" style={{ borderColor: "rgba(255,255,255,0.05)" }}>
              <h3 className="text-[14px] font-black leading-5" style={{ color: INK }}>
                {current.title}
              </h3>
              {current.summary && (
                <p className="mt-1 text-[12px] leading-5 line-clamp-2" style={{ color: INK, opacity: 0.6 }}>
                  {current.summary}
                </p>
              )}
            </div>
          </div>
        </Link>

        {ads.length > 1 && (
          <div className="flex justify-center gap-1.5 pb-3">
            {ads.map((ad, i) => (
              <button
                key={ad.id}
                type="button"
                aria-label={`Ad ${i + 1}`}
                onClick={() => setIndex(i)}
                className="block h-1.5 rounded-full transition-all"
                style={{
                  width: i === index ? 20 : 8,
                  background: i === index ? PINK : "rgba(255,255,255,0.1)",
                }}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
