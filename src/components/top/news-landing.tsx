"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { BrandLogo } from "@/components/brand-logo";
import { SiteHeader } from "@/components/top/site-header";
import { SiteFooter } from "@/components/top/site-footer";
import { ArticleBrowser } from "@/components/top/article-browser";
import {
  CompactArticleRow,
  EmptyNotice,
  FeaturedArticleCard,
  TournamentCard,
} from "@/components/top/news-cards";
import type { NewsArticle, NewsCategory, TournamentItem } from "@/lib/news";

// ログイン前トップページ。
// まず海外ポーカーのニュースサイトとして見せ、その後に会員限定特典と
// マイページ機能を案内する構成にする。

const YELLOW = "var(--accent)";
const BORDER = "rgba(var(--overlay-rgb),0.10)";

function SectionHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description?: string;
}) {
  return (
    <div className="mb-6">
      <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: "var(--accent-ink)" }}>
        {eyebrow}
      </p>
      <h2 className="mt-1 text-[22px] font-black text-[color:var(--ink)] sm:text-[28px]">{title}</h2>
      {description && <p className="mt-2 max-w-3xl text-[13px] leading-6 text-[color:var(--ink-3)]">{description}</p>}
    </div>
  );
}

const HOW_IT_WORKS = [
  "会員登録",
  "マイページへログイン",
  "利用する会員限定特典を選択",
  "プレイ前にサイトから申し込む",
  "稼働予定を確認する",
  "提携ポーカールームでプレイする",
  "稼働実績に基づいてポイントが計算される",
];

const MYPAGE_FEATURES = [
  {
    title: "会員限定特典への申込み",
    body: "利用したい会員限定特典を選び、プレイ前にサイトから申し込むことができます。",
  },
  {
    title: "稼働管理",
    body: "申し込んだ内容に基づき、稼働予定、稼働先、実際の稼働時間、過去の稼働履歴を確認できます。",
  },
  {
    title: "ポイント管理",
    body: "稼働実績に基づいて計算されたポイントの残高、獲得予定、付与履歴、利用履歴を確認できます。",
  },
];

// アイコンは文字色（currentColor）で塗る。
const ICON_PROPS = { width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

const HERO_FEATURES = [
  {
    label: "特典申込",
    icon: (
      <svg {...ICON_PROPS}>
        <rect x="3" y="8" width="18" height="4" rx="1" />
        <path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" />
        <path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5" />
      </svg>
    ),
  },
  {
    label: "稼働記録",
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M6 20v-6M12 20V10M18 20V4" />
      </svg>
    ),
  },
  {
    label: "ポイント確認",
    icon: (
      <svg {...ICON_PROPS}>
        <ellipse cx="12" cy="6" rx="7" ry="3" />
        <path d="M5 6v6c0 1.66 3.13 3 7 3s7-1.34 7-3V6M5 12v6c0 1.66 3.13 3 7 3s7-1.34 7-3v-6" />
      </svg>
    ),
  },
];

// ファーストビュー右側のマイページ表示イメージ（実データではない）。
function MyPagePreview() {
  return (
    <figure
      className="relative mx-auto w-full max-w-[380px] rounded-[22px] border p-5 text-white shadow-2xl backdrop-blur-md sm:p-6"
      style={{ borderColor: "rgba(255,255,255,0.18)", background: "rgba(20,20,22,0.62)" }}
      aria-label="マイページの表示イメージ"
    >
      <div className="flex items-center justify-between">
        <p className="text-[15px] font-black tracking-[0.12em]">MY PAGE</p>
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15" aria-hidden="true">
          <svg {...ICON_PROPS} width={20} height={20}>
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21a8 8 0 0 1 16 0" />
          </svg>
        </span>
      </div>

      <div className="mt-4 flex items-center gap-4 rounded-[14px] border px-4 py-4" style={{ borderColor: "rgba(255,255,255,0.14)", background: "rgba(255,255,255,0.05)" }}>
        <BrandLogo size={64} />
        <div className="min-w-0 flex-1">
          <p className="text-[34px] font-black leading-none tabular-nums" style={{ color: YELLOW }}>
            3,250<span className="ml-1 text-[18px]">pt</span>
          </p>
          <p className="mt-1.5 text-[13px] text-white/80">Banana Point</p>
        </div>
        <span className="text-white/60" aria-hidden="true">›</span>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        {[
          { label: "今月の稼働", value: "12", unit: "時間", icon: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></> },
          { label: "申込中の特典", value: "2", unit: "件", icon: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></> },
        ].map((tile) => (
          <div key={tile.label} className="flex items-center gap-2.5 rounded-[14px] border px-3 py-3" style={{ borderColor: "rgba(255,255,255,0.14)", background: "rgba(255,255,255,0.05)" }}>
            <svg {...ICON_PROPS} width={26} height={26} className="shrink-0 text-white/85">{tile.icon}</svg>
            <div className="min-w-0">
              <p className="text-[11px] text-white/75">{tile.label}</p>
              <p className="text-[22px] font-black leading-tight tabular-nums">
                {tile.value}<span className="ml-0.5 text-[13px]">{tile.unit}</span>
              </p>
            </div>
          </div>
        ))}
      </div>

      <Link
        href="/login"
        className="mt-3 flex min-h-11 items-center justify-center rounded-[12px] border text-[14px] font-black"
        style={{ borderColor: "rgba(255,255,255,0.18)", color: YELLOW }}
      >
        詳細を見る <span className="ml-2" aria-hidden="true">›</span>
      </Link>
      <figcaption className="mt-2 text-center text-[10px] text-white/55">※ 画面は表示イメージです</figcaption>
    </figure>
  );
}

const FAQ = [
  {
    q: "Poker Bananaとは何ですか？",
    a: "海外ポーカーのニュースや大会情報を発信するとともに、会員限定特典への申込み、稼働時間、Poker Bananaポイントを管理するサービスです。",
  },
  {
    q: "ニュースや大会情報は登録せずに閲覧できますか？",
    a: "一般公開されているニュース、大会情報、特集記事は、会員登録をしなくても閲覧できます。",
  },
  {
    q: "会員限定特典を受けるにはどうすればよいですか？",
    a: "会員登録後、マイページへログインし、プレイ前に利用する特典へお申し込みください。",
  },
  {
    q: "サイトから申し込まずに店舗でプレイした場合も特典を受けられますか？",
    a: "受けられません。会員限定特典およびポイントを受け取るには、プレイ前に本サイトからのお申込みが必要です。",
  },
  {
    q: "マイページでは何を確認できますか？",
    a: "会員限定特典の申込み状況、稼働予定、実際の稼働時間、稼働履歴、ポイント残高・履歴を確認できます。",
  },
  {
    q: "ポイントはどのように計算されますか？",
    a: "申し込んだ会員限定特典の条件と、実際に記録された稼働時間に基づいて計算されます。",
  },
];

export function NewsLanding({
  featured,
  latestSide,
  news,
  features,
  tournaments,
  categories,
}: {
  featured: NewsArticle | null;
  latestSide: NewsArticle[];
  news: NewsArticle[];
  features: NewsArticle[];
  tournaments: TournamentItem[];
  categories: NewsCategory[];
}) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="min-h-screen bg-[color:var(--canvas)] font-sans text-[color:var(--ink-1)]">
      {/* ─── 1. ヘッダー ─── */}
      <SiteHeader />
      <main>

      {/* ─── 2. ファーストビュー ─── */}
      {/* 左にキャッチコピーと導線、右にマイページの表示イメージ。背景写真の上でも読めるよう常に濃色にする。 */}
      <section className="relative overflow-hidden bg-black">
        <div className="absolute inset-0">
          <Image
            src="/images/home-night-poker.png"
            alt=""
            fill
            priority
            sizes="100vw"
            className="object-cover object-left"
            aria-hidden="true"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-black/45 via-black/25 to-black/10" />
          <div className="absolute inset-0 bg-gradient-to-b from-black/15 via-transparent to-black/10" />
          {/* ページの地色へは下端の帯だけでなじませる（ライトテーマで文字の背後が明るくならないように） */}
          <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[color:var(--canvas)] to-transparent" />
        </div>

        <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 pb-14 pt-12 sm:px-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-12 lg:pb-24 lg:pt-20">
          <div className="min-w-0">
            <p className="text-[11px] font-black tracking-[0.16em] sm:text-[13px]" style={{ color: YELLOW }}>
              POKER BANANA｜海外ポーカー会員サービス
            </p>
            {/* スマホは句読点で自然に折り返す。sm 以上は各行（最長16文字）が1行に収まる大きさにする（訳文は折り返す）。
                lg の 476px は左右の余白・右カードの幅・間隔の合計。 */}
            <h1 className="mt-4 text-[clamp(26px,7.4vw,34px)] font-black leading-[1.3] text-white sm:text-[calc((100vw_-_48px)/16.5)] lg:text-[min(48px,calc((100vw_-_476px)/16.5))]">
              <span className="block">海外ポーカーを、もっとお得に。</span>
              <span className="block">特典・稼働・ポイントをひとつに。</span>
            </h1>
            <p className="text-phrase mt-5 max-w-2xl text-[14px] leading-7 text-white/85 sm:text-[17px] sm:leading-8">
              提携ポーカールームの会員限定特典に申し込み、稼働記録とBanana Pointをマイページで確認できます。
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:gap-4">
              <Link
                href="/login"
                className="inline-flex min-h-[3.25rem] items-center justify-center rounded-full px-8 text-[15px] font-black text-black transition-transform hover:-translate-y-0.5 sm:min-w-[15rem] sm:text-[17px]"
                style={{ background: YELLOW }}
              >
                マイページにログイン
              </Link>
              <Link
                href="/signup"
                className="inline-flex min-h-[3.25rem] items-center justify-center rounded-full border-2 px-8 text-[15px] font-black text-white transition-colors hover:bg-white/10 sm:min-w-[15rem] sm:text-[17px]"
                style={{ borderColor: YELLOW, background: "rgba(0,0,0,0.35)" }}
              >
                無料で会員登録
              </Link>
            </div>

            <ul className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3 text-[13px] font-bold text-white sm:text-[15px]" aria-label="マイページでできること">
              {HERO_FEATURES.map((feature, index) => (
                <li key={feature.label} className="flex items-center gap-2.5">
                  {index > 0 && <span className="mr-2.5 hidden h-6 w-px bg-white/25 sm:block" aria-hidden="true" />}
                  <span style={{ color: YELLOW }}>{feature.icon}</span>
                  {feature.label}
                </li>
              ))}
            </ul>

            <Link
              href="/news"
              className="mt-7 inline-flex min-h-6 items-center gap-1.5 border-b text-[13px] font-black sm:text-[15px]"
              style={{ color: YELLOW, borderColor: YELLOW }}
            >
              ニュース・大会情報を見る <span aria-hidden="true">→</span>
            </Link>
          </div>

          <MyPagePreview />
        </div>
      </section>

      {/* ─── 3. 注目ニュース ─── */}
      <section id="featured" className="scroll-mt-24 px-4 py-14 sm:px-6">
        <div className="mx-auto max-w-7xl">
          <SectionHeading eyebrow="FEATURED NEWS" title="注目ニュース" />
          {!featured ? (
            <EmptyNotice message="公開中のニュースはまだありません。" />
          ) : (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <FeaturedArticleCard article={featured} />
              <div className="flex flex-col gap-3">
                {latestSide.length === 0 ? (
                  <EmptyNotice message="ほかの記事はまだありません。" />
                ) : (
                  latestSide.map((article) => <CompactArticleRow key={article.id} article={article} />)
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ─── 4. 最新ニュース ─── */}
      <section id="latest" className="scroll-mt-24 px-4 py-14 sm:px-6">
        <div className="mx-auto max-w-7xl">
          <SectionHeading eyebrow="LATEST NEWS" title="海外ポーカー最新ニュース" />
          <ArticleBrowser
            articles={news}
            categories={categories}
            limit={6}
            emptyMessage="公開中のニュースはまだありません。"
          />
          {news.length > 6 && (
            <div className="mt-8 text-center">
              <Link
                href="/news"
                className="inline-flex min-h-12 items-center justify-center rounded-full border px-7 text-[13px] font-black text-[color:var(--ink)] transition-colors hover:bg-[color:rgba(var(--overlay-rgb),0.05)]"
                style={{ borderColor: BORDER }}
              >
                ニュースをもっと見る
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* ─── 5. 注目の海外大会 ─── */}
      <section id="events" className="scroll-mt-24 px-4 py-14 sm:px-6">
        <div className="mx-auto max-w-7xl">
          <SectionHeading
            eyebrow="UPCOMING EVENTS"
            title="注目の海外大会"
            description="アジアを中心に、これから開催される注目のポーカートーナメントをご紹介します。"
          />
          {tournaments.length === 0 ? (
            <EmptyNotice message="公開中の大会情報はまだありません。" />
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {tournaments.slice(0, 6).map((item) => (
                <TournamentCard key={item.id} item={item} />
              ))}
            </div>
          )}
          {tournaments.length > 6 && (
            <div className="mt-8 text-center">
              <Link
                href="/events"
                className="inline-flex min-h-12 items-center justify-center rounded-full border px-7 text-[13px] font-black text-[color:var(--ink)] transition-colors hover:bg-[color:rgba(var(--overlay-rgb),0.05)]"
                style={{ borderColor: BORDER }}
              >
                大会情報をもっと見る
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* ─── 6. 特集 ─── */}
      <section id="features" className="scroll-mt-24 px-4 py-14 sm:px-6">
        <div className="mx-auto max-w-7xl">
          <SectionHeading eyebrow="FEATURES" title="特集" />
          <ArticleBrowser
            articles={features}
            categories={categories}
            limit={6}
            emptyMessage="公開中の特集記事はまだありません。"
          />
        </div>
      </section>

      {/* ─── 7. 会員限定特典 ─── */}
      <section id="benefits" className="scroll-mt-24 px-4 py-14 sm:px-6">
        <div className="mx-auto max-w-7xl">
          <div
            className="relative overflow-hidden rounded-[6px] border"
            style={{ borderColor: "rgba(250,204,21,0.24)", background: "#0F1216" }}
          >
            {/* カードスート柄の背景。文字が読めるよう暗い層を重ねる */}
            <Image
              src="/images/pattern-card-suits.jpeg"
              alt=""
              fill
              sizes="(max-width: 1024px) 100vw, 1280px"
              className="object-cover"
              aria-hidden="true"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0"
              style={{
                background:
                  "linear-gradient(115deg, rgba(10,12,15,0.94) 0%, rgba(10,12,15,0.86) 45%, rgba(10,12,15,0.72) 100%)",
              }}
            />
            {/* 上辺の細い光 */}
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-px"
              style={{ background: "linear-gradient(90deg, transparent, rgba(250,204,21,0.85), transparent)" }}
            />

            <div className="relative grid gap-8 p-6 sm:p-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-center lg:gap-14">
              <div>
                <div className="flex items-center gap-3">
                  <span className="h-px w-8" style={{ background: YELLOW }} aria-hidden="true" />
                  <p className="text-[10px] font-black tracking-[0.22em]" style={{ color: YELLOW }}>
                    MEMBER BENEFITS
                  </p>
                </div>
                <h2 className="mt-3 text-[24px] font-black leading-tight text-white sm:text-[32px]">
                  Poker&nbsp;Banana&#8203;会員限定特典
                </h2>
                <p className="mt-4 max-w-2xl text-[14px] leading-8 text-white/85">
                  Poker Banana会員限定の特典をご用意しています。特典を受けるには、プレイ前にマイページへログインし、本サイトからのお申込みが必要です。
                </p>

                <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                  <Link
                    href="/benefits"
                    className="inline-flex min-h-12 items-center justify-center rounded-full px-7 text-[14px] font-black text-black transition-transform hover:-translate-y-0.5"
                    style={{ background: YELLOW, boxShadow: "0 10px 30px rgba(250,204,21,0.22)" }}
                  >
                    会員限定特典を見る
                  </Link>
                  <Link
                    href="/login"
                    className="inline-flex min-h-12 items-center justify-center rounded-full border px-7 text-[14px] font-black text-white transition-colors hover:bg-white/5"
                    style={{ borderColor: "rgba(255,255,255,0.18)" }}
                  >
                    マイページにログイン
                  </Link>
                </div>
              </div>

              {/* 注意書き。面で目立たせるのではなく、左の縦線とアイコンで示す */}
              {/* 仕様: 注意書きは黄色または赤色の枠内に目立つように表示する */}
              <aside
                className="rounded-[6px] border-2 p-5 sm:p-6"
                style={{ borderColor: "rgba(239,68,68,0.55)", background: "rgba(239,68,68,0.07)" }}
                role="note"
              >
                <div className="flex gap-4">
                  <svg
                    className="mt-0.5 h-6 w-6 shrink-0"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#FECACA"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M10.3 3.6 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.6a2 2 0 0 0-3.4 0Z" />
                    <path d="M12 9v4" />
                    <path d="M12 17h.01" />
                  </svg>
                  <div className="min-w-0">
                    <p className="text-[10px] font-black tracking-[0.2em]" style={{ color: "#FECACA" }}>
                      IMPORTANT
                    </p>
                    <p className="mt-2 text-[13px] font-bold leading-7 text-[#E5E7EB]">
                      本サイトから事前に申し込まずに店舗で直接プレイした場合、会員限定特典およびポイント付与の対象外となります。
                    </p>
                  </div>
                </div>
              </aside>
            </div>
          </div>
        </div>
      </section>

      {/* ─── 8. 利用方法 ─── */}
      <section id="how-it-works" className="scroll-mt-24 px-4 py-14 sm:px-6">
        <div className="mx-auto max-w-7xl">
          <SectionHeading eyebrow="HOW IT WORKS" title="会員限定特典とポイントの利用方法" />
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {HOW_IT_WORKS.map((step, index) => (
              <li
                key={step}
                className="flex items-start gap-3 rounded-[6px] border p-4"
                style={{ borderColor: BORDER, background: "color-mix(in srgb, var(--surface-2) 70%, transparent)" }}
              >
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-black text-black"
                  style={{ background: YELLOW }}
                >
                  {index + 1}
                </span>
                <span className="pt-1 text-[13px] font-bold leading-6 text-[color:var(--ink-1)]">{step}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ─── 9. マイページでできること ─── */}
      <section id="mypage" className="scroll-mt-24 px-4 py-14 sm:px-6">
        <div className="mx-auto max-w-7xl">
          <SectionHeading eyebrow="YOUR PAGE" title="マイページでできること" />
          <div className="grid gap-5 sm:grid-cols-3">
            {MYPAGE_FEATURES.map((item, index) => (
              <div
                key={item.title}
                className="rounded-[6px] border p-5"
                style={{ borderColor: BORDER, background: "color-mix(in srgb, var(--surface-2) 70%, transparent)" }}
              >
                <p className="text-[11px] font-black tracking-[0.16em]" style={{ color: "var(--accent-ink)" }}>
                  {String(index + 1).padStart(2, "0")}
                </p>
                <h3 className="mt-2 text-[16px] font-black text-[color:var(--ink)]">{item.title}</h3>
                <p className="mt-2 text-[13px] leading-6 text-[color:var(--ink-3)]">{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── 10. FAQ ─── */}
      <section id="faq" className="scroll-mt-24 px-4 py-14 sm:px-6">
        <div className="mx-auto max-w-4xl">
          <SectionHeading eyebrow="FAQ" title="よくあるご質問" />
          <div className="space-y-3">
            {FAQ.map((item, index) => {
              const open = openFaq === index;
              return (
                <div
                  key={item.q}
                  className="overflow-hidden rounded-[6px] border"
                  style={{ borderColor: BORDER, background: "color-mix(in srgb, var(--surface-2) 70%, transparent)" }}
                >
                  <button
                    type="button"
                    data-allow-wrap="true"
                    aria-expanded={open}
                    onClick={() => setOpenFaq(open ? null : index)}
                    className="flex w-full items-start justify-between gap-4 p-4 text-left"
                  >
                    <span className="min-w-0 text-[14px] font-black leading-6 text-[color:var(--ink)]">{item.q}</span>
                    <span
                      className="shrink-0 text-[18px] font-black leading-6 transition-transform duration-300"
                      style={{ color: "var(--accent-ink)", transform: open ? "rotate(45deg)" : "rotate(0deg)" }}
                      aria-hidden="true"
                    >
                      ＋
                    </span>
                  </button>
                  <div
                    className="grid transition-[grid-template-rows] duration-300 ease-in-out"
                    style={{ gridTemplateRows: open ? "1fr" : "0fr" }}
                  >
                    <div className="overflow-hidden">
                      <p className="border-t px-4 py-4 text-[13px] leading-7 text-[color:var(--ink-2)]" style={{ borderColor: BORDER }}>
                        {item.a}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ─── 11. フッター ─── */}
      </main>
      <SiteFooter />
    </div>
  );
}
