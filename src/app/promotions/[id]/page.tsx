"use client";

// プロモ / 広告の詳細ページ。
// - /promotions/[id] で state.promotions から該当アイテムを取り出し表示
// - kind=promo / ad の共通テンプレート、色・eyebrow・CTAだけ kind で切替
// - モバイル特化（max-w-[560px] の縦1カラム）
// - 下部固定 CTA と被らないよう本文側に padding-bottom 180px

import Link from "next/link";
import { use } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { formatJstDate } from "@/lib/mock-store/selectors";
import type { Promotion } from "@/lib/mock-store/types";

type MetaRow = { label: string; value: string };

// kind ごとの見た目・CTAの差分をまとめる
function getKindConfig(kind: Promotion["kind"]) {
  if (kind === "promo") {
    return {
      eyebrow: "PROMOTION",
      heroGradient: "linear-gradient(135deg, #2864f0, #1e46aa)",
      ctaLabel: "プロモに申し込む",
      ctaColor: "#2864f0",
    } as const;
  }
  return {
    eyebrow: "AD SLOT",
    heroGradient: "linear-gradient(135deg, #1e46aa, #2864f0)",
    ctaLabel: "広告主へ問い合わせる",
    ctaColor: "#2864f0",
  } as const;
}

// promo はログイン中プレイヤーなら /player/profile、未ログインなら /signup
function getPromoCtaHref(isPlayerLoggedIn: boolean): string {
  return isPlayerLoggedIn ? "/player/profile" : "/signup";
}

// 配信面の日本語ラベル
const placementLabel: Record<Promotion["placement"], string> = {
  top_hero: "トップページ ヒーロースロット",
  inline: "インライン",
  sidebar: "サイドバー",
};

// meta DL に出す行の組み立て（値があるものだけ）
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

  // 項目が見つからない場合のフォールバック
  if (!item) {
    return (
      <div className="min-h-screen bg-[#f8f9fb]">
        <header className="bg-white border-b border-[#e7e7e7]">
          <div className="mx-auto max-w-[560px] px-4 h-14 flex items-center justify-between">
            <Link href="/" className="text-[14px] font-bold text-[#323232]">
              Poker Rakeback
            </Link>
            <Link href="/" className="text-[12px] text-[#2864f0] hover:underline">
              一覧へ戻る
            </Link>
          </div>
        </header>

        <main className="mx-auto max-w-[560px] px-4 py-10">
          <h1 className="text-[18px] font-bold text-[#323232] mb-2">
            見つかりません
          </h1>
          <p className="text-[13px] text-[#595959] leading-6 mb-6">
            ID: {id} のプロモ / 広告は存在しません。すでに掲載終了している可能性があります。
          </p>
          <Link
            href="/"
            className="inline-flex items-center justify-center h-11 px-4 rounded-[8px] border border-[#2864f0] text-[#2864f0] text-[14px] font-bold hover:bg-[#f0f4fa]"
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
    <div className="min-h-screen bg-[#f8f9fb]">
      {/* ヘッダー */}
      <header className="bg-white border-b border-[#e7e7e7]">
        <div className="mx-auto max-w-[560px] px-4 h-14 flex items-center justify-between">
          <Link href="/" className="text-[14px] font-bold text-[#323232]">
            Poker Rakeback
          </Link>
          <Link href="/" className="text-[12px] text-[#2864f0] hover:underline">
            一覧へ戻る
          </Link>
        </div>
      </header>

      {/* Hero */}
      <div
        className="w-full"
        style={{ background: config.heroGradient }}
      >
        <div className="mx-auto max-w-[560px] px-4 py-8 text-white">
          <span className="inline-block text-[11px] tracking-[0.12em] font-bold opacity-90">
            {config.eyebrow}
          </span>
          <h1
            className="mt-2 text-white"
            style={{
              fontStyle: "italic",
              fontWeight: 900,
              textTransform: "uppercase",
              fontSize: "20px",
              lineHeight: 1.2,
            }}
          >
            {item.title}
          </h1>
        </div>
      </div>

      {/* 本文 */}
      <article
        className="mx-auto max-w-[560px] px-4 pt-5"
        style={{ paddingBottom: 180 }}
      >
        {item.summary && (
          <p className="text-[13px] text-[#595959] leading-6">{item.summary}</p>
        )}

        {metaRows.length > 0 && (
          <div className="mt-4 bg-white border border-[#e7e7e7] rounded-[12px] p-4">
            <dl className="text-[13px]">
              {metaRows.map((row, idx) => (
                <div
                  key={row.label}
                  className={
                    idx === 0
                      ? "flex flex-col gap-1"
                      : "mt-3 pt-3 border-t border-[#f0f0f0] flex flex-col gap-1"
                  }
                >
                  <dt className="text-[11px] text-[#8c8989] tracking-[0.02em]">
                    {row.label}
                  </dt>
                  <dd className="text-[13px] text-[#323232] leading-6 break-words">
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}

        {item.body && (
          <section className="mt-6">
            <h2 className="text-[16px] font-bold text-[#323232] mb-2">詳細</h2>
            <p
              className="text-[14px] text-[#323232] leading-7"
              style={{ whiteSpace: "pre-wrap" }}
            >
              {item.body}
            </p>
          </section>
        )}

        {item.terms && item.terms.length > 0 && (
          <section className="mt-6">
            <h2 className="text-[16px] font-bold text-[#323232] mb-2">
              注意事項
            </h2>
            <ul className="list-disc pl-5 space-y-1 text-[13px] text-[#595959] leading-6">
              {item.terms.map((term, idx) => (
                <li key={idx}>{term}</li>
              ))}
            </ul>
          </section>
        )}
      </article>

      {/* 下部固定 CTA */}
      <div
        className="fixed bottom-0 left-0 right-0 bg-white border-t border-[#e7e7e7]"
        style={{ boxShadow: "0 -2px 8px rgba(0,0,0,0.06)" }}
      >
        <div className="mx-auto max-w-[560px] px-4 py-3 flex flex-col items-stretch gap-2">
          <Link
            href={ctaHref}
            className="inline-flex items-center justify-center h-12 rounded-[8px] text-white text-[15px] font-bold"
            style={{ backgroundColor: config.ctaColor }}
          >
            {config.ctaLabel}
          </Link>
          <Link
            href="/"
            className="inline-flex items-center justify-center h-9 text-[13px] text-[#2864f0] hover:underline"
          >
            一覧に戻る
          </Link>
        </div>
      </div>
    </div>
  );
}
