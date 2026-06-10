"use client";

import { useEffect, useState } from "react";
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
      { href: "/admin/kyc-verifications", label: "本人確認（KYC）", description: "新規プレイヤーのパスポート写真確認・承認" },
      { href: "/admin/point-exchanges", label: "ポイント交換承認", description: "プレイヤーからの交換リクエスト承認" },
      { href: "/admin/movements", label: "テーブル移動履歴", description: "全プレイヤー横断のテーブル移動履歴を検索・確認" },
    ],
  },
  {
    title: "マスタ",
    items: [
      { href: "/admin/players", label: "プレイヤー管理", description: "全プレイヤー一覧・詳細" },
      { href: "/admin/rooms", label: "国・ルーム管理", description: "国と店舗の親子構造を管理" },
      { href: "/admin/shop-staffs", label: "店舗アカウント管理", description: "アカウント作成・パスワード発行" },
      { href: "/admin/admins", label: "管理者アカウント", description: "管理者の追加・パスワードリセット" },
    ],
  },
  {
    title: "ポイント設計",
    items: [
      { href: "/admin/room-point-settings", label: "店舗別ポイント設定", description: "店舗ごとの時間あたり付与ポイントを設定" },
      { href: "/admin/campaigns", label: "キャンペーン/ルール", description: "継続付与型・達成報酬型のルール" },
      { href: "/admin/exchange-rates", label: "換算レート", description: "地域通貨→円建てポイント" },
      { href: "/admin/exchange-menus", label: "交換メニュー", description: "宿泊・食事券などの交換先" },
    ],
  },
  {
    title: "コンテンツ",
    items: [
      { href: "/admin/content", label: "プロモ・広告CMS", description: "トップページのプロモと広告を統合管理" },
    ],
  },
  {
    title: "営業",
    items: [
      { href: "/admin/estimate-responses", label: "見積もり回答", description: "チェックシートから送信された見積もり回答の一覧" },
    ],
  },
];

export default function AdminMorePage() {
  const { state } = useMockStore();
  const pendingExchanges = state.exchangeRequests.filter((r) => r.status === "requested").length;

  const [pendingKyc, setPendingKyc] = useState(0);
  useEffect(() => {
    fetch("/api/kyc/list")
      .then((res) => res.json())
      .then((data) => {
        if (data?.records) {
          setPendingKyc(data.records.filter((r: { status: string }) => r.status === "pending").length);
        }
      })
      .catch(() => {});
  }, []);

  return (
    <PageContainer>
      <PageHeader title="その他" description="管理者機能の一覧" />
      <div className="space-y-6">
        {sections.map((s) => (
          <div key={s.title}>
            <div className="text-[11px] font-bold text-[#6B7280] uppercase tracking-wider px-1 mb-2">
              {s.title}
            </div>
            <div className="space-y-2">
              {s.items.map((it) => {
                const badge =
                  (it.href === "/admin/point-exchanges" && pendingExchanges > 0) ? pendingExchanges
                  : (it.href === "/admin/kyc-verifications" && pendingKyc > 0) ? pendingKyc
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
          </div>
        ))}
      </div>

      <div className="mt-8">
        <MockResetButton />
      </div>
    </PageContainer>
  );
}
