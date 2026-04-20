"use client";

import { useState } from "react";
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
  getRoomById,
} from "@/lib/mock-store/selectors";
import type { PointLedgerEntry } from "@/lib/mock-store/types";

type FilterKey = "pending" | "applied" | "rejected" | "all";

export default function AdminPointApprovalsPage() {
  const { state, setState } = useMockStore();
  if (state.auth.role !== "admin") return null;
  const adminId = state.auth.adminId;

  const [filter, setFilter] = useState<FilterKey>("pending");
  const [rejectTarget, setRejectTarget] = useState<PointLedgerEntry | null>(null);
  const [reason, setReason] = useState("");

  const entries = state.ledger
    .filter((e) => {
      if (e.entryType !== "grant" && e.entryType !== "grant_bonus") return false;
      if (filter === "all") return true;
      return e.status === filter;
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

  function approve(entry: PointLedgerEntry) {
    const now = new Date().toISOString();
    // balanceAfter は setState updater の prev から算出（連続承認時のレース防止）
    setState((prev) => {
      const latestApplied = prev.ledger
        .filter((e) => e.playerId === entry.playerId && e.status === "applied")
        .reduce<PointLedgerEntry | undefined>(
          (acc, e) => (!acc || e.createdAt > acc.createdAt ? e : acc),
          undefined
        );
      const currentBalance = latestApplied?.balanceAfter ?? 0;
      const nextBalance = currentBalance + entry.pointsDelta;
      return {
        ...prev,
        ledger: prev.ledger.map((e) =>
          e.id === entry.id
            ? {
                ...e,
                status: "applied",
                balanceAfter: nextBalance,
                approvedByActorType: "admin",
                approvedByActorId: adminId,
                approvedAt: now,
                effectiveAt: now,
              }
            : e
        ),
      };
    });
    toast(`+${entry.pointsDelta.toLocaleString()}pt を付与しました`, "success");
  }

  function submitReject() {
    if (!rejectTarget) return;
    const now = new Date().toISOString();
    const id = rejectTarget.id;
    const note = reason;
    setState((prev) => ({
      ...prev,
      ledger: prev.ledger.map((e) =>
        e.id === id
          ? {
              ...e,
              status: "rejected",
              approvedByActorType: "admin",
              approvedByActorId: adminId,
              approvedAt: now,
              note: note || e.note,
            }
          : e
      ),
    }));
    toast("付与を却下しました", "info");
    setRejectTarget(null);
    setReason("");
  }

  return (
    <PageContainer>
      <PageHeader
        title="ポイント付与承認"
        description="全店舗横断でpending状態のポイント付与を承認します"
        actions={
          <div className="flex gap-2">
            {(["pending", "applied", "rejected", "all"] as FilterKey[]).map((k) => (
              <Button
                key={k}
                size="sm"
                variant={filter === k ? "primary" : "secondary"}
                onClick={() => setFilter(k)}
              >
                {k === "pending" && "承認待ち"}
                {k === "applied" && "確定"}
                {k === "rejected" && "却下"}
                {k === "all" && "全件"}
              </Button>
            ))}
          </div>
        }
      />

      <DataTable>
        <THead>
          <TR>
            <TH>日時</TH>
            <TH>プレイヤー</TH>
            <TH>店舗</TH>
            <TH>種別</TH>
            <TH className="text-right">付与pt</TH>
            <TH>ステータス</TH>
            <TH className="text-right">操作</TH>
          </TR>
        </THead>
        <TBody>
          {entries.length === 0 && <EmptyRow colSpan={7}>該当する付与がありません</EmptyRow>}
          {entries.map((e) => {
            const player = getPlayerById(state, e.playerId);
            const session = state.sessions.find((s) => s.id === e.relatedSessionId);
            const room = getRoomById(state, session?.roomId);
            return (
              <TR key={e.id}>
                <TD className="text-[12px]">{formatJst(e.createdAt)}</TD>
                <TD className="font-bold text-[#323232]">
                  {player?.screenName ?? "-"}
                </TD>
                <TD>{room?.name ?? "-"}</TD>
                <TD>
                  {e.entryType === "grant" && "稼働付与"}
                  {e.entryType === "grant_bonus" && "達成ボーナス"}
                </TD>
                <TD className="text-right tabular-nums font-bold text-[#00772f]">
                  +{e.pointsDelta.toLocaleString()}
                </TD>
                <TD>
                  {e.status === "pending" && <StatusTag tone="warning">承認待ち</StatusTag>}
                  {e.status === "applied" && <StatusTag tone="success">確定</StatusTag>}
                  {e.status === "rejected" && <StatusTag tone="danger">却下</StatusTag>}
                  {e.status === "approved" && <StatusTag tone="info">承認済</StatusTag>}
                </TD>
                <TD className="text-right">
                  {e.status === "pending" ? (
                    <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setRejectTarget(e)}
                      >
                        却下
                      </Button>
                      <Button size="sm" onClick={() => approve(e)}>
                        承認
                      </Button>
                    </div>
                  ) : (
                    <span className="text-[12px] text-[#8c8989]">
                      {e.note ?? "-"}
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
        title="付与を却下しますか？"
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
