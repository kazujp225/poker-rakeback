"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { getRooms } from "@/lib/actions/master";
import { getContentItem, getPromoReportData, type ContentItem } from "@/lib/actions/content";
import { previewRemoveSessionFromPromo, removeSessionFromPromo } from "@/lib/actions/sessions";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toaster";
import { PromoReportView, REWARD_PER_HOUR, type ReportRecord } from "@/components/reports/promo-report-view";

export default function AdminPromoReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [promo, setPromo] = useState<ContentItem | null>(null);
  const [rooms, setRoomsList] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [promoRecords, setPromoRecords] = useState<ReportRecord[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<ReportRecord | null>(null);
  const [deletePreview, setDeletePreview] = useState<{ willVoid: boolean; pendingPoints: number; confirmedPoints: number; unlinkedKeptPoints: number; promoTitle: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    async function loadData() {
      try {
        const p = await getContentItem(id);
        setPromo(p);
        const rList = await getRooms();
        setRoomsList(rList);

        const reportData = await getPromoReportData(id);
        const formattedRecords: ReportRecord[] = reportData.records.map((r) => ({
          date: r.date,
          month: r.month,
          name: r.name,
          startTime: r.startTime,
          endTime: r.endTime,
          playTime: r.playTime,
          buyinCount: r.buyinCount,
          reward: p?.pointGrant?.type === "per_buyin" ? r.reward : Math.floor(r.playTime) * REWARD_PER_HOUR,
          roomName: r.roomName,
          rateLabel: r.rateLabel,
          note: r.note || undefined,
          sessionId: r.sessionId,
          tableName: r.tableName,
          seatNo: r.seatNo,
        }));
        setPromoRecords(formattedRecords);
      } catch {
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

  async function openDelete(record: ReportRecord) {
    if (!record.sessionId) return;
    setDeleteTarget(record);
    setDeletePreview(null);
    const preview = await previewRemoveSessionFromPromo({ sessionId: record.sessionId, promotionId: id });
    if (!preview.success) {
      toast(preview.error, "danger");
      setDeleteTarget(null);
      return;
    }
    setDeletePreview(preview.data);
  }

  async function confirmDelete() {
    if (!deleteTarget?.sessionId) return;
    setDeleting(true);
    const result = await removeSessionFromPromo({ sessionId: deleteTarget.sessionId, promotionId: id });
    setDeleting(false);
    if (!result.success) {
      toast(result.error, "danger");
      return;
    }
    setPromoRecords((rows) => rows.filter((row) => row.sessionId !== deleteTarget.sessionId || !result.data.voided && row !== deleteTarget));
    setDeleteTarget(null);
    toast(result.data.voided ? "この特典が最後だったため、稼働全体を取り消しました" : "この特典の行を削除しました", "success");
  }

  return (
    <>
    <PromoReportView
      title={promo.title}
      pointGrantType={promo.pointGrant?.type}
      promoRecords={promoRecords}
      roomNames={rooms.map((room) => room.name)}
      backHref="/admin/content"
      onDeleteRow={(record) => { void openDelete(record); }}
    />
    <Modal
      open={deleteTarget !== null}
      onClose={() => { if (!deleting) setDeleteTarget(null); }}
      title="この特典の行を削除しますか？"
      footer={
        <>
          <Button variant="ghost" disabled={deleting} onClick={() => setDeleteTarget(null)}>キャンセル</Button>
          <Button variant="danger" disabled={deleting || !deletePreview} onClick={() => { void confirmDelete(); }}>
            {deleting ? "削除中..." : "削除する"}
          </Button>
        </>
      }
    >
      <p className="text-[13px] leading-6 text-[color:var(--ink-2)]">
        {deleteTarget?.name} の {deleteTarget?.date} {deleteTarget?.startTime}–{deleteTarget?.endTime} を「{promo.title}」から外します。他の特典の行は残ります。
      </p>
      {deletePreview?.willVoid && (
        <p className="mt-3 text-[13px] font-bold text-[color:var(--tone-danger-ink)]">この行が最後の特典です。稼働全体を取り消し、紐づくポイントも戻します。</p>
      )}
      <p className="mt-3 text-[13px]">
        戻す確定ポイント: {(deletePreview?.confirmedPoints ?? 0).toLocaleString()} pt
        <br />
        却下する保留ポイント: {(deletePreview?.pendingPoints ?? 0).toLocaleString()} pt
      </p>
      {!deletePreview?.willVoid && (deletePreview?.unlinkedKeptPoints ?? 0) > 0 && (
        <p className="mt-2 text-[12px] text-[color:var(--ink-3)]">特典が分からない付与 {(deletePreview?.unlinkedKeptPoints ?? 0).toLocaleString()} pt は、この行だけでは戻しません。</p>
      )}
    </Modal>
    </>
  );
}
