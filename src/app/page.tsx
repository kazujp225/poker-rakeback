"use client";

import Link from "next/link";
import Image from "next/image";
import { useMockStore } from "@/lib/mock-store/provider";
import { Button } from "@/components/ui/button";
import { RoleSwitcher } from "@/components/nav/role-switcher";
import { formatJstDate } from "@/lib/mock-store/selectors";
import type { Promotion } from "@/lib/mock-store/types";

// 日付を "YYYY.MM.DD" に整形（バッジ用）
function formatBadgeDate(iso: string | undefined): string {
  if (!iso) return "";
  const jp = formatJstDate(iso);
  return jp.replace(/[\/\-]/g, ".").replace(/\s/g, "");
}

const italicHeadingStyle = {
  fontStyle: "italic" as const,
  fontWeight: 900 as const,
  textTransform: "uppercase" as const,
  letterSpacing: ".01em",
};

// カラーパレット（黄色基調）
const YELLOW_BG = "#FFF5CC";
const YELLOW_SOFT = "#FFE27A";
const YELLOW_DEEP = "#FFC107";
const YELLOW_ACCENT = "#FF9F1C";
const INK = "#2B2118";
const BRAND_DARK = "#3A2A12";

function PromoCard({
  p,
  variant,
  index,
}: {
  p: Promotion;
  variant: "promo" | "ad";
  index: number;
}) {
  const label = variant === "promo" ? "PROMOTION" : "AD SLOT";
  const tilt = index % 2 === 0 ? "rotate(-0.8deg)" : "rotate(0.8deg)";
  const ringColor = variant === "promo" ? "#FFC107" : "#FF9F1C";
  const badgeText =
    variant === "promo" ? formatBadgeDate(p.displayStart) : "PR";

  return (
    <Link
      href={`/promotions/${p.id}`}
      className="pop-pop-card block relative bg-white rounded-[16px] overflow-hidden active:scale-[0.98] transition-transform will-change-transform"
      style={{
        transform: tilt,
        boxShadow: `4px 4px 0 ${ringColor}, 0 6px 18px rgba(255, 159, 28, 0.18)`,
        border: `2px solid ${INK}`,
        animationDelay: `${index * 80}ms`,
      }}
    >
      {/* サムネイル */}
      <div
        className="relative w-full flex items-center justify-center text-white overflow-hidden"
        style={{
          aspectRatio: "16 / 9",
          background:
            variant === "promo"
              ? "linear-gradient(135deg, #FFD84D, #FF9F1C)"
              : "linear-gradient(135deg, #FF9F1C, #E76F51)",
        }}
      >
        {p.imageKey ? (
          <Image
            src={p.imageKey}
            alt={p.title}
            fill
            sizes="(max-width:560px) 100vw, 560px"
            className="object-cover"
            priority={index < 2}
          />
        ) : (
          <span
            className="pop-wiggle"
            style={{
              fontWeight: 900,
              textTransform: "uppercase",
              letterSpacing: ".12em",
              fontSize: "14px",
              textShadow: "2px 2px 0 rgba(0,0,0,0.15)",
            }}
          >
            {label}
          </span>
        )}
        {/* shimmer overlay */}
        <div
          className="pop-shimmer absolute inset-0 pointer-events-none"
          aria-hidden
        />
        {variant === "ad" && p.sponsorName && (
          <span
            className="absolute top-2 right-2 bg-white/95 text-[#E76F51] text-[10px] font-extrabold px-2 py-1 rounded-full"
            style={{
              letterSpacing: ".08em",
              border: `2px solid ${INK}`,
              boxShadow: `2px 2px 0 ${INK}`,
            }}
          >
            PR / {p.sponsorName}
          </span>
        )}
      </div>

      {/* バッジ（付箋風） */}
      <span
        className="inline-block -mt-[14px] ml-3 px-3 py-1 rounded-[10px] text-[11px] font-black tabular-nums pop-bounce"
        style={{
          background: YELLOW_DEEP,
          color: INK,
          border: `2px solid ${INK}`,
          boxShadow: `2px 2px 0 ${INK}`,
          letterSpacing: ".05em",
        }}
      >
        {badgeText}
      </span>

      <div className="px-3.5 pt-2 pb-3.5">
        <h3
          className="text-[16px] font-black leading-[1.35] mb-1.5"
          style={{ color: INK }}
        >
          {p.title}
        </h3>
        <p className="text-[12px] leading-[1.6] m-0" style={{ color: "#6b4a1c" }}>
          {p.summary ?? p.body}
        </p>
      </div>
      <span
        className="block text-right text-[12px] font-black px-3.5 pb-3"
        style={{ color: "#E76F51" }}
      >
        詳細を見る →
      </span>
    </Link>
  );
}

export default function TopPage() {
  const { state } = useMockStore();
  const activePromotions = state.promotions.filter((p) => p.status === "active");
  const hero = activePromotions.find(
    (p) => p.kind === "ad" && p.placement === "top_hero"
  );
  const featured = activePromotions
    .filter((p) => p.kind === "promo")
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const ads = activePromotions
    .filter((p) => p.kind === "ad" && p.placement !== "top_hero")
    .sort((a, b) => a.sortOrder - b.sortOrder);

  // ポップな装飾絵文字
  const floatEmojis = ["🍌", "🎰", "♠", "♥", "★", "🎉"];

  return (
    <div
      className="min-h-screen"
      style={{
        background: `radial-gradient(circle at 20% 10%, #FFF0A3 0%, ${YELLOW_BG} 35%, #FFFDEB 100%)`,
      }}
    >
      {/* 浮遊装飾（背景レイヤー） */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0" aria-hidden>
        {floatEmojis.map((e, i) => (
          <span
            key={i}
            className="pop-float absolute text-[28px] opacity-40 select-none"
            style={{
              left: `${(i * 17 + 5) % 90}%`,
              top: `${(i * 23 + 10) % 90}%`,
              animationDelay: `${i * 0.4}s`,
              animationDuration: `${3 + (i % 3)}s`,
              filter: "drop-shadow(2px 2px 0 rgba(0,0,0,0.08))",
            }}
          >
            {e}
          </span>
        ))}
      </div>

      <div className="relative z-10">
        {/* Header */}
        <header
          className="sticky top-0 z-40 backdrop-blur"
          style={{
            backgroundColor: "rgba(255, 245, 204, 0.92)",
            borderBottom: `3px solid ${INK}`,
          }}
        >
          <div className="max-w-[560px] mx-auto px-4 h-14 flex items-center justify-between">
            <Link
              href="/"
              className="font-black text-[17px] flex items-center gap-1"
              style={{ color: INK }}
            >
              <span className="pop-sway inline-block">🍌</span>
              Poker Rakeback
            </Link>
            <RoleSwitcher />
          </div>
        </header>

        {/* Hero */}
        {hero ? (
          <section className="relative overflow-hidden">
            <div
              className="absolute inset-0"
              style={{
                background: `linear-gradient(135deg, ${YELLOW_DEEP} 0%, ${YELLOW_ACCENT} 100%)`,
              }}
            />
            {/* ドット模様 */}
            <div
              className="absolute inset-0 opacity-30 pointer-events-none"
              style={{
                backgroundImage:
                  "radial-gradient(circle, rgba(255,255,255,0.4) 1.5px, transparent 2px)",
                backgroundSize: "18px 18px",
              }}
              aria-hidden
            />
            <div className="relative max-w-[560px] mx-auto px-4 py-8 text-center">
              {/* ヒーロー画像カード */}
              {hero.imageKey && (
                <div
                  className="pop-pop-card relative mx-auto mb-5 overflow-hidden rounded-[20px]"
                  style={{
                    aspectRatio: "3/1",
                    maxWidth: "100%",
                    border: `3px solid ${INK}`,
                    boxShadow: `6px 6px 0 ${INK}`,
                    transform: "rotate(-1.2deg)",
                  }}
                >
                  <Image
                    src={hero.imageKey}
                    alt={hero.title}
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

              <div className="mb-3 flex items-center justify-center gap-2">
                <span
                  className="pop-pulse inline-block px-3 py-1 rounded-full text-[11px] font-black"
                  style={{
                    background: "#fff",
                    color: INK,
                    letterSpacing: ".1em",
                    border: `2px solid ${INK}`,
                  }}
                >
                  🎉 PR / {hero.sponsorName ?? "Sponsor"}
                </span>
              </div>

              <h1
                className="text-[30px] mb-3 leading-[1.15]"
                style={{ ...italicHeadingStyle, color: INK }}
              >
                {hero.title}
              </h1>
              <p
                className="text-[14px] mb-6 leading-[1.6]"
                style={{ color: BRAND_DARK }}
              >
                {hero.summary ?? hero.body}
              </p>
              <div className="flex flex-col gap-2.5">
                <Link href="/signup">
                  <Button
                    fullWidth
                    size="lg"
                    variant="primary"
                    className="!bg-[#2B2118] !text-[#FFD84D] border-[#2B2118] hover:!bg-[#1a1109]"
                    style={{
                      boxShadow: `4px 4px 0 rgba(0,0,0,0.25)`,
                      fontWeight: 900,
                      letterSpacing: ".03em",
                    }}
                  >
                    🚀 新規登録して始める
                  </Button>
                </Link>
                <Link href="/login">
                  <Button
                    fullWidth
                    size="lg"
                    variant="secondary"
                    className="!bg-white !text-[#2B2118] !border-[#2B2118] hover:!bg-[#fffbe7]"
                    style={{
                      boxShadow: `4px 4px 0 rgba(0,0,0,0.2)`,
                      fontWeight: 900,
                    }}
                  >
                    ログイン
                  </Button>
                </Link>
              </div>
            </div>
          </section>
        ) : (
          // フォールバックHero
          <section className="relative overflow-hidden">
            <div
              className="absolute inset-0"
              style={{
                background: `linear-gradient(135deg, ${YELLOW_DEEP}, ${YELLOW_ACCENT})`,
              }}
            />
            <div className="relative max-w-[560px] mx-auto px-4 py-10 text-center">
              <h1
                className="text-[30px] mb-3 leading-[1.15]"
                style={{ ...italicHeadingStyle, color: INK }}
              >
                🍌 Poker Rakeback
              </h1>
              <p
                className="text-[14px] mb-6 leading-[1.6]"
                style={{ color: BRAND_DARK }}
              >
                海外ポーカールームでのプレイ時間が、円建てポイントに。宿泊・食事券と交換できます。
              </p>
              <div className="flex flex-col gap-2.5">
                <Link href="/signup">
                  <Button
                    fullWidth
                    size="lg"
                    variant="primary"
                    className="!bg-[#2B2118] !text-[#FFD84D]"
                    style={{ boxShadow: `4px 4px 0 rgba(0,0,0,0.25)` }}
                  >
                    🚀 新規登録して始める
                  </Button>
                </Link>
                <Link href="/login">
                  <Button
                    fullWidth
                    size="lg"
                    variant="secondary"
                    className="!bg-white !text-[#2B2118] !border-[#2B2118]"
                  >
                    ログイン
                  </Button>
                </Link>
              </div>
            </div>
          </section>
        )}

        {/* スクロールするティッカー */}
        <div
          className="overflow-hidden border-y-2 py-2"
          style={{
            background: YELLOW_SOFT,
            borderColor: INK,
          }}
        >
          <div className="pop-marquee-track flex whitespace-nowrap gap-10 text-[12px] font-black" style={{ color: INK }}>
            {Array.from({ length: 2 }).flatMap((_, round) =>
              [
                "🍌 プレイ時間がポイントに",
                "🎰 宿泊・食事券と交換",
                "♠ 3ロール切替でモック体験",
                "🎉 新規登録ボーナス3000pt",
                "★ マニラ・ソウル・台北対応",
              ].map((t, i) => (
                <span key={`${round}-${i}`}>{t}</span>
              ))
            )}
          </div>
        </div>

        {/* プロモセクション */}
        {featured.length > 0 && (
          <section>
            <div className="max-w-[560px] mx-auto px-4 py-6">
              <div className="flex items-center justify-center py-3 gap-2">
                <span className="pop-bounce text-[24px]">🎁</span>
                <h2
                  className="text-[26px]"
                  style={{ ...italicHeadingStyle, color: INK }}
                >
                  プロモーション
                </h2>
                <span className="pop-bounce text-[24px]" style={{ animationDelay: "0.2s" }}>🎁</span>
              </div>
              <div className="grid gap-5">
                {featured.map((p, i) => (
                  <PromoCard key={p.id} p={p} variant="promo" index={i} />
                ))}
              </div>
            </div>
          </section>
        )}

        {/* 広告セクション */}
        {ads.length > 0 && (
          <section>
            <div className="max-w-[560px] mx-auto px-4 py-6">
              <div className="flex items-center justify-center py-3 gap-2">
                <span className="pop-wiggle text-[24px]">📢</span>
                <h2
                  className="text-[26px]"
                  style={{ ...italicHeadingStyle, color: "#E76F51" }}
                >
                  広告枠
                </h2>
                <span className="pop-wiggle text-[24px]" style={{ animationDelay: "0.3s" }}>📢</span>
              </div>
              <div className="grid gap-5">
                {ads.map((p, i) => (
                  <PromoCard key={p.id} p={p} variant="ad" index={i} />
                ))}
              </div>
              <p
                className="text-center text-[11px] mt-4 font-bold"
                style={{ color: "#8a6a1c" }}
              >
                ※ プロモ/広告ともに同じ管理画面から入稿します
              </p>
            </div>
          </section>
        )}

        {/* ニュース */}
        <section
          className="border-t-2"
          style={{ background: "#FFFDEB", borderColor: INK }}
        >
          <div className="max-w-[560px] mx-auto px-4 py-6">
            <h2
              className="text-[18px] font-black mb-3 flex items-center gap-2"
              style={{ color: INK }}
            >
              <span className="pop-bounce">📣</span>お知らせ
            </h2>
            <ul className="divide-y" style={{ borderColor: "#e9d98a" }}>
              <li className="py-3">
                <div className="text-[11px] font-black tabular-nums" style={{ color: YELLOW_ACCENT }}>
                  2026-04-15
                </div>
                <div className="text-[13px] mt-0.5" style={{ color: INK }}>
                  春キャンペーン「2/5 NLで通算10時間プレイ達成で500ボーナスポイント」を開始しました
                </div>
              </li>
              <li className="py-3 border-t" style={{ borderColor: "#e9d98a" }}>
                <div className="text-[11px] font-black tabular-nums" style={{ color: YELLOW_ACCENT }}>
                  2026-04-10
                </div>
                <div className="text-[13px] mt-0.5" style={{ color: INK }}>
                  フィリピン・マニラの新規提携ポーカールームを追加
                </div>
              </li>
              <li className="py-3 border-t" style={{ borderColor: "#e9d98a" }}>
                <div className="text-[11px] font-black tabular-nums" style={{ color: YELLOW_ACCENT }}>
                  2026-04-01
                </div>
                <div className="text-[13px] mt-0.5" style={{ color: INK }}>
                  ポイント交換メニューを拡充しました
                </div>
              </li>
            </ul>
          </div>
        </section>

        {/* ゲストCTA */}
        {state.auth.role === null && (
          <section className="max-w-[560px] mx-auto px-4 py-8 text-center">
            <h2
              className="text-[20px] font-black mb-2"
              style={{ color: INK }}
            >
              <span className="pop-bounce inline-block">🍌</span> アカウントを作ってポイントを貯めよう
            </h2>
            <p className="text-[13px] mb-5" style={{ color: BRAND_DARK }}>
              海外ポーカールームでのプレイ時間が円建てポイントになります。
            </p>
            <Link href="/signup">
              <Button
                fullWidth
                size="lg"
                className="!bg-[#2B2118] !text-[#FFD84D]"
                style={{
                  boxShadow: `4px 4px 0 rgba(0,0,0,0.25)`,
                  fontWeight: 900,
                }}
              >
                新規登録する（無料）
              </Button>
            </Link>
          </section>
        )}

        {/* Footer */}
        <footer style={{ background: INK, color: "#FFE27A" }}>
          <div className="max-w-[560px] mx-auto px-4 py-8 text-[12px] space-y-2">
            <p className="font-black text-[13px]">🍌 Poker Rakeback（モック環境）</p>
            <p className="opacity-80">
              このアプリはバックエンドを持たないローカルモックです。データはブラウザのlocalStorageに保存されます。
            </p>
            <p className="opacity-80">公式LINE（モック表示）: @poker-rakeback</p>
            <p className="pt-2">
              <a href="/reference/index.html" className="underline" style={{ color: "#FFD84D" }}>
                デザイン参考 (somuchpoker.com ベース) を見る
              </a>
            </p>
          </div>
        </footer>
      </div>
    </div>
  );
}
