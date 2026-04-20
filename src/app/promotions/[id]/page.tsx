"use client";

// プロモ / 広告の詳細ページ。
// - /promotions/[id] で state.promotions から該当アイテムを取り出し表示
// - kind=promo / ad の共通テンプレート、色・eyebrow・CTAだけ kind で切替
// - モバイル特化（max-w-[560px] の縦1カラム）
// - 下部固定 CTA と被らないよう本文側に padding-bottom 180px

import Link from "next/link";
import Image from "next/image";
import { use } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { formatJstDate } from "@/lib/mock-store/selectors";
import type { Promotion } from "@/lib/mock-store/types";

type MetaRow = { label: string; value: string };

const INK = "#2B2118";
const YELLOW_BG = "#FFF5CC";
const YELLOW_DEEP = "#FFC107";
const YELLOW_ACCENT = "#FF9F1C";

function getKindConfig(kind: Promotion["kind"]) {
  if (kind === "promo") {
    return {
      eyebrow: "PROMOTION",
      heroGradient: `linear-gradient(135deg, ${YELLOW_DEEP}, ${YELLOW_ACCENT})`,
      ctaLabel: "🍌 プロモに申し込む",
      ctaColor: INK,
      ctaTextColor: "#FFD84D",
    } as const;
  }
  return {
    eyebrow: "AD SLOT",
    heroGradient: `linear-gradient(135deg, ${YELLOW_ACCENT}, #E76F51)`,
    ctaLabel: "📨 広告主へ問い合わせる",
    ctaColor: INK,
    ctaTextColor: "#FFD84D",
  } as const;
}

function getPromoCtaHref(isPlayerLoggedIn: boolean): string {
  return isPlayerLoggedIn ? "/player/profile" : "/signup";
}

const placementLabel: Record<Promotion["placement"], string> = {
  top_hero: "トップページ ヒーロースロット",
  inline: "インライン",
  sidebar: "サイドバー",
};

function buildMetaRows(item: Promotion): MetaRow[] {
  const rows: MetaRow[] = [];
  if (item.period) rows.push({ label: "期間", value: item.period });
  if (item.rooms) rows.push({ label: "対象店舗", value: item.rooms });
  if (item.sponsorName) rows.push({ label: "スポンサー", value: item.sponsorName });
  rows.push({ label: "配信面", value: placementLabel[item.placement] });
  if (item.displayStart) rows.push({ label: "掲載日", value: formatJstDate(item.displayStart) });
  return rows;
}

export default function PromotionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { state } = useMockStore();

  const item = state.promotions.find((p) => p.id === id);

  if (!item) {
    return (
      <div
        className="min-h-screen"
        style={{ background: YELLOW_BG }}
      >
        <header
          className="backdrop-blur"
          style={{
            backgroundColor: "rgba(255, 245, 204, 0.92)",
            borderBottom: `3px solid ${INK}`,
          }}
        >
          <div className="mx-auto max-w-[560px] px-4 h-14 flex items-center justify-between">
            <Link href="/" className="text-[15px] font-black" style={{ color: INK }}>
              🍌 Poker Rakeback
            </Link>
            <Link
              href="/"
              className="text-[12px] font-black hover:underline"
              style={{ color: "#E76F51" }}
            >
              一覧へ戻る
            </Link>
          </div>
        </header>

        <main className="mx-auto max-w-[560px] px-4 py-10">
          <h1 className="text-[20px] font-black mb-2" style={{ color: INK }}>
            🙈 見つかりません
          </h1>
          <p className="text-[13px] leading-6 mb-6" style={{ color: "#6b4a1c" }}>
            ID: {id} のプロモ / 広告は存在しません。すでに掲載終了している可能性があります。
          </p>
          <Link
            href="/"
            className="inline-flex items-center justify-center h-11 px-4 rounded-[10px] text-[14px] font-black"
            style={{
              background: YELLOW_DEEP,
              color: INK,
              border: `2px solid ${INK}`,
              boxShadow: `3px 3px 0 ${INK}`,
            }}
          >
            一覧に戻る
          </Link>
        </main>
      </div>
    );
  }

  const config = getKindConfig(item.kind);
  const metaRows = buildMetaRows(item);
  const isPlayerLoggedIn = state.auth.role === "player";
  const ctaHref =
    item.kind === "promo" ? getPromoCtaHref(isPlayerLoggedIn) : "#";

  return (
    <div
      className="min-h-screen"
      style={{
        background: `radial-gradient(circle at 30% 10%, #FFF0A3 0%, ${YELLOW_BG} 40%, #FFFDEB 100%)`,
      }}
    >
      {/* ヘッダー */}
      <header
        className="sticky top-0 z-40 backdrop-blur"
        style={{
          backgroundColor: "rgba(255, 245, 204, 0.92)",
          borderBottom: `3px solid ${INK}`,
        }}
      >
        <div className="mx-auto max-w-[560px] px-4 h-14 flex items-center justify-between">
          <Link
            href="/"
            className="text-[15px] font-black flex items-center gap-1"
            style={{ color: INK }}
          >
            <span className="pop-sway inline-block">🍌</span>
            Poker Rakeback
          </Link>
          <Link
            href="/"
            className="text-[12px] font-black hover:underline"
            style={{ color: "#E76F51" }}
          >
            一覧へ戻る
          </Link>
        </div>
      </header>

      {/* Hero */}
      <div className="relative overflow-hidden" style={{ background: config.heroGradient }}>
        {/* ドット背景 */}
        <div
          className="absolute inset-0 opacity-30 pointer-events-none"
          style={{
            backgroundImage:
              "radial-gradient(circle, rgba(255,255,255,0.4) 1.5px, transparent 2px)",
            backgroundSize: "18px 18px",
          }}
          aria-hidden
        />
        <div className="relative mx-auto max-w-[560px] px-4 py-7">
          <span
            className="pop-pulse inline-block text-[11px] tracking-[0.12em] font-black px-3 py-1 rounded-full"
            style={{
              background: "#fff",
              color: INK,
              border: `2px solid ${INK}`,
            }}
          >
            {config.eyebrow}
            {item.sponsorName ? ` / ${item.sponsorName}` : ""}
          </span>
          <h1
            className="mt-3"
            style={{
              fontStyle: "italic",
              fontWeight: 900,
              textTransform: "uppercase",
              fontSize: "22px",
              lineHeight: 1.2,
              color: INK,
            }}
          >
            {item.title}
          </h1>

          {item.imageKey && (
            <div
              className="pop-pop-card relative mt-5 overflow-hidden rounded-[18px]"
              style={{
                aspectRatio: "16 / 9",
                border: `3px solid ${INK}`,
                boxShadow: `6px 6px 0 ${INK}`,
                transform: "rotate(-0.8deg)",
              }}
            >
              <Image
                src={item.imageKey}
                alt={item.title}
                fill
                sizes="(max-width:560px) 100vw, 560px"
                className="object-cover"
                priority
              />
              <div
                className="pop-shimmer absolute inset-0 pointer-events-none"
                aria-hidden
              />
            </div>
          )}
        </div>
      </div>

      {/* 本文 */}
      <article
        className="mx-auto max-w-[560px] px-4 pt-5"
        style={{ paddingBottom: 180 }}
      >
        {item.summary && (
          <p className="text-[14px] leading-7 font-bold" style={{ color: INK }}>
            {item.summary}
          </p>
        )}

        {metaRows.length > 0 && (
          <div
            className="mt-4 bg-white rounded-[14px] p-4"
            style={{
              border: `2px solid ${INK}`,
              boxShadow: `4px 4px 0 ${YELLOW_DEEP}`,
            }}
          >
            <dl className="text-[13px]">
              {metaRows.map((row, idx) => (
                <div
                  key={row.label}
                  className={
                    idx === 0
                      ? "flex flex-col gap-1"
                      : "mt-3 pt-3 flex flex-col gap-1"
                  }
                  style={idx === 0 ? {} : { borderTop: "1px dashed #e9d98a" }}
                >
                  <dt
                    className="text-[11px] font-black tracking-[0.04em]"
                    style={{ color: YELLOW_ACCENT }}
                  >
                    {row.label}
                  </dt>
                  <dd
                    className="text-[13px] leading-6 break-words"
                    style={{ color: INK }}
                  >
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}

        {item.body && (
          <section className="mt-6">
            <h2 className="text-[17px] font-black mb-2 flex items-center gap-2" style={{ color: INK }}>
              <span className="pop-bounce">📝</span>詳細
            </h2>
            <p
              className="text-[14px] leading-7"
              style={{ whiteSpace: "pre-wrap", color: "#3a2a12" }}
            >
              {item.body}
            </p>
          </section>
        )}

        {item.terms && item.terms.length > 0 && (
          <section className="mt-6">
            <h2 className="text-[17px] font-black mb-2 flex items-center gap-2" style={{ color: INK }}>
              <span className="pop-wiggle">⚠️</span>注意事項
            </h2>
            <ul
              className="rounded-[14px] p-4 space-y-2 text-[13px] leading-6"
              style={{
                background: "#fff",
                border: `2px solid ${INK}`,
                color: "#3a2a12",
              }}
            >
              {item.terms.map((term, idx) => (
                <li key={idx} className="flex gap-2">
                  <span style={{ color: YELLOW_ACCENT }} className="font-black">
                    ●
                  </span>
                  <span>{term}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </article>

      {/* 下部固定 CTA */}
      <div
        className="fixed bottom-0 left-0 right-0"
        style={{
          background: YELLOW_BG,
          borderTop: `3px solid ${INK}`,
          boxShadow: "0 -4px 12px rgba(255, 159, 28, 0.2)",
        }}
      >
        <div className="mx-auto max-w-[560px] px-4 py-3 flex flex-col items-stretch gap-2">
          <Link
            href={ctaHref}
            className="inline-flex items-center justify-center h-12 rounded-[10px] text-[15px] font-black pop-pulse"
            style={{
              backgroundColor: config.ctaColor,
              color: config.ctaTextColor,
              border: `2px solid ${INK}`,
              boxShadow: `4px 4px 0 rgba(0,0,0,0.25)`,
              letterSpacing: ".03em",
            }}
          >
            {config.ctaLabel}
          </Link>
          <Link
            href="/"
            className="inline-flex items-center justify-center h-9 text-[12px] font-black hover:underline"
            style={{ color: "#E76F51" }}
          >
            ← 一覧に戻る
          </Link>
        </div>
      </div>
    </div>
  );
}
