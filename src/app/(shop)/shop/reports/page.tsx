"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { StatusTag } from "@/components/ui/status-tag";
import { toast } from "@/components/ui/toaster";
import { getShopPromoReports, type ShopPromoReportSummary } from "@/lib/actions/content";

const STATUS_LABEL: Record<string, { label: string; tone: "success" | "neutral" | "warning" }> = {
  active: { label: "公開中", tone: "success" },
  draft: { label: "下書き", tone: "warning" },
  archived: { label: "終了", tone: "neutral" },
};

/** 店舗スタッフ用：自店舗が対象の会員限定特典ごとに、稼働レポート（スプレッドシート）を開く一覧。 */
export default function ShopReportsPage() {
  const [promos, setPromos] = useState<ShopPromoReportSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getShopPromoReports()
      .then(setPromos)
      .catch((error: unknown) =>
        toast(error instanceof Error ? error.message : "レポートの一覧を読み込めませんでした", "danger"),
      )
      .finally(() => setLoading(false));
  }, []);

  return (
    <PageContainer>
      <PageHeader
        title="稼働レポート"
        description="会員限定特典ごとに、自店舗での稼働をスプレッドシート形式で確認・CSVダウンロードできます"
      />
      {loading ? (
        <Card className="py-10 text-center text-[13px] text-[color:var(--ink-3)]">読み込み中...</Card>
      ) : promos.length === 0 ? (
        <Card className="py-10 text-center text-[13px] text-[color:var(--ink-3)]">
          自店舗が対象の会員限定特典で、承認済みの申込はまだありません
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {promos.map((promo) => {
            const status = STATUS_LABEL[promo.status] ?? STATUS_LABEL.archived;
            return (
              <Link key={promo.id} href={`/shop/reports/${promo.id}`} className="block">
                <Card className="h-full transition-colors hover:border-[color:var(--accent)]">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <StatusTag tone={status.tone}>{status.label}</StatusTag>
                    <span className="text-[11px] text-[color:var(--ink-4)]">
                      {`承認済みの申込 ${promo.approvedApplications}件`}
                    </span>
                  </div>
                  <h2 className="break-words text-[15px] font-bold text-[color:var(--ink-1)]">{promo.title}</h2>
                  <p className="mt-2 text-[12px] font-bold text-[color:var(--accent-ink)]">レポートを開く →</p>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </PageContainer>
  );
}
