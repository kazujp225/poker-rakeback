"use client";

import { useMemo, useState } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { INK } from "@/lib/theme";
import type { Promotion } from "@/lib/mock-store/types";
import { MobileHeader } from "@/components/top/mobile-header";
import { DesktopKeyVisual } from "@/components/top/desktop-key-visual";
import { DesktopSidebar } from "@/components/top/desktop-sidebar";
import { MainColumn } from "@/components/top/main-column";

export default function TopPage() {
  const { state } = useMockStore();
  const [menuOpen, setMenuOpen] = useState(false);

  const activePromotions = useMemo(
    () => state.promotions.filter((p) => p.status === "active").sort((a, b) => a.sortOrder - b.sortOrder),
    [state.promotions],
  );

  const featured = activePromotions.filter((p) => p.kind === "promo");
  const ads = activePromotions.filter((p) => p.kind === "ad");
  const heroPromotion = featured[0] ?? activePromotions[0];

  const samplePromotions = useMemo<Promotion[]>(() => {
    const baseDate = new Date().toISOString();
    return [
      {
        id: "sample-topics-1",
        kind: "promo",
        title: "マニラ週末レース, 参加者向け宿泊サポート",
        summary: "金土の稼働時間に応じてホテル優待を獲得できるサンプル記事。",
        body: "ホテル優待とミール券をまとめて案内する記事カード。",
        imageKey: "/promo/manila-low-rate.jpeg",
        linkUrl: "#topics",
        placement: "inline",
        displayStart: baseDate,
        displayEnd: baseDate,
        sortOrder: 100,
        status: "active",
        createdAt: baseDate,
      },
      {
        id: "sample-topics-2",
        kind: "promo",
        title: "ソウル遠征組向け, 新規登録ボーナス導線",
        summary: "初回登録から現地カード連携までを一気に見せるサンプル記事。",
        body: "現地利用前に読む想定の紹介記事。",
        imageKey: "/promo/newport-resort.jpeg",
        linkUrl: "#topics",
        placement: "inline",
        displayStart: baseDate,
        displayEnd: baseDate,
        sortOrder: 101,
        status: "active",
        createdAt: baseDate,
      },
      {
        id: "sample-campaign-1",
        kind: "promo",
        title: "LINE登録で抽選参加, 旅費サポート企画",
        summary: "SNSキャンペーン帯に流す用のサンプル記事。",
        body: "登録促進と拡散の見本。",
        imageKey: "/promo/monkey-jackpot.jpeg",
        linkUrl: "#campaign",
        placement: "inline",
        displayStart: baseDate,
        displayEnd: baseDate,
        sortOrder: 102,
        status: "active",
        createdAt: baseDate,
      },
      {
        id: "sample-campaign-2",
        kind: "promo",
        title: "紹介コード共有で, 食事券ポイント上乗せ",
        summary: "SNS上の共有を促す見本カード。",
        body: "サンプル用のキャンペーン記事。",
        imageKey: "/promo/monkey-standup.jpeg",
        linkUrl: "#campaign",
        placement: "inline",
        displayStart: baseDate,
        displayEnd: baseDate,
        sortOrder: 103,
        status: "active",
        createdAt: baseDate,
      },
      {
        id: "sample-event-1",
        kind: "ad",
        title: "台北提携ルーム, 深夜帯フードサービス案内",
        summary: "イベント帯に流す店舗紹介のサンプル記事。",
        body: "提携先の雰囲気を見せるカード。",
        imageKey: "/promo/prime-poker-club.jpeg",
        linkUrl: "#event",
        placement: "inline",
        displayStart: baseDate,
        displayEnd: baseDate,
        sortOrder: 104,
        status: "active",
        createdAt: baseDate,
      },
      {
        id: "sample-event-2",
        kind: "ad",
        title: "リゾート連携, 宿泊交換メニューの使い方",
        summary: "イベントと交換先を結ぶ説明カードの見本。",
        body: "カルーセル表示用のサンプル。",
        imageKey: "/promo/manila-low-rate.jpeg",
        linkUrl: "#event",
        placement: "inline",
        displayStart: baseDate,
        displayEnd: baseDate,
        sortOrder: 105,
        status: "active",
        createdAt: baseDate,
      },
    ];
  }, []);

  const spotlightPromotions = ((featured.length > 0 ? featured : activePromotions).slice(0, 5).concat(samplePromotions.slice(0, 3))).slice(0, 6);
  const campaignPromotions = ((featured.slice(1).length > 0 ? featured.slice(1) : activePromotions).slice(0, 4).concat(samplePromotions.slice(2, 4))).slice(0, 6);
  const adPromotions = ((ads.length > 0 ? ads : activePromotions).slice(0, 4).concat(samplePromotions.slice(4, 6))).slice(0, 6);
  const desktopAdItems = ((ads.length > 0 ? ads : []).concat(samplePromotions.slice(4, 6), samplePromotions.slice(0, 2))).slice(0, 4);

  const navItems = [
    { href: "#top", label: "ホーム" },
    { href: "#topics", label: "トピックス" },
    { href: "#campaign", label: "SNSキャンペーン" },
    { href: "#event", label: "イベント" },
  ];

  return (
    <div id="top" className="min-h-screen" style={{ background: "#fffdf7", color: INK }}>
      <MobileHeader menuOpen={menuOpen} setMenuOpen={setMenuOpen} navItems={navItems} />

      <div className="mx-auto lg:grid lg:min-h-screen lg:max-w-[1600px] lg:grid-cols-[minmax(280px,0.86fr)_minmax(520px,640px)_minmax(220px,280px)]">
        <div className="hidden lg:block">
          <DesktopKeyVisual heroPromotion={heroPromotion} adCarouselItems={desktopAdItems} />
        </div>

        <div className="min-w-0 lg:border-x" style={{ borderColor: "rgba(36,25,22,0.18)" }}>
          <MainColumn
            heroPromotion={heroPromotion}
            spotlightPromotions={spotlightPromotions}
            campaignPromotions={campaignPromotions}
            adPromotions={adPromotions}
          />
        </div>

        <DesktopSidebar navItems={navItems} />
      </div>
    </div>
  );
}
