"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useSession } from "next-auth/react";
import {
  getAdminPointEntries,
  approvePoints,
  rejectPoints,
  type AdminPointEntry,
} from "@/lib/actions/points";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";

type FilterKey = "pending" | "applied" | "rejected" | "all";

const FILTER_LABELS: Record<FilterKey, string> = {
  pending: "承認待ち",
  applied: "確定",
  rejected: "却下",
  all: "全件",
};

function formatJst(iso: string) {
  if (!iso) return "-";
  const dateObj = new Date(iso);
  if (isNaN(dateObj.getTime())) return "-";
  const jst = new Date(dateObj.getTime() + 9 * 60 * 60 * 1000);
  const yyyy = jst.getUTCFullYear();
  const mm = String(jst.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(jst.getUTCDate()).padStart(2, "0");
  const hh = String(jst.getUTCHours()).padStart(2, "0");
  const min = String(jst.getUTCMinutes()).padStart(2, "0");
  return `${yyyy}/${mm}/${dd} ${hh}:${min}`;
}

function entryTypeLabel(t: string) {
  if (t === "grant") return "稼働付与";
  if (t === "grant_bonus") return "達成ボーナス";
  return t;
}

// ─── ページ ───────────────────────────────────────────────────────────────────

export default function AdminPointApprovalsPage() {
  const { data: sessionData, status } = useSession();
  const [filter, setFilter] = useState<FilterKey>("pending");
  const [entries, setEntries] = useState<AdminPointEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [rejectTarget, setRejectTarget] = useState<AdminPointEntry | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [isPending, startTransition] = useTransition();
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchEntries = useCallback(async () => {
    try {
      const data = await getAdminPointEntries(filter);
      setEntries(data);
    } catch {
      // サイレントフェイル
    } finally {
      setLoading(false);
    }
  }, [filter]);

  // 初回 + フィルタ変更
  useEffect(() => {
    if (status === "loading") return;
    setLoading(true);
    setSelected(new Set());
    fetchEntries();
  }, [status, filter]);

  // 30秒ポーリング
  useEffect(() => {
    pollRef.current = setInterval(fetchEntries, 30000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [fetchEntries]);

  if (status !== "authenticated" || sessionData?.user?.role !== "admin") {
    return (
      <PageContainer>
        <p className="text-[13px] text-[#6B7280] py-8 text-center">管理者としてログインしてください。</p>
      </PageContainer>
    );
  }

  // ─── 一括承認 ──────────────────────────────────────────────────────────────

  function handleBulkApprove() {
    const ids = Array.from(selected);
    if (ids.length === 0) return;
    startTransition(async () => {
      const result = await approvePoints(ids);
      if (result.success) {
        toast(`${result.data.approvedCount}件を承認しました`, "success");
        setSelected(new Set());
        await fetchEntries();
      } else {
        toast(result.error ?? "承認に失敗しました", "danger");
      }
    });
  }

  function handleSingleApprove(entry: AdminPointEntry) {
    startTransition(async () => {
      const result = await approvePoints([entry.id]);
      if (result.success) {
        toast(`+${entry.pointsDelta.toLocaleString()}pt を付与しました`, "success");
        await fetchEntries();
      } else {
        toast(result.error ?? "承認に失敗しました", "danger");
      }
    });
  }

  // ─── 却下 ──────────────────────────────────────────────────────────────────

  async function handleRejectSubmit() {
    if (!rejectTarget) return;
    startTransition(async () => {
      const result = await rejectPoints([rejectTarget.id], rejectReason || undefined);
      if (result.success) {
        toast("付与を却下しました", "info");
        setRejectTarget(null);
        setRejectReason("");
        await fetchEntries();
      } else {
        toast(result.error ?? "却下に失敗しました", "danger");
      }
    });
  }

  // ─── チェックボックス ──────────────────────────────────────────────────────

  const pendingEntries = entries.filter((e) => e.status === "pending");
  const allChecked = pendingEntries.length > 0 && pendingEntries.every((e) => selected.has(e.id));

  function toggleAll() {
    if (allChecked) {
      setSelected(new Set());
    } else {
      setSelected(new Set(pendingEntries.map((e) => e.id)));
    }
  }

  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  return (
    <PageContainer>
      <PageHeader
        title="ポイント付与承認"
        description="全店舗横断でポイント付与申請を承認します"
        actions={
          <div className="flex flex-wrap gap-2">
            {(["pending", "applied", "rejected", "all"] as FilterKey[]).map((k) => (
              <Button
                key={k}
                size="sm"
                variant={filter === k ? "primary" : "secondary"}
                onClick={() => setFilter(k)}
              >
                {FILTER_LABELS[k]}
              </Button>
            ))}
          </div>
        }
      />

      {/* 一括操作バー */}
      {filter === "pending" && selected.size > 0 && (
        <div className="mb-3 flex items-center gap-3 rounded-[3px] border border-[#1E2A4A] bg-[#0D1526] px-4 py-2.5">
          <span className="text-[13px] font-bold text-[#93B5FF]">{selected.size}件を選択中</span>
          <Button size="sm" disabled={isPending} onClick={handleBulkApprove}>
            {isPending ? "処理中..." : "まとめて承認"}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            選択解除
          </Button>
        </div>
      )}

      {loading ? (
        <p className="text-[13px] text-[#6B7280] py-8 text-center">読み込み中...</p>
      ) : (
        <DataTable paginated stickyActions>
          <THead>
            <TR>
              {filter === "pending" && (
                <TH>
                  <input
                    type="checkbox"
                    checked={allChecked}
                    onChange={toggleAll}
                    className="h-4 w-4"
                  />
                </TH>
              )}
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
            {entries.length === 0 && (
              <EmptyRow colSpan={filter === "pending" ? 8 : 7}>
                該当するポイント申請がありません
              </EmptyRow>
            )}
            {entries.map((e) => (
              <TR key={e.id}>
                {filter === "pending" && (
                  <TD>
                    <input
                      type="checkbox"
                      checked={selected.has(e.id)}
                      onChange={() => toggleOne(e.id)}
                      className="h-4 w-4"
                      disabled={e.status !== "pending"}
                    />
                  </TD>
                )}
                <TD className="text-[12px]">{formatJst(e.createdAt)}</TD>
                <TD>
                  <div className="font-bold text-[#E5E7EB]">{e.playerName}</div>
                  <div className="text-[11px] text-[#6B7280]">{e.playerEmail}</div>
                </TD>
                <TD>{e.roomName ?? "-"}</TD>
                <TD>
                  <span
                    className="inline-block rounded-full px-2 py-0.5 text-[10px] font-black"
                    style={{
                      background: e.entryType === "grant_bonus" ? "rgba(255,200,0,0.12)" : "rgba(59,130,246,0.12)",
                      color: e.entryType === "grant_bonus" ? "#b8860b" : "#93B5FF",
                    }}
                  >
                    {entryTypeLabel(e.entryType)}
                  </span>
                </TD>
                <TD className="text-right tabular-nums font-bold text-[#00772f]">
                  +{e.pointsDelta.toLocaleString()}
                </TD>
                <TD>
                  {e.status === "pending" && <StatusTag tone="warning">承認待ち</StatusTag>}
                  {e.status === "applied" && <StatusTag tone="success">確定</StatusTag>}
                  {e.status === "approved" && <StatusTag tone="info">承認済</StatusTag>}
                  {e.status === "rejected" && <StatusTag tone="danger">却下</StatusTag>}
                </TD>
                <TD className="text-right">
                  {e.status === "pending" ? (
                    <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={isPending}
                        onClick={() => {
                          setRejectTarget(e);
                          setRejectReason("");
                        }}
                      >
                        却下
                      </Button>
                      <Button
                        size="sm"
                        disabled={isPending}
                        onClick={() => handleSingleApprove(e)}
                      >
                        承認
                      </Button>
                    </div>
                  ) : (
                    <span className="text-[12px] text-[#6B7280]">
                      {e.note ?? "-"}
                    </span>
                  )}
                </TD>
              </TR>
            ))}
          </TBody>
        </DataTable>
      )}

      {/* 却下モーダル */}
      <Modal
        open={rejectTarget !== null}
        onClose={() => { setRejectTarget(null); setRejectReason(""); }}
        title="付与を却下しますか？"
        footer={
          <>
            <Button variant="ghost" onClick={() => { setRejectTarget(null); setRejectReason(""); }}>
              キャンセル
            </Button>
            <Button variant="danger" disabled={isPending} onClick={handleRejectSubmit}>
              {isPending ? "処理中..." : "却下する"}
            </Button>
          </>
        }
      >
        {rejectTarget && (
          <div className="mb-3 rounded-[3px] bg-[#22262E] p-3 text-[13px]">
            <span className="font-bold">{rejectTarget.playerName}</span>
            {" "} / {entryTypeLabel(rejectTarget.entryType)}
            {" "} / +{rejectTarget.pointsDelta.toLocaleString()}pt
          </div>
        )}
        <FormRow>
          <FieldLabel>却下理由（任意）</FieldLabel>
          <Textarea
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="理由を入力してください..."
          />
        </FormRow>
      </Modal>
    </PageContainer>
  );
}
