"use client";

import Link from "next/link";
import { useMockStore } from "@/lib/mock-store/provider";
import { Button } from "@/components/ui/button";
import { RoleSwitcher } from "@/components/nav/role-switcher";
import { formatJstDate } from "@/lib/mock-store/selectors";
import type { Promotion } from "@/lib/mock-store/types";

// 日付を "YYYY.MM.DD" 形式に整形（バッジ用）
function formatBadgeDate(iso: string | undefined): string {
  if (!iso) return "";
  const jp = formatJstDate(iso); // "2026/04/20" 系
  return jp.replace(/[\/\-]/g, ".").replace(/\s/g, "");
}

// イタリック見出しの共通スタイル
const italicHeadingStyle = {
  fontStyle: "italic" as const,
  fontWeight: 900 as const,
  textTransform: "uppercase" as const,
  letterSpacing: ".01em",
};

// カードコンポーネント（プロモ / 広告 共通）
function PromoCard({
  p,
  variant,
}: {
  p: Promotion;
  variant: "promo" | "ad";
}) {
  const thumbGradient =
    variant === "promo"
      ? "linear-gradient(135deg, #2864f0, #1e46aa)"
      : "linear-gradient(135deg, #1e46aa, #2864f0)";
  const label = variant === "promo" ? "PROMOTION" : "AD SLOT";
  const arrowColor = variant === "promo" ? "#2864f0" : "#2864f0";
  const badgeText =
    variant === "promo" ? formatBadgeDate(p.displayStart) : "PR";

  return (
    <Link
      href={`/promotions/${p.id}`}
      className="block bg-white rounded-[12px] overflow-hidden shadow-[0_2px_8px_rgba(0,0,0,0.06)] active:scale-[0.98] transition-transform"
    >
      <div
        className="relative w-full flex items-center justify-center text-white"
        style={{
          aspectRatio: "16 / 9",
          background: thumbGradient,
          fontWeight: 700,
          textTransform: "uppercase",
          letterSpacing: ".08em",
          fontSize: "13px",
        }}
      >
        {label}
        {variant === "ad" && p.sponsorName && (
          <span
            className="absolute top-2 right-2 bg-white/90 text-[#1e46aa] text-[10px] font-bold px-2 py-0.5 rounded-[4px]"
            style={{ letterSpacing: ".05em" }}
          >
            PR / {p.sponsorName}
          </span>
        )}
      </div>
      <span
        className="inline-block -mt-[18px] ml-3 bg-white px-2.5 py-1 rounded-tr-[8px] text-[11px] font-bold"
        style={{ color: variant === "promo" ? "#2864f0" : "#1e46aa" }}
      >
        {badgeText}
      </span>
      <div className="px-3.5 pt-2 pb-3.5">
        <h3 className="text-[15px] font-bold text-[#323232] leading-[1.4] mb-1.5">
          {p.title}
        </h3>
        <p className="text-[12px] text-[#595959] leading-[1.5] m-0">
          {p.summary ?? p.body}
        </p>
      </div>
      <span
        className="block text-right text-[12px] font-bold px-3.5 pb-3"
        style={{ color: arrowColor }}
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

  return (
    <div className="min-h-screen bg-[#f8f9fb]">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-[#e7e7e7]">
        <div className="max-w-[560px] mx-auto px-4 h-14 flex items-center justify-between">
          <Link href="/" className="font-bold text-[16px] text-[#323232]">
            Poker Rakeback
          </Link>
          <RoleSwitcher />
        </div>
      </header>

      {/* Hero */}
      {hero ? (
        <section
          className="text-white"
          style={{ background: "linear-gradient(135deg, #1e46aa, #2864f0)" }}
        >
          <div className="max-w-[560px] mx-auto px-4 py-10 text-center">
            <div className="mb-4">
              <span
                className="inline-block bg-white/15 backdrop-blur px-3 py-1 rounded-[6px] text-[11px] font-bold text-white"
                style={{ letterSpacing: ".08em" }}
              >
                PR / {hero.sponsorName ?? "Sponsor"}
              </span>
            </div>
            <h1
              className="text-[28px] mb-3 leading-[1.2]"
              style={italicHeadingStyle}
            >
              {hero.title}
            </h1>
            <p className="text-[14px] opacity-90 mb-6 leading-[1.6]">
              {hero.summary ?? hero.body}
            </p>
            <div className="flex flex-col gap-2">
              <Link href="/signup">
                <Button
                  fullWidth
                  size="lg"
                  variant="primary"
                  className="bg-white !text-[#1e46aa] border-white hover:bg-white/90"
                >
                  新規登録して始める
                </Button>
              </Link>
              <Link href="/login">
                <Button
                  fullWidth
                  size="lg"
                  variant="secondary"
                  className="bg-transparent border-white !text-white hover:bg-white/10"
                >
                  ログイン
                </Button>
              </Link>
            </div>
          </div>
        </section>
      ) : (
        // Hero ad が無い場合のフォールバック（自社CTA）
        <section
          className="text-white"
          style={{ background: "linear-gradient(135deg, #1e46aa, #2864f0)" }}
        >
          <div className="max-w-[560px] mx-auto px-4 py-10 text-center">
            <h1
              className="text-[28px] mb-3 leading-[1.2]"
              style={italicHeadingStyle}
            >
              Poker Rakeback
            </h1>
            <p className="text-[14px] opacity-90 mb-6 leading-[1.6]">
              海外ポーカールームでのプレイ時間が、円建てポイントに。宿泊・食事券と交換できます。
            </p>
            <div className="flex flex-col gap-2">
              <Link href="/signup">
                <Button
                  fullWidth
                  size="lg"
                  variant="primary"
                  className="bg-white !text-[#1e46aa] border-white hover:bg-white/90"
                >
                  新規登録して始める
                </Button>
              </Link>
              <Link href="/login">
                <Button
                  fullWidth
                  size="lg"
                  variant="secondary"
                  className="bg-transparent border-white !text-white hover:bg-white/10"
                >
                  ログイン
                </Button>
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* プロモーションセクション */}
      {featured.length > 0 && (
        <section className="bg-[#f5f5f7]">
          <div className="max-w-[560px] mx-auto px-4 py-6">
            <div className="flex items-center justify-center py-3">
              <h2
                className="text-[24px] text-[#2864f0]"
                style={italicHeadingStyle}
              >
                プロモーション
              </h2>
            </div>
            <div className="grid gap-3">
              {featured.map((p) => (
                <PromoCard key={p.id} p={p} variant="promo" />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 広告枠セクション */}
      {ads.length > 0 && (
        <section className="bg-[#1f1f23]">
          <div className="max-w-[560px] mx-auto px-4 py-6">
            <div className="flex items-center justify-center py-3">
              <h2
                className="text-[24px] text-white"
                style={italicHeadingStyle}
              >
                広告枠
              </h2>
            </div>
            <div className="grid gap-3">
              {ads.map((p) => (
                <PromoCard key={p.id} p={p} variant="ad" />
              ))}
            </div>
            <p className="text-center text-[11px] text-white/60 mt-4">
              ※ プロモ/広告ともに同じ管理画面から入稿します
            </p>
          </div>
        </section>
      )}

      {/* ニュース */}
      <section className="bg-white border-t border-[#e7e7e7]">
        <div className="max-w-[560px] mx-auto px-4 py-6">
          <h2 className="text-[18px] font-bold text-[#323232] mb-3">お知らせ</h2>
          <ul className="divide-y divide-[#e7e7e7]">
            <li className="py-3">
              <div className="text-[11px] text-[#8c8989] tabular-nums">2026-04-15</div>
              <div className="text-[13px] text-[#323232] mt-0.5">
                春キャンペーン「2/5 NLで通算10時間プレイ達成で500ボーナスポイント」を開始しました
              </div>
            </li>
            <li className="py-3">
              <div className="text-[11px] text-[#8c8989] tabular-nums">2026-04-10</div>
              <div className="text-[13px] text-[#323232] mt-0.5">
                フィリピン・マニラの新規提携ポーカールームを追加
              </div>
            </li>
            <li className="py-3">
              <div className="text-[11px] text-[#8c8989] tabular-nums">2026-04-01</div>
              <div className="text-[13px] text-[#323232] mt-0.5">
                ポイント交換メニューを拡充しました
              </div>
            </li>
          </ul>
        </div>
      </section>

      {/* CTA for guest */}
      {state.auth.role === null && (
        <section className="max-w-[560px] mx-auto px-4 py-8 text-center">
          <h2 className="text-[18px] font-bold text-[#323232] mb-2">
            アカウントを作ってポイントを貯めよう
          </h2>
          <p className="text-[13px] text-[#595959] mb-5">
            海外ポーカールームでのプレイ時間が円建てポイントになります。宿泊や食事券と交換できます。
          </p>
          <Link href="/signup">
            <Button fullWidth size="lg">
              新規登録する（無料）
            </Button>
          </Link>
        </section>
      )}

      {/* Footer */}
      <footer className="bg-[#323232] text-white">
        <div className="max-w-[560px] mx-auto px-4 py-8 text-[12px] space-y-2">
          <p className="font-bold text-[13px]">Poker Rakeback（モック環境）</p>
          <p className="text-white/70">
            このアプリはバックエンドを持たないローカルモックです。データはブラウザのlocalStorageに保存されます。
          </p>
          <p className="text-white/70">公式LINE（モック表示）: @poker-rakeback</p>
          <p className="pt-2">
            <a href="/reference/index.html" className="text-white underline">
              デザイン参考 (somuchpoker.com ベース) を見る
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
}
