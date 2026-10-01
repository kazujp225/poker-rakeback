"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { getRooms } from "@/lib/actions/master";
import { getContentItem, getPromoReportData, type ContentItem } from "@/lib/actions/content";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toaster";
import { PromoReportView, REWARD_PER_HOUR, type ReportRecord } from "@/components/reports/promo-report-view";

export default function PromoReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [promo, setPromo] = useState<ContentItem | null>(null);
  const [rooms, setRoomsList] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  // DBからフェッチする動的データ用のステート
  const [promoRecords, setPromoRecords] = useState<ReportRecord[]>([]);

  useEffect(() => {
    async function loadData() {
      try {
        const p = await getContentItem(id);
        setPromo(p);
        const rList = await getRooms();
        setRoomsList(rList);

        // 動的データ取得
        const reportData = await getPromoReportData(id);
        const formattedRecords: ReportRecord[] = reportData.records.map((r) => ({
          date: r.date,
          month: r.month,
          name: r.name,
          startTime: r.startTime,
          endTime: r.endTime,
          playTime: r.playTime,
          buyinCount: r.buyinCount,
          // 時限式は承認時の台帳ポイント、従来型はプレイ時間（切り捨て）× 300。
          reward: p?.pointGrant?.type === "per_buyin" ? r.reward : Math.floor(r.playTime) * REWARD_PER_HOUR,
          roomName: r.roomName,
          note: r.note || undefined,
        }));
        setPromoRecords(formattedRecords);
      } catch (err) {
        console.error(err);
        toast("データの読み込みに失敗しました", "warning");
      } finally {
        setLoading(false);
      }
    }
    loadData();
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

  if (!promo) {
    return (
      <PageContainer>
        <PageHeader title="エラー" description="プロモーションが見つかりませんでした。" />
        <Link href="/admin/content">
          <Button variant="secondary">一覧に戻る</Button>
        </Link>
      </PageContainer>
    );
  }

  return (
    <PromoReportView
      title={promo.title}
      pointGrantType={promo.pointGrant?.type}
      promoRecords={promoRecords}
      roomNames={rooms.map((room) => room.name)}
      backHref="/admin/content"
    />
  );
}
