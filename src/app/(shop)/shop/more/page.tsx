"use client";

import Link from "next/link";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { MockResetButton } from "@/components/mock-reset-button";

const items = [
  { href: "/shop/players", label: "プレイヤー", description: "自店舗のプレイヤー検索・詳細" },
  { href: "/shop/point-approvals", label: "ポイント承認", description: "自店舗のセッションに紐づく付与を承認" },
  { href: "/shop/billing", label: "支払金額", description: "個人別+合計の支払金額（地域通貨）" },
  { href: "/shop/tables", label: "テーブルマスタ", description: "自店舗のテーブル編集" },
];

export default function ShopMorePage() {
  const { state } = useMockStore();
  if (state.auth.role !== "shop_staff") return null;
  const roomId = state.auth.roomId;
  const pendingApprovals = state.shopApprovals.filter(
    (sa) => sa.roomId === roomId && sa.shopStatus === "pending"
  ).length;
  const pendingPoints = state.ledger.filter((e) => e.status === "pending" && e.entryType === "grant" && state.sessions.find((s) => s.id === e.relatedSessionId)?.roomId === roomId).length;

  return (
    <PageContainer>
      <PageHeader title="その他" description="各種管理機能" />
      <div className="space-y-2">
        {items.map((it) => {
          const badge = it.href === "/shop/point-approvals" && pendingPoints > 0 ? pendingPoints : null;
          return (
            <Link key={it.href} href={it.href}>
              <Card className="!p-4 hover:bg-[#f0f4fa] transition-colors">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-bold text-[15px] text-[#323232]">{it.label}</div>
                    <div className="text-[12px] text-[#8c8989] mt-0.5">{it.description}</div>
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
        <div className="text-[11px] text-[#8c8989] mt-4 px-1">
          プロモ認証の承認待ち: {pendingApprovals}件
        </div>
      </div>

      <div className="mt-8">
        <MockResetButton />
      </div>
    </PageContainer>
  );
}
