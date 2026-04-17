"use client";

import { useState } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { toast } from "@/components/ui/toaster";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Modal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Textarea } from "@/components/ui/input";
import { formatJstDate, getPlayerById } from "@/lib/mock-store/selectors";

export default function ShopPromoApprovalsPage() {
  const { state, setState } = useMockStore();
  if (state.auth.role !== "shop_staff") return null;
  const roomId = state.auth.roomId;
  const staffId = state.auth.staffId;
  const [filter, setFilter] = useState<"pending" | "all">("pending");
  const [rejectTarget, setRejectTarget] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  const myApprovals = state.shopApprovals.filter(
    (sa) => sa.roomId === roomId && (filter === "all" ? true : sa.shopStatus === "pending")
  );

  function approve(id: string) {
    setState((prev) => ({
      ...prev,
      shopApprovals: prev.shopApprovals.map((sa) =>
        sa.id === id
          ? {
              ...sa,
              shopStatus: "approved",
              shopReviewedAt: new Date().toISOString(),
              shopReviewedByStaffId: staffId,
            }
          : sa
      ),
      players: prev.players.map((p) => {
        const app = prev.promoApplications.find((a) => a.id === prev.shopApprovals.find((sa) => sa.id === id)?.promoApplicationId);
        if (!app) return p;
        if (p.id !== app.playerId) return p;
        return p.registrationStage === "tier2_applied" ? { ...p, registrationStage: "tier2_approved" } : p;
      }),
    }));
    toast("承認しました", "success");
  }

  function reject(id: string, r: string) {
    setState((prev) => ({
      ...prev,
      shopApprovals: prev.shopApprovals.map((sa) =>
        sa.id === id
          ? {
              ...sa,
              shopStatus: "rejected",
              shopReviewedAt: new Date().toISOString(),
              shopReviewedByStaffId: staffId,
              rejectReason: r,
            }
          : sa
      ),
    }));
    toast("却下しました", "info");
    setRejectTarget(null);
    setReason("");
  }

  return (
    <PageContainer className="max-w-none px-4 md:px-6">
      <PageHeader
        title="プロモ認証"
        description="管理者承認済のプレイヤーに対し、自店舗での受け入れを承認・却下します"
        actions={
          <div className="flex gap-2">
            <Button variant={filter === "pending" ? "primary" : "secondary"} size="sm" onClick={() => setFilter("pending")}>
              認証待ち
            </Button>
            <Button variant={filter === "all" ? "primary" : "secondary"} size="sm" onClick={() => setFilter("all")}>
              全件
            </Button>
          </div>
        }
      />

      <DataTable>
        <THead>
          <TR>
            <TH>プレイヤー</TH>
            <TH>訪問予定</TH>
            <TH>書類</TH>
            <TH>ステータス</TH>
            <TH className="text-right">操作</TH>
          </TR>
        </THead>
        <TBody>
          {myApprovals.length === 0 && <EmptyRow colSpan={5}>該当するリクエストがありません</EmptyRow>}
          {myApprovals.map((sa) => {
            const app = state.promoApplications.find((a) => a.id === sa.promoApplicationId);
            if (!app) return null;
            const player = getPlayerById(state, app.playerId);
            return (
              <TR key={sa.id}>
                <TD>
                  <div className="font-bold">{player?.screenName}</div>
                  <div className="text-[12px] text-[#8c8989]">{player?.realNameAlpha}</div>
                </TD>
                <TD>{formatJstDate(app.visitStartDate)} 〜 {formatJstDate(app.visitEndDate)}</TD>
                <TD>
                  <div className="flex gap-1">
                    <StatusTag tone="neutral">📷 Passport</StatusTag>
                    <StatusTag tone="neutral">✈️ Flight</StatusTag>
                  </div>
                </TD>
                <TD>
                  {sa.shopStatus === "pending" && <StatusTag tone="warning">認証待ち</StatusTag>}
                  {sa.shopStatus === "approved" && <StatusTag tone="success">承認</StatusTag>}
                  {sa.shopStatus === "rejected" && <StatusTag tone="danger">却下</StatusTag>}
                </TD>
                <TD className="text-right">
                  {sa.shopStatus === "pending" ? (
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="ghost" onClick={() => setRejectTarget(sa.id)}>却下</Button>
                      <Button size="sm" onClick={() => approve(sa.id)}>承認</Button>
                    </div>
                  ) : (
                    <span className="text-[12px] text-[#8c8989]">{sa.rejectReason ?? "-"}</span>
                  )}
                </TD>
              </TR>
            );
          })}
        </TBody>
      </DataTable>

      <Modal
        open={rejectTarget !== null}
        onClose={() => { setRejectTarget(null); setReason(""); }}
        title="認証を却下しますか？"
        footer={
          <>
            <Button variant="ghost" onClick={() => { setRejectTarget(null); setReason(""); }}>キャンセル</Button>
            <Button variant="danger" onClick={() => rejectTarget && reject(rejectTarget, reason)}>却下する</Button>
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
