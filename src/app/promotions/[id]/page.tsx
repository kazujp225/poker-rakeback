"use client";

// プロモ / 広告の詳細ページ。
// - antscr.co.jp デザイン言語: 白地 + warm black (#241916) + pink accent (#E4007F) + yellow (#FAEE00)
// - Libre Franklin イタリック大見出しと tabular-nums のメタ
// - 下部固定CTAは pink(promo) / dark(ad) で色を分ける

import Link from "next/link";
import Image from "next/image";
import { use } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { formatJstDate } from "@/lib/mock-store/selectors";
import type { Promotion } from "@/lib/mock-store/types";

type MetaRow = { label: string; value: string };

const INK = "#241916";
const PINK = "#e4007f";
const YELLOW = "#faee00";

const headingEn = {
  fontFamily: '"Libre Franklin", sans-serif',
  fontStyle: "italic" as const,
  fontWeight: 900 as const,
  letterSpacing: "-0.02em",
  lineHeight: 0.95,
} as const;

function getKindConfig(kind: Promotion["kind"]) {
  if (kind === "promo") {
    return {
      eyebrow: "WORKS / PROMOTION",
      indexLabel: "#01",
      enTitle: "PROMO.",
      ctaLabel: "ENTRY / プロモに申し込む",
      ctaBg: PINK,
      ctaFg: "#fff",
    } as const;
  }
  return {
    eyebrow: "JOURNAL / AD",
    indexLabel: "#02",
    enTitle: "AD SLOT.",
    ctaLabel: "CONTACT / 広告主へ問い合わせ",
    ctaBg: INK,
    ctaFg: YELLOW,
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
  if (item.period) rows.push({ label: "PERIOD", value: item.period });
  if (item.rooms) rows.push({ label: "ROOMS", value: item.rooms });
  if (item.sponsorName) rows.push({ label: "SPONSOR", value: item.sponsorName });
  rows.push({ label: "PLACEMENT", value: placementLabel[item.placement] });
  if (item.displayStart) rows.push({ label: "START", value: formatJstDate(item.displayStart) });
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
      <div className="min-h-screen" style={{ background: "#fff", color: INK }}>
        <HeaderBar />
        <main className="mx-auto max-w-[640px] px-4 py-14">
          <span
            className="font-franklin tabular-nums text-[11px] tracking-widest"
            style={{ color: PINK, fontWeight: 700 }}
          >
            404 — NOT FOUND
          </span>
          <h1 className="mt-2" style={{ ...headingEn, color: INK, fontSize: "clamp(44px, 14vw, 72px)" }}>
            NOT
            <br />FOUND.
          </h1>
          <p className="text-[13px] leading-7 mt-4 mb-6" style={{ color: INK, opacity: 0.8 }}>
            ID: {id} のプロモ / 広告は存在しません。すでに掲載終了している可能性があります。
          </p>
          <Link
            href="/"
            className="inline-flex h-12 items-center justify-between px-4 font-franklin italic font-black"
            style={{
              background: INK,
              color: YELLOW,
              fontSize: 14,
              letterSpacing: "0.04em",
              minWidth: 240,
              border: `1px solid ${INK}`,
            }}
          >
            <span>← BACK TO TOP</span>
            <span>→</span>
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
  const bg = item.kind === "promo" ? "#fff" : INK;
  const fg = item.kind === "promo" ? INK : "#fff";
  const accent = item.kind === "promo" ? PINK : YELLOW;

  return (
    <div className="min-h-screen" style={{ background: bg, color: fg }}>
      <HeaderBar invert={item.kind === "ad"} />

      {/* Hero */}
      <section className="relative">
        <div className="mx-auto max-w-[640px] px-4 pt-8 pb-6">
          <span
            className="font-franklin tabular-nums text-[11px] tracking-widest"
            style={{ color: accent, fontWeight: 700 }}
          >
            {config.indexLabel} — {config.eyebrow}
          </span>
          <h1
            className="mt-2"
            style={{ ...headingEn, color: fg, fontSize: "clamp(40px, 12vw, 68px)" }}
          >
            {config.enTitle}
          </h1>
          <h2
            className="mt-3 text-[20px] font-bold leading-tight"
            style={{ color: fg }}
          >
            {item.title}
          </h2>
          {item.summary && (
            <p
              className="mt-3 text-[14px] leading-relaxed"
              style={{ color: fg, opacity: 0.85 }}
            >
              {item.summary}
            </p>
          )}

          {item.imageKey && (
            <div
              className="relative mt-6 overflow-hidden"
              style={{
                aspectRatio: "16 / 9",
                border: `1px solid ${fg}`,
              }}
            >
              <Image
                src={item.imageKey}
                alt={item.title}
                fill
                sizes="(max-width:640px) 100vw, 640px"
                className="object-cover"
                priority
              />
            </div>
          )}
        </div>
      </section>

      {/* Meta DL */}
      {metaRows.length > 0 && (
        <section
          className="border-y"
          style={{ borderColor: fg }}
        >
          <dl className="mx-auto max-w-[640px] px-4 py-4 divide-y" style={{ borderColor: fg }}>
            {metaRows.map((row, idx) => (
              <div
                key={row.label}
                className="grid grid-cols-[88px_1fr] gap-3 py-3"
                style={{ borderTop: idx === 0 ? undefined : `1px dashed ${fg}` }}
              >
                <dt
                  className="font-franklin tabular-nums text-[11px] tracking-widest"
                  style={{ color: accent, fontWeight: 700 }}
                >
                  {row.label}
                </dt>
                <dd
                  className="text-[13px] leading-6 break-words"
                  style={{ color: fg }}
                >
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {/* Body */}
      <article
        className="mx-auto max-w-[640px] px-4 pt-8"
        style={{ paddingBottom: 160 }}
      >
        {item.body && (
          <section>
            <span
              className="font-franklin tabular-nums text-[11px] tracking-widest"
              style={{ color: accent, fontWeight: 700 }}
            >
              #A — DETAIL
            </span>
            <h3
              className="mt-1 mb-3"
              style={{ ...headingEn, color: fg, fontSize: 28 }}
            >
              ABOUT.
            </h3>
            <p
              className="text-[14px] leading-[1.9]"
              style={{ whiteSpace: "pre-wrap", color: fg }}
            >
              {item.body}
            </p>
          </section>
        )}

        {item.terms && item.terms.length > 0 && (
          <section className="mt-10">
            <span
              className="font-franklin tabular-nums text-[11px] tracking-widest"
              style={{ color: accent, fontWeight: 700 }}
            >
              #B — TERMS
            </span>
            <h3
              className="mt-1 mb-3"
              style={{ ...headingEn, color: fg, fontSize: 28 }}
            >
              NOTES.
            </h3>
            <ul className="space-y-2 text-[13px] leading-7">
              {item.terms.map((term, idx) => (
                <li key={idx} className="flex gap-3">
                  <span
                    className="font-franklin tabular-nums text-[11px] mt-[2px]"
                    style={{ color: accent, fontWeight: 700 }}
                  >
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <span style={{ color: fg }}>{term}</span>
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
          background: "#fff",
          borderTop: `1px solid ${INK}`,
        }}
      >
        <div className="mx-auto max-w-[640px] px-4 py-3 flex flex-col gap-2">
          <Link
            href={ctaHref}
            className="inline-flex h-12 items-center justify-between px-4 font-franklin italic font-black"
            style={{
              background: config.ctaBg,
              color: config.ctaFg,
              fontSize: 14,
              letterSpacing: "0.04em",
              border: `1px solid ${INK}`,
            }}
          >
            <span>{config.ctaLabel}</span>
            <span>→</span>
          </Link>
          <Link
            href="/"
            className="inline-flex h-9 items-center text-[12px] font-franklin italic font-bold"
            style={{ color: INK }}
          >
            ← BACK TO TOP
          </Link>
        </div>
      </div>
    </div>
  );
}

function HeaderBar({ invert = false }: { invert?: boolean }) {
  const bg = invert ? INK : "rgba(255,255,255,0.96)";
  const border = invert ? "#fff" : INK;
  const fg = invert ? "#fff" : INK;
  return (
    <header
      className="sticky top-0 z-40"
      style={{
        background: bg,
        backdropFilter: "saturate(140%) blur(8px)",
        borderBottom: `1px solid ${border}`,
      }}
    >
      <div className="mx-auto max-w-[640px] px-4 h-14 flex items-center justify-between">
        <Link
          href="/"
          className="flex items-center gap-2 font-franklin italic font-black text-[18px]"
          style={{ color: fg, letterSpacing: "-0.02em" }}
        >
          <span className="ants-bob inline-block w-[26px] h-[26px] relative">
            <Image src="/antscr/m-ant01.png" alt="" fill className="object-contain" />
          </span>
          rakeback
        </Link>
        <Link
          href="/"
          className="font-franklin italic font-bold text-[12px] tracking-widest"
          style={{ color: invert ? YELLOW : PINK }}
        >
          ← BACK
        </Link>
      </div>
    </header>
  );
}
