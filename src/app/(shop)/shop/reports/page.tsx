"use client";

import { useEffect, useState } from "react";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { getShopCombinedPromoReportData, type ShopCombinedPromoReportResponse } from "@/lib/actions/content";
import { PromoReportView, REWARD_PER_HOUR, type ReportRecord } from "@/components/reports/promo-report-view";
import { mergeShopReportRecordsBySession } from "@/lib/reports/merge-shop-records";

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

  // 付与ポイントは特典ごとの方式で出してから、同じ稼働の行を1行にまとめる（特典名は「／」で並べ、ポイントは合計）。
  const records: ReportRecord[] = mergeShopReportRecordsBySession(report.records.map((record) => ({
    ...record,
    reward: record.pointGrantType === "per_buyin" ? record.reward : Math.floor(record.playTime) * REWARD_PER_HOUR,
  }))).map((record) => ({ ...record, note: record.note || undefined }));

  return (
    <PromoReportView
      title="全特典"
      pointGrantType={null}
      promoRecords={records}
      roomNames={report.roomName ? [report.roomName] : []}
      backHref="/shop/more"
      showRoomFilter={false}
      showPromoColumn
      description={`${report.roomName || "自店舗"}の全特典の稼働をまとめて表示します。1回の稼働は1行で、複数の特典にかかる過去の稼働は特典名を「／」で並べます。`}
    />
  );
}
