"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ConfirmModal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toaster";
import { cn } from "@/lib/cn";
import { formatJst } from "@/lib/time/format";
import { MAX_BULK_APPROVAL } from "@/lib/points/approval-limits";
import {
  getPendingPoints,
  getApprovedPointHistory,
  approvePoints,
  rejectPoints,
} from "@/lib/actions/points";
import { getShopPointApprovalsData } from "@/lib/actions/shop-point-approvals";

type PendingEntry = Awaited<ReturnType<typeof getPendingPoints>>[number];
type HistoryEntry = Awaited<ReturnType<typeof getApprovedPointHistory>>[number];

const entryTypeLabel: Record<string, string> = {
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

export default function ShopPointApprovalsPage() {
  const { state } = useMockStore();
  const auth = state.auth;
  const isShopStaff = auth.role === "shop_staff";
  const roomId = isShopStaff ? auth.roomId : "";
  const [activeTab, setActiveTab] = useState<"pending" | "history">("pending");
  const [pendingEntries, setPendingEntries] = useState<PendingEntry[]>([]);
  const [historyEntries, setHistoryEntries] = useState<HistoryEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkAction, setBulkAction] = useState<null | "approve" | "reject">(null);

  const loadAllData = useCallback(async () => {
    setIsLoading(true);
    try {
      const { pending, history } = await getShopPointApprovalsData(roomId);
      setPendingEntries(pending);
      setHistoryEntries(history);
    } catch (error) {
      toast("申請情報の取得に失敗しました", "danger");
    } finally {
      setIsLoading(false);
    }
  }, [roomId]);

  useEffect(() => {
    if (!isShopStaff || !roomId) return;
    loadAllData();
  }, [isShopStaff, loadAllData, roomId]);

  const sortedEntries = useMemo(() => {
    return [...pendingEntries].sort((a, b) => (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()));
  }, [pendingEntries]);

  const allSelected = sortedEntries.length > 0 && sortedEntries.every((e) => selectedIds.has(e.id));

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
      // サーバ側の一括承認上限に合わせてクリップする。
      setSelectedIds(new Set(sortedEntries.map((e) => e.id).slice(0, MAX_BULK_APPROVAL)));
    }
  }

  async function runApprove(ids: Set<string>) {
    if (ids.size === 0) return;
    setIsProcessing(true);
    try {
      const res = await approvePoints(Array.from(ids));
      if (res.success && res.data.approvedCount > 0) {
        toast(`${res.data.approvedCount}件を承認しました`, "success");
        // 処理した分だけ選択解除する。個別行の操作が、既に選んでいた他の一括選択を巻き添えで消さないように。
        setSelectedIds((prev) => {
          const next = new Set(prev);
          for (const id of ids) next.delete(id);
          return next;
        });
        setBulkAction(null);
        await loadAllData();
      } else if (res.success) {
        toast("すでに処理済みです", "danger");
      } else {
        toast(res.error || "承認に失敗しました", "danger");
      }
    } catch (e) {
      toast("通信エラーが発生しました", "danger");
    } finally {
      setIsProcessing(false);
    }
  }

  async function runReject(ids: Set<string>) {
    if (ids.size === 0) return;
    setIsProcessing(true);
    try {
      const res = await rejectPoints(Array.from(ids));
      if (res.success && res.data.rejectedCount > 0) {
        toast(`${res.data.rejectedCount}件を却下しました`, "info");
        // 処理した分だけ選択解除する。個別行の操作が、既に選んでいた他の一括選択を巻き添えで消さないように。
        setSelectedIds((prev) => {
          const next = new Set(prev);
          for (const id of ids) next.delete(id);
          return next;
        });
        setBulkAction(null);
        await loadAllData();
      } else if (res.success) {
        toast("すでに処理済みです", "danger");
      } else {
        toast(res.error || "却下に失敗しました", "danger");
      }
    } catch (e) {
      toast("通信エラーが発生しました", "danger");
    } finally {
      setIsProcessing(false);
    }
  }

  if (!isShopStaff) return null;

  return (
    <PageContainer>
      <PageHeader
        title="ポイント承認"
        description="自店舗セッションに紐づくポイント付与の確認・承認・過去履歴の参照を行います"
        actions={
          activeTab === "pending" ? (
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="ghost"
                className="min-h-11"
                disabled={selectedIds.size === 0 || isLoading || isProcessing}
                onClick={() => setBulkAction("reject")}
              >
                {`選択を却下（${selectedIds.size}）`}
              </Button>
              <Button
                size="sm"
                className="min-h-11"
                disabled={selectedIds.size === 0 || isLoading || isProcessing}
                onClick={() => setBulkAction("approve")}
              >
                {`選択を承認（${selectedIds.size}）`}
              </Button>
            </div>
          ) : undefined
        }
      />

      <div className="mb-4 flex gap-2 overflow-x-auto border-b border-[color:var(--line)] pb-2">
        <button
          onClick={() => setActiveTab("pending")}
          className={cn(
            "shrink-0 px-4 py-2 font-bold text-[14px] border-b-2 transition-colors",
            activeTab === "pending"
              ? "border-[#3B72E8] text-[color:var(--info-ink)]"
              : "border-transparent text-[color:var(--ink-4)] hover:text-[color:var(--ink-1)]"
          )}
        >
          {`承認待ち（${pendingEntries.length}件）`}
        </button>
        <button
          onClick={() => setActiveTab("history")}
          className={cn(
            "px-4 py-2 font-bold text-[14px] border-b-2 transition-colors",
            activeTab === "history"
              ? "border-[#3B72E8] text-[color:var(--info-ink)]"
              : "border-transparent text-[color:var(--ink-4)] hover:text-[color:var(--ink-1)]"
          )}
        >
          {`過去の履歴（${historyEntries.length}件）`}
        </button>
      </div>

      {isLoading ? (
        <Card className="border-[color:var(--line)] bg-[color:var(--surface-1)] !p-8 text-center">
          <p className="text-[14px] text-[color:var(--ink-3)]">読み込み中...</p>
        </Card>
      ) : activeTab === "pending" ? (
        sortedEntries.length === 0 ? (
          <Card className="border-[color:var(--line)] bg-[color:var(--surface-1)] !p-8 text-center">
            <p className="text-[14px] text-[color:var(--ink-3)]">保留中のポイント付与はありません。</p>
          </Card>
        ) : (
          <DataTable paginated stickyActions>
            <THead>
              <TR>
                <TH className="w-14">
                  {/* 素の checkbox は 13×13px でタッチでは押しづらいので、高さ44pxの当たり判定で包む。 */}
                  <label className="-mx-3 -my-1 flex min-h-11 min-w-11 cursor-pointer items-center justify-center">
                    <input
                      type="checkbox"
                      className="h-5 w-5 rounded-[3px] accent-[color:var(--accent)]"
                      // WebKit の既定枠線はコントラスト1.5程度で未チェック状態が見えないため、
                      // box-shadow で 3:1 以上の輪郭を足す（focus の outline は潰さない）。
                      style={{ boxShadow: "0 0 0 1px var(--ink-3)" }}
                      checked={allSelected}
                      onChange={toggleAll}
                      aria-label="全選択"
                      disabled={isProcessing}
                    />
                  </label>
                </TH>
                <TH>プレイヤー</TH>
                <TH>種別</TH>
                <TH className="text-right">ポイント</TH>
                <TH>関連セッション</TH>
                <TH>発生</TH>
                {/* 既定の status 12% / action 14% では英語ラベルが折り返すため、この表だけ広げる。 */}
                <TH style={{ width: "15%" }}>ステータス</TH>
                <TH className="text-right" style={{ width: "18%" }}>操作</TH>
              </TR>
            </THead>
            <TBody>
              {sortedEntries.map((e) => {
                const player = e.player;
                return (
                  <TR key={e.id}>
                    <TD>
                      <label className="-mx-3 -my-1 flex min-h-11 min-w-11 cursor-pointer items-center justify-center">
                        <input
                          type="checkbox"
                          className="h-5 w-5 rounded-[3px] accent-[color:var(--accent)]"
                          // WebKit の既定枠線はコントラスト1.5程度で未チェック状態が見えないため、
                          // box-shadow で 3:1 以上の輪郭を足す（focus の outline は潰さない）。
                          style={{ boxShadow: "0 0 0 1px var(--ink-3)" }}
                          checked={selectedIds.has(e.id)}
                          onChange={() => toggleOne(e.id)}
                          aria-label={`${e.id} を選択`}
                          disabled={isProcessing}
                        />
                      </label>
                    </TD>
                    <TD>
                      <div className="font-bold">{player?.screenName ?? "-"}</div>
                      <div className="text-[11px] text-[color:var(--ink-4)]">{player?.realNameAlpha ?? ""}</div>
                    </TD>
                    <TD>{entryTypeLabel[e.entryType] ?? e.entryType}</TD>
                    <TD className="text-right tabular-nums font-bold text-[color:var(--info-ink)]">
                      +{e.pointsDelta.toLocaleString()}
                    </TD>
                    <TD className="text-[12px] text-[color:var(--ink-4)]">{e.relatedSessionId ?? "-"}</TD>
                    <TD>{formatJst(new Date(e.createdAt).toISOString())}</TD>
                    <TD>
                      {/* w-max: 折り返し時にバッジの背景だけがセル幅いっぱいに伸びるのを防ぐ */}
                      <StatusTag tone="warning" className="w-max">承認待ち</StatusTag>
                    </TD>
                    <TD className="text-right">
                      {/* inline-flex: action 列の .flex { flex-wrap: wrap } を避け、2ボタンを1行に保つ */}
                      <div className="inline-flex justify-end gap-2">
                        <Button size="sm" variant="ghost" onClick={() => runReject(new Set([e.id]))} disabled={isProcessing}>
                          却下
                        </Button>
                        <Button size="sm" onClick={() => runApprove(new Set([e.id]))} disabled={isProcessing}>
                          承認
                        </Button>
                      </div>
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </DataTable>
        )
      ) : historyEntries.length === 0 ? (
        <Card className="border-[color:var(--line)] bg-[color:var(--surface-1)] !p-8 text-center">
          <p className="text-[14px] text-[color:var(--ink-3)]">過去のポイント付与・承認履歴はありません。</p>
        </Card>
      ) : (
        <DataTable paginated stickyActions>
          <THead>
            <TR>
              <TH>プレイヤー</TH>
              <TH>種別</TH>
              <TH className="text-right">ポイント</TH>
              <TH>備考 / 理由</TH>
              <TH>日時</TH>
              <TH>ステータス</TH>
            </TR>
          </THead>
          <TBody>
            {historyEntries.map((e) => {
              const player = e.player;
              return (
                <TR key={e.id}>
                  <TD>
                    <div className="font-bold">{player?.screenName ?? "-"}</div>
                    <div className="text-[11px] text-[color:var(--ink-4)]">{player?.realNameAlpha ?? ""}</div>
                  </TD>
                  <TD>{entryTypeLabel[e.entryType] ?? e.entryType}</TD>
                  <TD className="text-right tabular-nums font-bold text-[color:var(--info-ink)]">
                    +{e.pointsDelta.toLocaleString()} pt
                  </TD>
                  <TD className="text-[12px] text-[color:var(--ink-3)]">{e.note ?? "-"}</TD>
                  <TD className="text-[12px] tabular-nums">{formatJst(new Date(e.createdAt).toISOString())}</TD>
                  <TD>
                    {e.status === "applied" ? (
                      <StatusTag tone="success">反映・承認済み</StatusTag>
                    ) : (
                      <StatusTag tone="neutral">却下済み</StatusTag>
                    )}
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
