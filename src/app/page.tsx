"use client";

import Link from "next/link";
import { useMockStore } from "@/lib/mock-store/provider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { RoleSwitcher } from "@/components/nav/role-switcher";
import { StatusTag } from "@/components/ui/status-tag";
import { formatJstDate } from "@/lib/mock-store/selectors";

export default function TopPage() {
  const { state } = useMockStore();
  const promos = state.promotions.filter((p) => p.status === "active");
  const hero = promos.find((p) => p.kind === "ad" && p.placement === "top_hero");
  const featured = promos.filter((p) => p.kind === "promo");
  const ads = promos.filter((p) => p.kind === "ad" && p.placement !== "top_hero");

  return (
    <div className="min-h-screen">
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
      {hero && (
        <section className="bg-gradient-to-br from-[#1e46aa] to-[#2864f0] text-white">
          <div className="max-w-[560px] mx-auto px-4 py-10 text-center">
            <div className="mb-4">
              <StatusTag tone="warning">PR / {hero.sponsorName ?? "Sponsor"}</StatusTag>
            </div>
            <h1 className="text-[24px] font-bold mb-3">{hero.title}</h1>
            <p className="text-[14px] opacity-90 mb-6">{hero.body}</p>
            <div className="flex flex-col gap-2">
              <Link href="/signup">
                <Button fullWidth size="lg" variant="primary" className="bg-white !text-[#1e46aa] border-white">
                  新規登録して始める
                </Button>
              </Link>
              <Link href="/login">
                <Button fullWidth size="lg" variant="secondary" className="bg-transparent border-white !text-white hover:bg-white/10">
                  ログイン
                </Button>
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* 注目プロモーション */}
      {featured.length > 0 && (
        <section className="max-w-[560px] mx-auto px-4 py-6">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[18px] font-bold text-[#323232]">注目のプロモーション</h2>
            <span className="text-[12px] text-[#8c8989]">{featured.length}件</span>
          </div>
          <div className="grid gap-3">
            {featured.map((p) => (
              <Card key={p.id} className="flex flex-col">
                <div className="mb-2">
                  <StatusTag tone="success">PROMOTION</StatusTag>
                </div>
                <h3 className="text-[16px] font-bold text-[#323232] mb-1">{p.title}</h3>
                <p className="text-[13px] text-[#595959] flex-1">{p.body}</p>
                <p className="text-[11px] text-[#8c8989] mt-2">
                  {formatJstDate(p.displayStart)} 〜 {formatJstDate(p.displayEnd)}
                </p>
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* Inline Ad */}
      {ads.length > 0 && (
        <section className="max-w-[560px] mx-auto px-4 pb-6">
          <h2 className="text-[18px] font-bold text-[#323232] mb-3">大型トーナメント情報</h2>
          <div className="grid gap-3">
            {ads.map((p) => (
              <Card key={p.id} className="flex flex-col gap-3">
                <div className="w-full h-24 bg-gradient-to-br from-[#1e46aa] to-[#2864f0] rounded-[8px] flex items-center justify-center text-white font-bold text-[14px]">
                  {p.sponsorName ?? "SPONSOR"}
                </div>
                <div>
                  <div className="mb-2">
                    <StatusTag tone="warning">PR / {p.sponsorName}</StatusTag>
                  </div>
                  <h3 className="text-[16px] font-bold text-[#323232] mb-1">{p.title}</h3>
                  <p className="text-[13px] text-[#595959]">{p.body}</p>
                </div>
              </Card>
            ))}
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
              <div className="text-[13px] text-[#323232] mt-0.5">春キャンペーン「2/5 NLで通算10時間プレイ達成で500ボーナスポイント」を開始しました</div>
            </li>
            <li className="py-3">
              <div className="text-[11px] text-[#8c8989] tabular-nums">2026-04-10</div>
              <div className="text-[13px] text-[#323232] mt-0.5">フィリピン・マニラの新規提携ポーカールームを追加</div>
            </li>
            <li className="py-3">
              <div className="text-[11px] text-[#8c8989] tabular-nums">2026-04-01</div>
              <div className="text-[13px] text-[#323232] mt-0.5">ポイント交換メニューを拡充しました</div>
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
            <Button fullWidth size="lg">新規登録する（無料）</Button>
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
