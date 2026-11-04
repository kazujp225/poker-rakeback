"use client";

import { useEffect, useState } from "react";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { getShopCombinedPromoReportData, type ShopCombinedPromoReportResponse } from "@/lib/actions/content";
import { PromoReportView, REWARD_PER_HOUR, type ReportRecord } from "@/components/reports/promo-report-view";

/** 自店舗の全特典を1つの稼働レポートで表示する。 */
export default function ShopReportsPage() {
  const [report, setReport] = useState<ShopCombinedPromoReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(false);
    getShopCombinedPromoReportData()
      .then((data) => { if (!cancelled) setReport(data); })
      .catch(() => { if (!cancelled) setLoadError(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [retryCount]);

  if (loading || loadError || !report) {
    return (
      <PageContainer>
        <PageHeader title="稼働レポート" description="自店舗の全特典の稼働をまとめて確認できます。" />
        <Card className="space-y-3 py-10 text-center text-[13px] text-[color:var(--ink-3)]">
          {loading ? "読み込み中..." : <>
            <p role="alert">稼働レポートを読み込めませんでした。</p>
            <Button variant="secondary" onClick={() => setRetryCount((count) => count + 1)}>再試行</Button>
          </>}
        </Card>
      </PageContainer>
    );
  }

  const records: ReportRecord[] = report.records.map((record) => ({
    ...record,
    reward: record.pointGrantType === "per_buyin" ? record.reward : Math.floor(record.playTime) * REWARD_PER_HOUR,
    note: record.note || undefined,
  }));

  return (
    <PromoReportView
      title="全特典"
      pointGrantType={null}
      promoRecords={records}
      roomNames={report.roomName ? [report.roomName] : []}
      backHref="/shop/more"
      showRoomFilter={false}
      showPromoColumn
      description={`${report.roomName || "自店舗"}の全特典の稼働をまとめて表示します。特典を指定した稼働はその特典だけに出ます。指定の無い過去の稼働は、期間が重なる特典ごとに出ます。`}
    />
  );
}
