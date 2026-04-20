"use client";

// トップページ: antscr.co.jp のデザイン言語を踏襲した編集型モバイルUI。
// - 清潔な白地 + 暖かい黒 (#241916) + ホットピンク(#E4007F) + イエロー(#FAEE00) の3色構成
// - Libre Franklin イタリックの巨大見出し + Hiragino 日本語の明朝体的シルエット
// - Works / Journal / News / CTA(recruit/contact) の5ブロック構成（モバイル縦1カラム）
// - アントキャラクターを装飾要素として散りばめる

import Link from "next/link";
import Image from "next/image";
import { useMockStore } from "@/lib/mock-store/provider";
import { RoleSwitcher } from "@/components/nav/role-switcher";
import { formatJstDate } from "@/lib/mock-store/selectors";
import type { Promotion } from "@/lib/mock-store/types";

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

function formatPostDate(iso: string | undefined): string {
  if (!iso) return "";
  return formatJstDate(iso).replace(/\//g, ".");
}

// Works/Journal 風のポストカード。kind で色ラベルだけ切り替え。
function PostCard({
  p,
  kind,
}: {
  p: Promotion;
  kind: "promo" | "ad";
}) {
  const cat = kind === "promo" ? "PROMOTION" : "AD";
  const catColor = kind === "promo" ? PINK : INK;
  return (
    <Link
      href={`/promotions/${p.id}`}
      className="block group"
    >
      <div
        className="relative w-full overflow-hidden"
        style={{
          aspectRatio: "16 / 9",
          background: "#f4f4f4",
          border: `1px solid ${INK}`,
        }}
      >
        {p.imageKey ? (
          <Image
            src={p.imageKey}
            alt={p.title}
            fill
            sizes="(max-width:560px) 100vw, 560px"
            className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
          />
        ) : (
          <div
            className="flex items-center justify-center w-full h-full font-franklin italic font-black"
            style={{ color: INK, fontSize: 22, letterSpacing: "-0.02em" }}
          >
            {cat}
          </div>
        )}
      </div>
      <div className="pt-3 flex items-center gap-2 text-[11px]" style={{ color: INK }}>
        <span
          className="font-franklin italic font-black px-2 py-[2px]"
          style={{
            background: catColor,
            color: catColor === PINK ? "#fff" : YELLOW,
            letterSpacing: "0.04em",
          }}
        >
          {cat}
        </span>
        <span className="font-franklin tabular-nums" style={{ opacity: 0.6 }}>
          {formatPostDate(p.displayStart)}
        </span>
        {p.sponsorName && (
          <span
            className="ml-auto text-[11px] font-bold truncate max-w-[40%]"
            style={{ color: INK, opacity: 0.85 }}
          >
            {p.sponsorName}
          </span>
        )}
      </div>
      <h3
        className="mt-1 text-[15px] font-bold leading-snug"
        style={{ color: INK }}
      >
        {p.title}
      </h3>
      <p
        className="mt-1 text-[12px] leading-relaxed line-clamp-2"
        style={{ color: INK, opacity: 0.72 }}
      >
        {p.summary ?? p.body}
      </p>
    </Link>
  );
}

// セクション見出し（英大字＋日本語補助）
function SectionHeading({
  en,
  jp,
  indexLabel,
}: {
  en: string;
  jp: string;
  indexLabel?: string;
}) {
  return (
    <div className="flex items-end justify-between gap-4 mb-4">
      <div>
        {indexLabel && (
          <span
            className="font-franklin tabular-nums text-[11px] tracking-widest"
            style={{ color: PINK, fontWeight: 700 }}
          >
            {indexLabel}
          </span>
        )}
        <h2
          className="mt-1"
          style={{ ...headingEn, color: INK, fontSize: "clamp(34px, 10vw, 52px)" }}
        >
          {en}
        </h2>
        <p className="text-[12px] mt-1" style={{ color: INK, opacity: 0.72 }}>
          {jp}
        </p>
      </div>
    </div>
  );
}

export default function TopPage() {
  const { state } = useMockStore();
  const activePromotions = state.promotions.filter((p) => p.status === "active");
  const featured = activePromotions
    .filter((p) => p.kind === "promo")
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const ads = activePromotions
    .filter((p) => p.kind === "ad")
    .sort((a, b) => a.sortOrder - b.sortOrder);

  return (
    <div
      className="min-h-screen"
      style={{ background: "#ffffff", color: INK }}
    >
      {/* Header */}
      <header
        className="sticky top-0 z-40"
        style={{
          background: "rgba(255,255,255,0.96)",
          backdropFilter: "saturate(140%) blur(8px)",
          borderBottom: `1px solid ${INK}`,
        }}
      >
        <div className="max-w-[640px] mx-auto px-4 h-14 flex items-center justify-between">
          <Link
            href="/"
            className="flex items-center gap-2 font-franklin italic font-black text-[18px]"
            style={{ color: INK, letterSpacing: "-0.02em" }}
          >
            <span className="ants-bob inline-block w-[26px] h-[26px] relative">
              <Image src="/monkey/monkey-01.png" alt="" fill className="object-contain" />
            </span>
            rakeback
          </Link>
          <RoleSwitcher />
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden" style={{ background: "#fff" }}>
        <div className="max-w-[640px] mx-auto px-4 pt-10 pb-8 relative">
          {/* 背景の縦ライン装飾 */}
          <div
            className="absolute left-4 top-0 bottom-0 w-px opacity-20"
            style={{ background: INK }}
            aria-hidden
          />
          <span
            className="font-franklin tabular-nums text-[11px] tracking-widest"
            style={{ color: PINK, fontWeight: 700 }}
          >
            #00 — 2026
          </span>
          <h1
            className="mt-3"
            style={{
              ...headingEn,
              color: INK,
              fontSize: "clamp(48px, 16vw, 96px)",
            }}
          >
            POKER
            <br />
            <span style={{ color: PINK }}>RAKE</span>
            BACK.
          </h1>

          <p
            className="mt-5 text-[14px] leading-relaxed max-w-[480px]"
            style={{ color: INK }}
          >
            海外ポーカールームでのプレイ時間が、
            <br className="hidden sm:block" />
            円建てポイントになる。宿泊・食事券と交換できるリワードプラットフォーム。
          </p>

          {/* 装飾の Ant たち */}
          <div className="relative h-[140px] mt-6" aria-hidden>
            <span className="ants-crawl absolute left-[4%] top-0 w-[56px] h-[72px] block" style={{ animationDuration: "3.6s" }}>
              <Image src="/monkey/monkey-02.png" alt="" fill className="object-contain" />
            </span>
            <span className="ants-crawl absolute left-[36%] top-[12px] w-[64px] h-[82px] block" style={{ animationDuration: "4.2s", animationDelay: "0.4s" }}>
              <Image src="/monkey/monkey-03.png" alt="" fill className="object-contain" />
            </span>
            <span className="ants-crawl absolute left-[68%] top-[4px] w-[60px] h-[78px] block" style={{ animationDuration: "3.9s", animationDelay: "0.8s" }}>
              <Image src="/monkey/monkey-04.png" alt="" fill className="object-contain" />
            </span>
            <span className="ants-bob absolute right-[4%] bottom-0 w-[70px] h-[90px] block">
              <Image src="/monkey/monkey-05.png" alt="" fill className="object-contain" />
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <Link
              href="/signup"
              className="inline-flex h-12 items-center justify-center font-franklin italic font-black text-[13px]"
              style={{
                background: PINK,
                color: "#fff",
                letterSpacing: "0.04em",
                border: `1px solid ${INK}`,
              }}
            >
              SIGN UP →
            </Link>
            <Link
              href="/login"
              className="inline-flex h-12 items-center justify-center font-franklin italic font-black text-[13px]"
              style={{
                background: YELLOW,
                color: INK,
                letterSpacing: "0.04em",
                border: `1px solid ${INK}`,
              }}
            >
              LOGIN →
            </Link>
          </div>
        </div>

        {/* 下段 Ticker */}
        <div
          className="overflow-hidden"
          style={{
            borderTop: `1px solid ${INK}`,
            borderBottom: `1px solid ${INK}`,
            background: INK,
            color: YELLOW,
          }}
        >
          <div className="ants-ticker flex whitespace-nowrap gap-12 py-2 font-franklin italic font-black text-[13px]">
            {Array.from({ length: 2 }).flatMap((_, round) =>
              [
                "MANILA — SEOUL — TAIPEI",
                "PLAYTIME = POINTS",
                "HOTEL & MEAL VOUCHERS",
                "3-ROLE MOCK EXPERIENCE",
                "REAL-TIME PROMO MATCHING",
              ].map((t, i) => <span key={`${round}-${i}`}>✳ {t}</span>)
            )}
          </div>
        </div>
      </section>

      {/* Works (プロモーション) */}
      {featured.length > 0 && (
        <section className="py-10" style={{ background: "#fff" }}>
          <div className="max-w-[640px] mx-auto px-4">
            <SectionHeading
              en="WORKS."
              jp="プロモーション一覧 — 期間・対象店舗は各詳細へ"
              indexLabel="#01 PROMOTION"
            />
            <div className="grid grid-cols-1 gap-8">
              {featured.map((p) => (
                <PostCard key={p.id} p={p} kind="promo" />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Journal (広告枠) */}
      {ads.length > 0 && (
        <section
          className="py-10"
          style={{
            background: INK,
            color: "#fff",
            borderTop: `1px solid ${INK}`,
          }}
        >
          <div className="max-w-[640px] mx-auto px-4">
            <div className="flex items-end justify-between gap-4 mb-4">
              <div>
                <span
                  className="font-franklin tabular-nums text-[11px] tracking-widest"
                  style={{ color: YELLOW, fontWeight: 700 }}
                >
                  #02 AD SLOT
                </span>
                <h2
                  className="mt-1"
                  style={{ ...headingEn, color: "#fff", fontSize: "clamp(34px, 10vw, 52px)" }}
                >
                  JOURNAL.
                </h2>
                <p className="text-[12px] mt-1" style={{ color: "#fff", opacity: 0.72 }}>
                  広告枠 — 同じ管理画面から入稿
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-8">
              {ads.map((p) => (
                <Link key={p.id} href={`/promotions/${p.id}`} className="block group">
                  <div
                    className="relative w-full overflow-hidden"
                    style={{
                      aspectRatio: "16 / 9",
                      background: "#1a1310",
                      border: `1px solid #fff`,
                    }}
                  >
                    {p.imageKey ? (
                      <Image
                        src={p.imageKey}
                        alt={p.title}
                        fill
                        sizes="(max-width:560px) 100vw, 560px"
                        className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                      />
                    ) : (
                      <div
                        className="flex items-center justify-center w-full h-full font-franklin italic font-black"
                        style={{ color: YELLOW, fontSize: 22, letterSpacing: "-0.02em" }}
                      >
                        AD
                      </div>
                    )}
                  </div>
                  <div className="pt-3 flex items-center gap-2 text-[11px]" style={{ color: "#fff" }}>
                    <span
                      className="font-franklin italic font-black px-2 py-[2px]"
                      style={{
                        background: YELLOW,
                        color: INK,
                        letterSpacing: "0.04em",
                      }}
                    >
                      AD
                    </span>
                    <span
                      className="font-franklin tabular-nums"
                      style={{ opacity: 0.6 }}
                    >
                      {formatPostDate(p.displayStart)}
                    </span>
                    {p.sponsorName && (
                      <span
                        className="ml-auto text-[11px] font-bold truncate max-w-[40%]"
                        style={{ color: "#fff", opacity: 0.9 }}
                      >
                        / {p.sponsorName}
                      </span>
                    )}
                  </div>
                  <h3
                    className="mt-1 text-[15px] font-bold leading-snug"
                    style={{ color: "#fff" }}
                  >
                    {p.title}
                  </h3>
                  <p
                    className="mt-1 text-[12px] leading-relaxed line-clamp-2"
                    style={{ color: "#fff", opacity: 0.7 }}
                  >
                    {p.summary ?? p.body}
                  </p>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* News */}
      <section className="py-10" style={{ background: "#fff" }}>
        <div className="max-w-[640px] mx-auto px-4">
          <SectionHeading en="NEWS." jp="お知らせ — 最新のアップデート" indexLabel="#03 NEWS" />
          <ul className="divide-y" style={{ borderColor: INK }}>
            {[
              { date: "2026-04-15", body: "春キャンペーン「2/5 NLで通算10時間プレイ達成で500ボーナスポイント」を開始しました" },
              { date: "2026-04-10", body: "フィリピン・マニラの新規提携ポーカールームを追加" },
              { date: "2026-04-01", body: "ポイント交換メニューを拡充しました" },
            ].map((n, i) => (
              <li
                key={i}
                className="py-4"
                style={{ borderTop: i === 0 ? `1px solid ${INK}` : undefined, borderBottomColor: INK }}
              >
                <span className="font-franklin tabular-nums text-[11px] tracking-wider" style={{ color: PINK, fontWeight: 700 }}>
                  {n.date}
                </span>
                <p className="mt-1 text-[13px] leading-relaxed" style={{ color: INK }}>
                  {n.body}
                </p>
              </li>
            ))}
          </ul>
          <div
            className="border-b"
            style={{ borderColor: INK }}
            aria-hidden
          />
        </div>
      </section>

      {/* CTA: Recruit (yellow) */}
      <section
        className="py-10"
        style={{
          background: YELLOW,
          borderTop: `1px solid ${INK}`,
          borderBottom: `1px solid ${INK}`,
        }}
      >
        <div className="max-w-[640px] mx-auto px-4">
          <span
            className="font-franklin tabular-nums text-[11px] tracking-widest"
            style={{ color: INK, fontWeight: 700 }}
          >
            #04 RECRUIT
          </span>
          <h2 className="mt-1" style={{ ...headingEn, color: INK, fontSize: "clamp(36px, 11vw, 60px)" }}>
            BECOME
            <br />A PLAYER.
          </h2>
          <p className="mt-3 text-[13px] leading-relaxed" style={{ color: INK }}>
            いまのプレイ時間を、宿泊と食事に変える。仮登録 → プロモ申込 → 現地カード登録の3ステップで開始できます。
          </p>
          <Link
            href="/signup"
            className="mt-5 inline-flex h-12 items-center justify-between px-4 w-full font-franklin italic font-black"
            style={{
              background: INK,
              color: YELLOW,
              fontSize: 14,
              letterSpacing: "0.04em",
              border: `1px solid ${INK}`,
            }}
          >
            <span>ENTRY / 新規登録</span>
            <span>→</span>
          </Link>
        </div>
      </section>

      {/* CTA: Contact (pink) */}
      <section
        className="py-10"
        style={{
          background: PINK,
          color: "#fff",
        }}
      >
        <div className="max-w-[640px] mx-auto px-4">
          <span
            className="font-franklin tabular-nums text-[11px] tracking-widest"
            style={{ color: YELLOW, fontWeight: 700 }}
          >
            #05 CONTACT
          </span>
          <h2 className="mt-1" style={{ ...headingEn, color: "#fff", fontSize: "clamp(36px, 11vw, 60px)" }}>
            FOR
            <br />PARTNERS.
          </h2>
          <p className="mt-3 text-[13px] leading-relaxed opacity-90">
            店舗提携・スポンサー広告枠・API連携などのご相談は、公式LINE（モック表示 @poker-rakeback）までお気軽にどうぞ。
          </p>
          <a
            href="#"
            className="mt-5 inline-flex h-12 items-center justify-between px-4 w-full font-franklin italic font-black"
            style={{
              background: "#fff",
              color: PINK,
              fontSize: 14,
              letterSpacing: "0.04em",
              border: `1px solid #fff`,
            }}
          >
            <span>CONTACT US →</span>
            <span>@poker-rakeback</span>
          </a>
        </div>
      </section>

      {/* Footer */}
      <footer style={{ background: "#fff", color: INK, borderTop: `1px solid ${INK}` }}>
        <div className="max-w-[640px] mx-auto px-4 py-10">
          <div className="flex items-end justify-between mb-6">
            <span
              className="font-franklin italic font-black"
              style={{ fontSize: 52, letterSpacing: "-0.02em", lineHeight: 0.9 }}
            >
              rakeback<span style={{ color: PINK }}>.</span>
            </span>
            <span className="ants-bob inline-block w-[40px] h-[52px] relative">
              <Image src="/monkey/monkey-02.png" alt="" fill className="object-contain" />
            </span>
          </div>

          <ul className="grid grid-cols-2 gap-y-2 text-[12px] font-bold">
            <li><Link href="/player/home" className="ants-uline">Player Home</Link></li>
            <li><Link href="/shop/dashboard" className="ants-uline">Shop Dashboard</Link></li>
            <li><Link href="/admin/dashboard" className="ants-uline">Admin Dashboard</Link></li>
            <li><Link href="/reference/index.html" className="ants-uline">Design Reference</Link></li>
          </ul>

          <p className="mt-6 text-[11px] leading-relaxed" style={{ opacity: 0.7 }}>
            このアプリはバックエンドを持たないローカルモックです。データはブラウザのlocalStorageに保存されます。
            上部の RoleSwitcher から 3 ロールを切り替えてご体験ください。
          </p>

          <p
            className="mt-6 font-franklin tabular-nums text-[10px] tracking-widest"
            style={{ color: INK, opacity: 0.6 }}
          >
            © 2026 POKER RAKEBACK — MOCK ENVIRONMENT.
          </p>
        </div>
      </footer>
    </div>
  );
}
