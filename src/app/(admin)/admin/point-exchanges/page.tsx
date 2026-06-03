"use client";

import { useEffect, useState } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatJst } from "@/lib/mock-store/selectors";
import {
  getAdminExchangeRequests,
  approveExchangeRequest,
  rejectExchangeRequest,
} from "@/lib/actions/exchange";

type FilterKey = "requested" | "approved" | "rejected" | "all";

export default function AdminPointExchangesPage() {
  const { state } = useMockStore();
  if (state.auth.role !== "admin") return null;

  const [filter, setFilter] = useState<FilterKey>("requested");
  const [rejectTarget, setRejectTarget] = useState<any | null>(null);
  const [reason, setReason] = useState("");
  const [requests, setRequests] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const data = await getAdminExchangeRequests(filter);
      setRequests(data);
    } catch (e) {
      toast("データの取得に失敗しました", "danger");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [filter]);

  async function handleApprove(reqId: string) {
    setIsProcessing(true);
    try {
      const res = await approveExchangeRequest(reqId);
      if (!res.success) {
        toast(res.error || "承認に失敗しました", "danger");
        return;
      }
      toast("交換リクエストを承認しました", "success");
      await fetchData();
    } catch (e) {
      toast("通信エラーが発生しました", "danger");
    } finally {
      setIsProcessing(false);
    }
  }

  async function submitReject() {
    if (!rejectTarget) return;
    setIsProcessing(true);
    try {
      const res = await rejectExchangeRequest(rejectTarget.id, reason);
      if (!res.success) {
        toast(res.error || "却下に失敗しました", "danger");
        return;
      }
      toast("交換リクエストを却下しました（残高に戻しました）", "info");
      setRejectTarget(null);
      setReason("");
      await fetchData();
    } catch (e) {
      toast("通信エラーが発生しました", "danger");
    } finally {
      setIsProcessing(false);
    }
  }

  return (
    <PageContainer>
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
                  disabled={isLoading || isProcessing}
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
          {isLoading ? (
            <EmptyRow colSpan={6}>読み込み中...</EmptyRow>
          ) : requests.length === 0 ? (
            <EmptyRow colSpan={6}>該当リクエストがありません</EmptyRow>
          ) : (
            requests.map((req) => {
              const player = req.player;
              const menu = state.exchangeMenus.find((m) => m.id === req.menuId);
              return (
                <TR key={req.id}>
                  <TD className="text-[12px]">{formatJst(req.requestedAt.toISOString())}</TD>
                  <TD className="font-bold text-[#E5E7EB]">
                    {player?.screenName ?? "-"}
                  </TD>
                  <TD>
                    <div className="font-bold">{menu?.name ?? "-"}</div>
                    <div className="text-[12px] text-[#6B7280]">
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
                          disabled={isProcessing}
                        >
                          却下
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => handleApprove(req.id)}
                          disabled={isProcessing}
                        >
                          承認
                        </Button>
                      </div>
                    ) : (
                      <span className="text-[12px] text-[#6B7280]">
                        {req.note ?? "-"}
                      </span>
                    )}
                  </TD>
                </TR>
              );
            })
          )}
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
              disabled={isProcessing}
            >
              キャンセル
            </Button>
            <Button variant="danger" onClick={submitReject} disabled={isProcessing}>
              却下する
            </Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel>理由（任意）</FieldLabel>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} disabled={isProcessing} />
        </FormRow>
      </Modal>
    </PageContainer>
  );
}
