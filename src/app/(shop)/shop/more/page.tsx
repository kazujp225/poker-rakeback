"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { MockResetButton } from "@/components/mock-reset-button";
import { useMockStore } from "@/lib/mock-store/provider";

const items = [
  { href: "/shop/players", label: "プレイヤー", description: "自店舗のプレイヤー検索・詳細" },
  { href: "/shop/point-approvals", label: "ポイント承認", description: "自店舗のセッションに紐づく付与を承認" },
  { href: "/shop/promo-approvals", label: "プロモ来店予定一覧", description: "管理者承認済みの来店予定プレイヤーを閲覧" },
  { href: "/shop/products", label: "商品管理", description: "QR会計で販売する商品・サービスを登録" },
  { href: "/shop/billing", label: "支払金額", description: "個人別+合計の支払金額（地域通貨）" },
  { href: "/shop/tables", label: "テーブルマスタ", description: "自店舗のテーブル編集" },
];

export default function ShopMorePage() {
  const { state } = useMockStore();
  const [pendingPoints, setPendingPoints] = useState(0);

  useEffect(() => {
    fetch("/api/points/shop-pending")
      .then((res) => res.json())
      .then((data) => {
        if (data?.entries) setPendingPoints(data.entries.length);
      })
      .catch(() => {});
  }, []);

  return (
    <PageContainer>
      <PageHeader title="その他" description="各種管理機能" />
      <div className="space-y-2">
        {items.map((it) => {
          const badge =
            it.href === "/shop/point-approvals" && pendingPoints > 0
              ? pendingPoints
              : null;
          return (
            <Link key={it.href} href={it.href}>
              <Card className="!p-4 hover:bg-[#22262E] transition-colors">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-bold text-[15px] text-[#E5E7EB]">{it.label}</div>
                    <div className="text-[12px] text-[#6B7280] mt-0.5">{it.description}</div>
                  </div>
                  {badge !== null && (
                    <span className="text-[11px] font-bold bg-[#dc1e32] text-white rounded-full h-5 min-w-5 px-1.5 flex items-center justify-center">
                      {badge}
                    </span>
                  )}
                </div>
              </Card>
            </Link>
          );
        })}

      </div>

      <div className="mt-8">
        <MockResetButton />
      </div>
    </PageContainer>
  );
}
