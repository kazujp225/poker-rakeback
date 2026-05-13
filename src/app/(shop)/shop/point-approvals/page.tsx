"use client";

import { useMemo, useState } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ConfirmModal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toaster";
import {
  formatJst,
  getPlayerBalance,
  getPlayerById,
} from "@/lib/mock-store/selectors";
import type { LedgerEntryType, MockState } from "@/lib/mock-store/types";

const entryTypeLabel: Record<LedgerEntryType, string> = {
  grant: "付与",
  grant_bonus: "達成ボーナス",
  expire: "失効",
  exchange_reserve: "交換予約",
  exchange_confirm: "交換確定",
  exchange_cancel: "交換キャンセル",
  adjust: "調整",
  point2_preload: "P2事前配布",
  point2_activate: "P2有効化",
};

// 承認対象エントリID配列に対して ledger を更新する純粋関数
function approveEntries(
  prev: MockState,
  targetIds: Set<string>,
  staffId: string
): MockState {
  // プレイヤーごとに既存の最新balance を起点に積み上げる
  const playerLatest: Record<string, number> = {};
  for (const p of prev.players) {
    playerLatest[p.id] = getPlayerBalance(prev, p.id);
  }

  // 対象エントリを createdAt 昇順で処理
  const targetSorted = prev.ledger
    .filter((e) => targetIds.has(e.id))
    .slice()
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));

  const idToUpdate: Record<string, { balanceAfter: number }> = {};
  for (const e of targetSorted) {
    const next = (playerLatest[e.playerId] ?? 0) + e.pointsDelta;
    playerLatest[e.playerId] = next;
    idToUpdate[e.id] = { balanceAfter: next };
  }

  const now = new Date().toISOString();
  return {
    ...prev,
    ledger: prev.ledger.map((e) => {
      if (!targetIds.has(e.id)) return e;
      const upd = idToUpdate[e.id];
      return {
        ...e,
        status: "applied",
        balanceAfter: upd?.balanceAfter ?? e.balanceAfter,
        approvedByActorType: "shop_staff",
        approvedByActorId: staffId,
        approvedAt: now,
        effectiveAt: e.effectiveAt || now,
      };
    }),
  };
}

function rejectEntries(prev: MockState, targetIds: Set<string>, staffId: string): MockState {
  const now = new Date().toISOString();
  return {
    ...prev,
    ledger: prev.ledger.map((e) =>
      targetIds.has(e.id)
        ? {
            ...e,
            status: "rejected",
            approvedByActorType: "shop_staff",
            approvedByActorId: staffId,
            approvedAt: now,
          }
        : e
    ),
  };
}

export default function ShopPointApprovalsPage() {
  const { state, setState } = useMockStore();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkAction, setBulkAction] = useState<null | "approve" | "reject">(null);

  if (state.auth.role !== "shop_staff") return null;
  const roomId = state.auth.roomId;
  const staffId = state.auth.staffId;

  // 自店舗のセッションに紐づく pending の grant / grant_bonus
  const pendingEntries = useMemo(() => {
    const sessionIdsInRoom = new Set(
      state.sessions.filter((s) => s.roomId === roomId).map((s) => s.id)
    );
    return state.ledger
      .filter(
        (e) =>
          e.status === "pending" &&
          (e.entryType === "grant" || e.entryType === "grant_bonus") &&
          e.relatedSessionId !== undefined &&
          sessionIdsInRoom.has(e.relatedSessionId)
      )
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  }, [state, roomId]);

  const allSelected = pendingEntries.length > 0 && pendingEntries.every((e) => selectedIds.has(e.id));

  function toggleOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(pendingEntries.map((e) => e.id)));
    }
  }

  function runApprove(ids: Set<string>) {
    if (ids.size === 0) return;
    setState((prev) => approveEntries(prev, ids, staffId));
    toast(`${ids.size}件を承認しました`, "success");
    setSelectedIds(new Set());
    setBulkAction(null);
  }

  function runReject(ids: Set<string>) {
    if (ids.size === 0) return;
    setState((prev) => rejectEntries(prev, ids, staffId));
    toast(`${ids.size}件を却下しました`, "info");
    setSelectedIds(new Set());
    setBulkAction(null);
  }

  return (
    <PageContainer>
      <PageHeader
        title="ポイント承認"
        description="自店舗セッションに紐づく保留中のポイント付与を確認・承認します"
        actions={
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="ghost"
              disabled={selectedIds.size === 0}
              onClick={() => setBulkAction("reject")}
            >
              選択を却下（{selectedIds.size}）
            </Button>
            <Button
              size="sm"
              disabled={selectedIds.size === 0}
              onClick={() => setBulkAction("approve")}
            >
              選択を承認（{selectedIds.size}）
            </Button>
          </div>
        }
      />

      {pendingEntries.length === 0 ? (
        <Card>
          <p className="text-[14px] text-[#6B7280]">保留中のポイント付与はありません。</p>
        </Card>
      ) : (
        <DataTable>
          <THead>
            <TR>
              <TH className="w-10">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleAll}
                  aria-label="全選択"
                />
              </TH>
              <TH>プレイヤー</TH>
              <TH>種別</TH>
              <TH className="text-right">ポイント</TH>
              <TH>関連セッション</TH>
              <TH>発生</TH>
              <TH>ステータス</TH>
              <TH className="text-right">操作</TH>
            </TR>
          </THead>
          <TBody>
            {pendingEntries.length === 0 && <EmptyRow colSpan={8}>対象なし</EmptyRow>}
            {pendingEntries.map((e) => {
              const player = getPlayerById(state, e.playerId);
              return (
                <TR key={e.id}>
                  <TD>
                    <input
                      type="checkbox"
                      checked={selectedIds.has(e.id)}
                      onChange={() => toggleOne(e.id)}
                      aria-label={`${e.id} を選択`}
                    />
                  </TD>
                  <TD>
                    <div className="font-bold">{player?.screenName ?? "-"}</div>
                    <div className="text-[11px] text-[#6B7280]">{player?.realNameAlpha ?? ""}</div>
                  </TD>
                  <TD>{entryTypeLabel[e.entryType]}</TD>
                  <TD className="text-right tabular-nums font-bold text-[#93B5FF]">
                    +{e.pointsDelta.toLocaleString()}
                  </TD>
                  <TD className="text-[12px] text-[#6B7280]">{e.relatedSessionId ?? "-"}</TD>
                  <TD>{formatJst(e.createdAt)}</TD>
                  <TD>
                    <StatusTag tone="warning">承認待ち</StatusTag>
                  </TD>
                  <TD className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="ghost" onClick={() => runReject(new Set([e.id]))}>
                        却下
                      </Button>
                      <Button size="sm" onClick={() => runApprove(new Set([e.id]))}>
                        承認
                      </Button>
                    </div>
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </DataTable>
      )}

      <ConfirmModal
        open={bulkAction === "approve"}
        onClose={() => setBulkAction(null)}
        onConfirm={() => runApprove(selectedIds)}
        title={`${selectedIds.size}件を承認しますか？`}
        description="承認するとプレイヤーの残高に即時反映されます。"
        confirmLabel="承認する"
        confirmVariant="primary"
      />
      <ConfirmModal
        open={bulkAction === "reject"}
        onClose={() => setBulkAction(null)}
        onConfirm={() => runReject(selectedIds)}
        title={`${selectedIds.size}件を却下しますか？`}
        description="却下するとポイントは付与されません。"
        confirmLabel="却下する"
        confirmVariant="danger"
      />
    </PageContainer>
  );
}
