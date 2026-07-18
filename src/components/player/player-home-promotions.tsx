"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import type { Promotion } from "@/lib/mock-store/types";
import { BORDER, INK, PINK, SURFACE_MUTED } from "@/lib/theme";

function formatDate(value: string | undefined) {
  return value ? value.replace(/-/g, ".") : "";
}

function getPeriod(promotion: Promotion) {
  const start = formatDate(promotion.displayStart);
  const end = formatDate(promotion.displayEnd);

  if (start && end) return `${start} — ${end}`;
  if (start) return `${start} —`;
  if (end) return `— ${end}`;
  return "";
}

export function PlayerHomePromotions() {
  const { locale } = useI18n();
  const [promotions, setPromotions] = useState<Promotion[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    fetch("/api/content/published", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error("Failed to fetch promotions");
        return response.json();
      })
      .then((items: Promotion[]) => {
        if (!Array.isArray(items)) throw new Error("Invalid promotions response");

        setPromotions(
          items
            .filter((item) => item.kind === "promo")
            .sort(
              (a, b) =>
                (a.sortOrder ?? Number.MAX_SAFE_INTEGER) -
                (b.sortOrder ?? Number.MAX_SAFE_INTEGER),
            ),
        );
        setFailed(false);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setPromotions([]);
        setFailed(true);
      });

    return () => controller.abort();
  }, []);

  const heading =
    locale === "en"
      ? "Promotions"
      : locale === "zh"
        ? "推广活动"
        : locale === "hk"
          ? "推廣活動"
          : locale === "ko"
            ? "프로모션"
            : "実施中のプロモーション";

  const description =
    locale === "en"
      ? "See all promotions currently available."
      : locale === "zh"
        ? "查看当前公开的全部推广活动。"
        : locale === "hk"
          ? "查看目前公開的全部推廣活動。"
          : locale === "ko"
            ? "현재 공개 중인 모든 프로모션을 확인하세요."
            : "";

  return (
    <section
      className="mb-6 rounded-[6px] border p-5"
      style={{ borderColor: BORDER, background: "transparent" }}
      aria-labelledby="player-home-promotions-title"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
            PROMOTIONS
          </div>
          <h2 id="player-home-promotions-title" className="mt-2 text-[20px] font-black">
            {heading}
          </h2>
          {description && (
            <p className="mt-1 text-[12px] leading-5" style={{ color: INK, opacity: 0.62 }}>
              {description}
            </p>
          )}
        </div>

        {promotions !== null && !failed && (
          <span
            className="flex h-8 min-w-8 shrink-0 items-center justify-center rounded-full px-2 text-[12px] font-black"
            style={{ background: SURFACE_MUTED, color: INK }}
            aria-label={`${promotions.length}`}
          >
            {promotions.length}
          </span>
        )}
      </div>

      {promotions === null && (
        <div className="mt-5 grid gap-3" aria-label="Loading promotions">
          {[0, 1].map((item) => (
            <div
              key={item}
              className="h-28 animate-pulse rounded-[5px]"
              style={{ background: "rgba(255,255,255,0.05)" }}
            />
          ))}
        </div>
      )}

      {failed && (
        <p className="mt-5 text-[12px] font-bold" style={{ color: "#FF808B" }}>
          {locale === "en"
            ? "Promotions could not be loaded."
            : locale === "zh"
              ? "无法加载推广活动。"
              : locale === "hk"
                ? "無法載入推廣活動。"
                : locale === "ko"
                  ? "프로모션을 불러오지 못했습니다."
                  : "プロモーションを読み込めませんでした。"}
        </p>
      )}

      {promotions !== null && !failed && promotions.length === 0 && (
        <p
          className="mt-5 rounded-[5px] border px-4 py-5 text-center text-[12px] font-bold"
          style={{ borderColor: BORDER, color: INK, opacity: 0.62 }}
        >
          {locale === "en"
            ? "There are no promotions available right now."
            : locale === "zh"
              ? "当前没有公开的推广活动。"
              : locale === "hk"
                ? "目前沒有公開的推廣活動。"
                : locale === "ko"
                  ? "현재 공개 중인 프로모션이 없습니다."
                  : "現在公開中のプロモーションはありません。"}
        </p>
      )}

      {promotions !== null && promotions.length > 0 && (
        <div className="mt-5 grid gap-4">
          {promotions.map((promotion) => {
            const period = getPeriod(promotion);

            return (
              <Link
                key={promotion.id}
                href={`/promotions/${promotion.id}`}
                className="group overflow-hidden rounded-[5px] border transition-colors"
                style={{ borderColor: BORDER, background: "rgba(255,255,255,0.02)" }}
              >
                {promotion.imageKey ? (
                  <div className="relative aspect-[16/8] overflow-hidden">
                    <Image
                      src={promotion.imageKey}
                      alt=""
                      fill
                      sizes="(max-width: 640px) 100vw, 600px"
                      className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                  </div>
                ) : (
                  <div
                    className="flex aspect-[16/6] items-center justify-center"
                    style={{
                      background:
                        "linear-gradient(135deg, rgba(199,80,112,0.25), rgba(255,255,255,0.03))",
                    }}
                  >
                    <span className="text-[11px] font-black tracking-[0.2em]" style={{ color: PINK }}>
                      PROMOTION
                    </span>
                  </div>
                )}

                <div className="p-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[9px] font-black tracking-[0.16em]" style={{ color: PINK }}>
                      PROMO
                    </span>
                    {period && (
                      <span className="text-[10px] tabular-nums" style={{ color: INK, opacity: 0.45 }}>
                        {period}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-2 text-[15px] font-black leading-6" style={{ color: INK }}>
                    {promotion.title}
                  </h3>
                  {promotion.summary && (
                    <p className="mt-1 text-[12px] leading-5" style={{ color: INK, opacity: 0.66 }}>
                      {promotion.summary}
                    </p>
                  )}
                  <div className="mt-3 text-right text-[11px] font-black tracking-[0.08em]" style={{ color: PINK }}>
                    {locale === "en" ? "VIEW DETAILS" : "詳細を見る"} →
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
