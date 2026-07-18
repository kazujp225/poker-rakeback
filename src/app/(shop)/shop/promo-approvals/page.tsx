"use client";

import { useCallback, useEffect, useState } from "react";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatJst, formatJstDate } from "@/lib/mock-store/selectors";

type FilterKey = "pending" | "approved" | "rejected" | "all";

type ApprovalRow = {
  id: string;
  promotionTitle: string;
  playerName: string;
  playerRealName: string;
  visitStartDate: string;
  visitEndDate: string;
  shopStatus: "pending" | "approved" | "rejected";
  rejectReason?: string;
  createdAt: string;
};

export default function ShopPromoApprovalsPage() {
  const [filter, setFilter] = useState<FilterKey>("pending");
  const [rejectTarget, setRejectTarget] = useState<ApprovalRow | null>(null);
  const [reason, setReason] = useState("");
  const [rows, setRows] = useState<ApprovalRow[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(() => {
    fetch("/api/promo/shop-list")
      .then((res) => res.json())
      .then((data) => {
        if (data?.records) {
          setRows(data.records.map((r: Record<string, unknown>) => {
            const app = r.application as Record<string, unknown>;
            const player = app?.player as { screenName: string; realNameAlpha: string } | undefined;
            return {
              id: r.id,
              promotionTitle: (app?.promotionTitle as string) ?? "従来のプロモ申込",
              playerName: player?.screenName ?? "-",
              playerRealName: player?.realNameAlpha ?? "-",
              visitStartDate: (app?.visitStartDate as string) ?? "-",
              visitEndDate: (app?.visitEndDate as string) ?? "-",
              shopStatus: r.shopStatus as ApprovalRow["shopStatus"],
              rejectReason: r.rejectReason as string | undefined,
              createdAt: r.createdAt as string,
            };
          }));
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const filtered = rows.filter((r) => filter === "all" ? true : r.shopStatus === filter);

  async function approve(row: ApprovalRow) {
    const res = await fetch("/api/promo/shop-approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ approvalId: row.id }),
    });
    const data = await res.json();
    if (!res.ok || data.error) { toast(data.error ?? "承認に失敗", "danger"); return; }
    toast("承認しました", "success");
    fetchData();
  }

  async function submitReject() {
    if (!rejectTarget) return;
    const res = await fetch("/api/promo/shop-reject", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ approvalId: rejectTarget.id, reason: reason || undefined }),
    });
    const data = await res.json();
    if (!res.ok || data.error) { toast(data.error ?? "却下に失敗", "danger"); return; }
    toast("却下しました", "info");
    setRejectTarget(null);
    setReason("");
    fetchData();
  }

  return (
    <PageContainer>
      <PageHeader
        title="プロモ認証"
        description="管理者承認済のプレイヤーに対し、自店舗での受け入れを承認・却下します"
        actions={
          <div className="flex gap-2">
            {(["pending", "approved", "rejected", "all"] as FilterKey[]).map((k) => (
              <Button key={k} size="sm" variant={filter === k ? "primary" : "secondary"} onClick={() => setFilter(k)}>
                {k === "pending" && "認証待ち"}
                {k === "approved" && "承認済"}
                {k === "rejected" && "却下"}
                {k === "all" && "全件"}
              </Button>
            ))}
          </div>
        }
      />

      {loading ? (
        <p className="text-[13px] text-[#6B7280] py-8 text-center">読み込み中...</p>
      ) : (
        <DataTable paginated stickyActions>
          <THead>
            <TR>
              <TH>プレイヤー</TH>
              <TH>プロモーション</TH>
              <TH>訪問予定</TH>
              <TH>ステータス</TH>
              <TH>受信日時</TH>
              <TH className="text-right">操作</TH>
            </TR>
          </THead>
          <TBody>
            {filtered.length === 0 && <EmptyRow colSpan={6}>該当する認証依頼がありません</EmptyRow>}
            {filtered.map((row) => (
              <TR key={row.id}>
                <TD>
                  <div className="font-bold text-[#E5E7EB]">{row.playerName}</div>
                  <div className="text-[12px] text-[#6B7280]">{row.playerRealName}</div>
                </TD>
                <TD className="max-w-[220px] text-[12px] font-bold">{row.promotionTitle}</TD>
                <TD className="text-[12px]">{formatJstDate(row.visitStartDate)} 〜 {formatJstDate(row.visitEndDate)}</TD>
                <TD>
                  {row.shopStatus === "pending" && <StatusTag tone="warning">認証待ち</StatusTag>}
                  {row.shopStatus === "approved" && <StatusTag tone="success">承認済</StatusTag>}
                  {row.shopStatus === "rejected" && <StatusTag tone="danger">却下</StatusTag>}
                </TD>
                <TD className="text-[12px]">{formatJst(row.createdAt)}</TD>
                <TD className="text-right">
                  {row.shopStatus === "pending" ? (
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="ghost" onClick={() => setRejectTarget(row)}>却下</Button>
                      <Button size="sm" onClick={() => approve(row)}>承認</Button>
                    </div>
                  ) : (
                    <span className="text-[12px] text-[#6B7280]">{row.rejectReason ?? "-"}</span>
                  )}
                </TD>
              </TR>
            ))}
          </TBody>
        </DataTable>
      )}

      <Modal
        open={rejectTarget !== null}
        onClose={() => { setRejectTarget(null); setReason(""); }}
        title="認証を却下しますか？"
        footer={
          <>
            <Button variant="ghost" onClick={() => { setRejectTarget(null); setReason(""); }}>キャンセル</Button>
            <Button variant="danger" onClick={submitReject}>却下する</Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel>理由（任意）</FieldLabel>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="例: 満席予約のため" />
        </FormRow>
      </Modal>
    </PageContainer>
  );
}
