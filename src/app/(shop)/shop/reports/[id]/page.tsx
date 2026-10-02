"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toaster";
import { getShopPromoReportData, type ShopPromoReportResponse } from "@/lib/actions/content";
import { PromoReportView, REWARD_PER_HOUR, type ReportRecord } from "@/components/reports/promo-report-view";

/** 店舗スタッフ用：管理者と同じ稼働レポートを、自店舗の稼働だけに絞って表示する。 */
export default function ShopPromoReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [report, setReport] = useState<ShopPromoReportResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getShopPromoReportData(id)
      .then(setReport)
      .catch((error: unknown) =>
        toast(error instanceof Error ? error.message : "データの読み込みに失敗しました", "warning"),
      )
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <PageContainer>
        <div className="flex items-center justify-center h-64">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-[color:rgba(var(--overlay-rgb),0.1)] border-t-white/60" />
        </div>
      </PageContainer>
    );
  }

  if (!report) {
    return (
      <PageContainer>
        <PageHeader title="レポートが見つかりません" description="自店舗が対象の会員限定特典だけを表示できます。" />
        <Link href="/shop/reports">
          <Button variant="secondary">一覧に戻る</Button>
        </Link>
      </PageContainer>
    );
  }

  const records: ReportRecord[] = report.records.map((r) => ({
    date: r.date,
    month: r.month,
    name: r.name,
    startTime: r.startTime,
    endTime: r.endTime,
    playTime: r.playTime,
    buyinCount: r.buyinCount,
    // 管理者のレポートと同じ計算。時限式は承認時の台帳ポイント、従来型はプレイ時間（切り捨て）× 300。
    reward: report.promo.pointGrantType === "per_buyin" ? r.reward : Math.floor(r.playTime) * REWARD_PER_HOUR,
    roomName: r.roomName,
    rateLabel: r.rateLabel,
    note: r.note || undefined,
  }));

  return (
    <PromoReportView
      title={report.promo.title}
      pointGrantType={report.promo.pointGrantType}
      promoRecords={records}
      roomNames={report.promo.roomName ? [report.promo.roomName] : []}
      backHref="/shop/reports"
      showRoomFilter={false}
      description={`${report.promo.roomName}での稼働詳細と集計結果を表示します。`}
    />
  );
}
