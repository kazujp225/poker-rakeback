"use client";

import Link from "next/link";
import Image from "next/image";
import { useRef } from "react";
import { INK, PINK, YELLOW, headingEn } from "@/lib/theme";
import { formatJstDate } from "@/lib/mock-store/selectors";
import type { Promotion } from "@/lib/mock-store/types";

function formatPostDate(iso: string | undefined): string {
  if (!iso) return "";
  return formatJstDate(iso).replace(/\//g, ".");
}

export function CarouselCard({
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

export function SwipeCarousel({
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
