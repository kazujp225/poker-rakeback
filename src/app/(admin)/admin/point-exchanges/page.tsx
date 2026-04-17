"use client";

import { useState } from "react";
import { nanoid } from "nanoid";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import {
  formatJst,
  getPlayerById,
  getPlayerBalance,
} from "@/lib/mock-store/selectors";
import type {
  PointExchangeRequest,
  PointLedgerEntry,
} from "@/lib/mock-store/types";

type FilterKey = "requested" | "approved" | "rejected" | "all";

export default function AdminPointExchangesPage() {
  const { state, setState } = useMockStore();
  if (state.auth.role !== "admin") return null;
  const adminId = state.auth.adminId;

  const [filter, setFilter] = useState<FilterKey>("requested");
  const [rejectTarget, setRejectTarget] = useState<PointExchangeRequest | null>(
    null
  );
  const [reason, setReason] = useState("");

  const requests = state.exchangeRequests
    .filter((r) => (filter === "all" ? true : r.status === filter))
    .sort((a, b) => (a.requestedAt < b.requestedAt ? 1 : -1));

  function approve(req: PointExchangeRequest) {
    const now = new Date().toISOString();
    const playerBalance = getPlayerBalance(state, req.playerId);
    const nextBalance = playerBalance - req.pointsUsed;
    const ledgerEntry: PointLedgerEntry = {
      id: `le-${nanoid(8)}`,
      playerId: req.playerId,
      entryType: "exchange_reserve",
      pointsDelta: -req.pointsUsed,
      balanceAfter: nextBalance,
      relatedExchangeId: req.id,
      status: "applied",
      approvedByActorType: "admin",
      approvedByActorId: adminId,
      approvedAt: now,
      effectiveAt: now,
      createdAt: now,
    };
    setState((prev) => ({
      ...prev,
      exchangeRequests: prev.exchangeRequests.map((r) =>
        r.id === req.id
          ? {
              ...r,
              status: "approved",
              processedAt: now,
              processedByAdminId: adminId,
            }
          : r
      ),
      ledger: [...prev.ledger, ledgerEntry],
    }));
    toast("交換リクエストを承認しました", "success");
  }

  function submitReject() {
    if (!rejectTarget) return;
    const now = new Date().toISOString();
    const id = rejectTarget.id;
    const note = reason;
    setState((prev) => ({
      ...prev,
      exchangeRequests: prev.exchangeRequests.map((r) =>
        r.id === id
          ? {
              ...r,
              status: "rejected",
              processedAt: now,
              processedByAdminId: adminId,
              note: note || r.note,
            }
          : r
      ),
    }));
    toast("交換リクエストを却下しました", "info");
    setRejectTarget(null);
    setReason("");
  }

  return (
    <PageContainer className="max-w-none px-4 md:px-6">
      <PageHeader
        title="ポイント交換承認"
        description="プレイヤーからの交換リクエストを承認・却下します"
        actions={
          <div className="flex gap-2">
            {(["requested", "approved", "rejected", "all"] as FilterKey[]).map(
              (k) => (
                <Button
                  key={k}
                  size="sm"
                  variant={filter === k ? "primary" : "secondary"}
                  onClick={() => setFilter(k)}
                >
                  {k === "requested" && "申請中"}
                  {k === "approved" && "承認済"}
                  {k === "rejected" && "却下"}
                  {k === "all" && "全件"}
                </Button>
              )
            )}
          </div>
        }
      />

      <DataTable>
        <THead>
          <TR>
            <TH>申請日時</TH>
            <TH>プレイヤー</TH>
            <TH>メニュー</TH>
            <TH className="text-right">消費pt</TH>
            <TH>ステータス</TH>
            <TH className="text-right">操作</TH>
          </TR>
        </THead>
        <TBody>
          {requests.length === 0 && <EmptyRow colSpan={6}>該当リクエストがありません</EmptyRow>}
          {requests.map((req) => {
            const player = getPlayerById(state, req.playerId);
            const menu = state.exchangeMenus.find((m) => m.id === req.menuId);
            return (
              <TR key={req.id}>
                <TD className="text-[12px]">{formatJst(req.requestedAt)}</TD>
                <TD className="font-bold text-[#323232]">
                  {player?.screenName ?? "-"}
                </TD>
                <TD>
                  <div className="font-bold">{menu?.name ?? "-"}</div>
                  <div className="text-[12px] text-[#8c8989]">
                    {menu?.category ?? ""}
                  </div>
                </TD>
                <TD className="text-right tabular-nums font-bold text-[#a51826]">
                  -{req.pointsUsed.toLocaleString()}
                </TD>
                <TD>
                  {req.status === "requested" && (
                    <StatusTag tone="warning">申請中</StatusTag>
                  )}
                  {req.status === "approved" && (
                    <StatusTag tone="success">承認済</StatusTag>
                  )}
                  {req.status === "rejected" && (
                    <StatusTag tone="danger">却下</StatusTag>
                  )}
                  {req.status === "completed" && (
                    <StatusTag tone="info">完了</StatusTag>
                  )}
                  {req.status === "cancelled" && (
                    <StatusTag tone="neutral">取消</StatusTag>
                  )}
                </TD>
                <TD className="text-right">
                  {req.status === "requested" ? (
                    <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setRejectTarget(req)}
                      >
                        却下
                      </Button>
                      <Button size="sm" onClick={() => approve(req)}>
                        承認
                      </Button>
                    </div>
                  ) : (
                    <span className="text-[12px] text-[#8c8989]">
                      {req.note ?? "-"}
                    </span>
                  )}
                </TD>
              </TR>
            );
          })}
        </TBody>
      </DataTable>

      <Modal
        open={rejectTarget !== null}
        onClose={() => {
          setRejectTarget(null);
          setReason("");
        }}
        title="交換リクエストを却下しますか？"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setRejectTarget(null);
                setReason("");
              }}
            >
              キャンセル
            </Button>
            <Button variant="danger" onClick={submitReject}>
              却下する
            </Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel>理由（任意）</FieldLabel>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} />
        </FormRow>
      </Modal>
    </PageContainer>
  );
}
