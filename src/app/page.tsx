"use client";

import { useEffect, useState } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { INK } from "@/lib/theme";
import { MobileHeader } from "@/components/top/mobile-header";
import { DesktopKeyVisual } from "@/components/top/desktop-key-visual";
import { DesktopSidebar } from "@/components/top/desktop-sidebar";
import { MainColumn } from "@/components/top/main-column";
import type { Promotion } from "@/lib/mock-store/types";

export default function TopPage() {
  const { state } = useMockStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const [dbPromos, setDbPromos] = useState<Promotion[] | null>(null);

  // DBコンテンツを非同期で取得
  useEffect(() => {
    fetch("/api/content/published")
      .then((r) => r.json())
      .then((data: Promotion[]) => {
        if (Array.isArray(data)) {
          const normalized = data.map((item) => ({
            ...item,
            imageKey: item.imageKey ?? undefined,
            linkUrl: item.linkUrl ?? undefined,
            sponsorName: item.sponsorName ?? undefined,
          }));
          setDbPromos(normalized);
        }
      })
      .catch(() => {});
  }, []);

  // SupabaseにあるIDはCMSを優先、ないものはmock-storeから補完
  const dbIds = new Set((dbPromos ?? []).map((d) => d.id));
  const mockFallback = state.promotions
    .filter((p) => p.status === "active" && !dbIds.has(p.id))
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const activePromotions: Promotion[] = [
    ...(dbPromos ?? []),
    ...mockFallback,
  ].sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99));

  const allPromos = activePromotions.filter((p) => p.kind === "promo");
  const allAds = activePromotions.filter((p) => p.kind === "ad");
  const heroPromotion = activePromotions.find((p) => p.placement === "top_hero") ?? allPromos[0] ?? activePromotions[0];
  const desktopAdItems = allAds.slice(0, 4);

  const navItems = [
    { href: "#top", label: "ホーム" },
    { href: "#topics", label: "トピックス" },
    { href: "#campaign", label: "SNSキャンペーン" },
    { href: "#event", label: "イベント" },
  ];

  return (
    <div id="top" className="min-h-screen" style={{ background: "#0B0E11", color: INK }}>
      <MobileHeader menuOpen={menuOpen} setMenuOpen={setMenuOpen} navItems={navItems} />

      <div className="mx-auto lg:grid lg:min-h-screen lg:max-w-[1600px] lg:grid-cols-[minmax(280px,0.86fr)_minmax(520px,640px)_minmax(220px,280px)]">
        <div className="hidden lg:block">
          <DesktopKeyVisual heroPromotion={heroPromotion} adItems={desktopAdItems} />
        </div>

        <div className="min-w-0 lg:border-x" style={{ borderColor: "rgba(255,255,255,0.05)" }}>
          <MainColumn
            heroPromotion={heroPromotion}
            allPromos={allPromos}
            allAds={allAds}
          />
        </div>

        <DesktopSidebar navItems={navItems} />
      </div>
    </div>
  );
}
