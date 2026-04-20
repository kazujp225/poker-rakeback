"use client";

import Link from "next/link";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { MockResetButton } from "@/components/mock-reset-button";

type Item = { href: string; label: string; description: string };

const sections: { title: string; items: Item[] }[] = [
  {
    title: "運用",
    items: [
      { href: "/admin/point-exchanges", label: "ポイント交換承認", description: "プレイヤーからの交換リクエスト承認" },
    ],
  },
  {
    title: "マスタ",
    items: [
      { href: "/admin/players", label: "プレイヤー管理", description: "全プレイヤー一覧・詳細" },
      { href: "/admin/rooms", label: "国・ルーム管理", description: "国と店舗の親子構造を管理" },
      { href: "/admin/shop-staffs", label: "店舗スタッフ管理", description: "アカウント作成・パスワード発行" },
    ],
  },
  {
    title: "ポイント設計",
    items: [
      { href: "/admin/campaigns", label: "キャンペーン/ルール", description: "継続付与型・達成報酬型のルール" },
      { href: "/admin/exchange-rates", label: "換算レート", description: "地域通貨→円建てポイント" },
      { href: "/admin/exchange-menus", label: "交換メニュー", description: "宿泊・食事券などの交換先" },
    ],
  },
  {
    title: "コンテンツ",
    items: [
      { href: "/admin/promotions", label: "プロモ・広告CMS", description: "トップページのプロモと広告を統合管理" },
    ],
  },
];

export default function AdminMorePage() {
  const { state } = useMockStore();
  const pendingExchanges = state.exchangeRequests.filter((r) => r.status === "requested").length;

  return (
    <PageContainer>
      <PageHeader title="その他" description="管理者機能の一覧" />
      <div className="space-y-6">
        {sections.map((s) => (
          <div key={s.title}>
            <div className="text-[11px] font-bold text-[#8c8989] uppercase tracking-wider px-1 mb-2">
              {s.title}
            </div>
            <div className="space-y-2">
              {s.items.map((it) => {
                const badge = it.href === "/admin/point-exchanges" && pendingExchanges > 0 ? pendingExchanges : null;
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
            </div>
          </div>
        ))}
      </div>

      <div className="mt-8">
        <MockResetButton />
      </div>
    </PageContainer>
  );
}
