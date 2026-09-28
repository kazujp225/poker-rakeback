"use client";

import Link from "next/link";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { MockResetButton } from "@/components/mock-reset-button";

type Item = { href: string; label: string; description: string };

const sections: { title: string; items: Item[] }[] = [
  {
    title: "運用",
    items: [
      { href: "/admin/active-sessions", label: "稼動の強制終了", description: "誤って稼働中のセッションを確認して強制終了" },
      { href: "/admin/kyc-verifications", label: "本人確認審査", description: "提出されたパスポートと本人写真を確認して承認・却下" },
      { href: "/admin/promo-applications", label: "特典申請", description: "本名・パスポート画像・航空券画像を確認して承認" },
      { href: "/admin/session-corrections", label: "稼働時間修正申請", description: "開始・休憩・終了時刻の修正申請を比較して承認" },
      { href: "/admin/session-buyins", label: "バイイン申請", description: "バイイン申請を確認・承認します" },
      { href: "/admin/point-purchases", label: "ポイント決済履歴", description: "全店舗のQR会計を確認" },
      { href: "/admin/movements", label: "テーブル移動履歴", description: "全プレイヤー横断のテーブル移動履歴を検索・確認" },
    ],
  },
  {
    title: "マスタ",
    items: [
      { href: "/admin/players", label: "プレイヤー管理", description: "全プレイヤー一覧・詳細" },
      { href: "/admin/rooms", label: "国・ルーム管理", description: "国と店舗の親子構造を管理" },
      { href: "/admin/tables", label: "テーブル・レートマスタ", description: "店舗を選択してテーブルとレート情報を管理" },
      { href: "/admin/shop-staffs", label: "店舗アカウント管理", description: "アカウント作成・パスワード発行" },
      { href: "/admin/admins", label: "管理者アカウント", description: "管理者の追加・パスワードリセット" },
    ],
  },
  {
    title: "ポイント設計",
    items: [
      { href: "/admin/content", label: "プロモーション別ポイント設定", description: "プロモ作成時に、そのプロモ専用の付与方式とポイント数を設定" },
      { href: "/admin/exchange-rates", label: "換算レート", description: "地域通貨→円建てポイント" },
      { href: "/admin/store-products", label: "店舗商品一覧", description: "各店舗が登録した宿泊・食事などの商品を監査" },
    ],
  },
  {
    title: "コンテンツ",
    items: [
      { href: "/admin/content", label: "プロモ・広告コンテンツ", description: "トップページのプロモと広告を統合管理" },
    ],
  },
];

export default function AdminMorePage() {
  return (
    <PageContainer>
      <PageHeader title="その他" description="管理者機能の一覧" />
      <div className="space-y-6">
        {sections.map((s) => (
          <div key={s.title}>
            <div className="text-[11px] font-bold text-[color:var(--ink-4)] uppercase tracking-wider px-1 mb-2">
              {s.title}
            </div>
            <div className="space-y-2">
              {s.items.map((it) => {
                return (
                  <Link key={it.href} href={it.href}>
                    <Card className="!p-4 hover:bg-[color:var(--surface-4)] transition-colors">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="font-bold text-[15px] text-[color:var(--ink-1)]">{it.label}</div>
                          <div className="text-phrase text-[12px] text-[color:var(--ink-4)] mt-0.5">{it.description}</div>
                        </div>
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
