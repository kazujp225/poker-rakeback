"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { getAdminSessionBuyins, reviewSessionBuyin, type AdminSessionBuyin } from "@/lib/actions/sessions";
import { localParts } from "@/lib/time/zoned-date";
import { SectionHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { toast } from "@/components/ui/toaster";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";

function formatTime(value: string, timezone: string) {
  const parts = localParts(new Date(value).getTime(), timezone);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${parts.year}/${pad(parts.month)}/${pad(parts.day)} ${pad(parts.hour)}:${pad(parts.minute)}`;
}

// 管理者用のバイイン申請一覧。承認するとバイインのポイントが付与される。
// pendingOnly はポイント付与承認の画面に載せる用で、承認待ちだけを出し、0件なら何も表示しない。
export function SessionBuyinRequests({ pendingOnly = false }: { pendingOnly?: boolean }) {
  const [requests, setRequests] = useState<AdminSessionBuyin[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const loadRequests = useCallback(async () => {
    setLoading(true);
    try {
      setRequests(await getAdminSessionBuyins());
      setLoadError(null);
    } catch {
      setLoadError("バイイン申請の読み込みに失敗しました");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadRequests(); }, [loadRequests]);

  function review(buyinId: string, status: "approved" | "rejected") {
    startTransition(async () => {
      try {
        const result = await reviewSessionBuyin({ buyinId, status });
        if (!result.success) {
          toast(result.error, "danger");
          return;
        }
        toast(status === "approved" ? "バイイン申請を承認しました" : "バイイン申請を却下しました", "success");
      } catch {
        toast("バイイン申請の審査に失敗しました", "danger");
      } finally {
        await loadRequests();
      }
    });
  }

  const pendingCount = requests.filter((row) => row.status === "pending").length;
  const rows = pendingOnly ? requests.filter((row) => row.status === "pending") : requests;
  if (pendingOnly && rows.length === 0 && !loadError) return null;

  return (
    <div className={pendingOnly ? "mb-8" : undefined}>
      {pendingOnly && <SectionHeader title="バイイン申請" description="承認するとバイインのポイントが付与されます" />}
      {loadError && <p role="alert" className="mb-3 text-[color:var(--danger-ink)]">{loadError}</p>}
      <div className="mb-3 flex items-center justify-between gap-3 border-y border-[color:var(--line-strong)] px-3 py-2.5">
        <StatusTag tone="warning">{`承認待ち ${pendingCount}件`}</StatusTag>
        <Button variant="secondary" disabled={loading || isPending} onClick={() => void loadRequests()}>再取得</Button>
      </div>
      <p className="mb-3 text-[12px] text-[color:var(--ink-3)]">時刻は店舗の現地時間、バイイン数は承認待ち・承認済みの合計です。付与ポイントは、承認待ちなら承認した時に付与される数です。「承認しても 0pt」は、対象の特典申込か、そのレートの設定が無い申請です。</p>
      {loading && requests.length === 0 && !loadError ? <p>読み込み中...</p> : (
        <DataTable paginated stickyActions>
          <THead>
            <TR>
              <TH>プレイヤー</TH><TH>店舗</TH><TH column="datetime">参加時刻</TH>
              <TH column="datetime">バイイン時刻</TH><TH>レート</TH><TH>バイイン数</TH>
              <TH>付与ポイント</TH><TH>ステータス</TH><TH className="text-right">操作</TH>
            </TR>
          </THead>
          <TBody>
            {rows.length === 0 && <EmptyRow colSpan={9}>バイイン申請はありません</EmptyRow>}
            {rows.map((row) => (
              <TR key={row.id}>
                <TD>
                  <div className="font-bold">{row.player.screenName}</div>
                  <div className="text-[11px] text-[color:var(--ink-3)]">{row.player.realNameAlpha || "-"} / {row.player.email}</div>
                </TD>
                <TD>{row.roomName}</TD>
                <TD>{formatTime(row.startedAt, row.timezone)}</TD>
                <TD>{formatTime(row.occurredAt, row.timezone)}</TD>
                <TD>{row.rateLabel ?? "-"}</TD>
                <TD className="tabular-nums">{row.buyinCount}</TD>
                <TD className="tabular-nums">
                  {row.status === "rejected" ? "-" : row.points === null ? (
                    <span className="whitespace-nowrap text-[color:var(--danger-ink)]" title="付与ポイントの設定を確認してください">設定を確認</span>
                  ) : row.status === "approved" ? (
                    <span className="whitespace-nowrap font-bold">{`+${row.points.toLocaleString()}pt 付与済み`}</span>
                  ) : row.points > 0 ? (
                    <span className="whitespace-nowrap font-bold">{`承認で +${row.points.toLocaleString()}pt`}</span>
                  ) : (
                    <span className="whitespace-nowrap text-[color:var(--danger-ink)]" title="対象の特典申込か、このレートの設定がありません">承認しても 0pt</span>
                  )}
                </TD>
                <TD><StatusTag tone={row.status === "pending" ? "warning" : row.status === "approved" ? "success" : "danger"}>
                  {row.status === "pending" ? "承認待ち" : row.status === "approved" ? "承認済み" : "却下"}
                </StatusTag></TD>
                <TD className="text-right">
                  {row.status === "pending" && <div className="flex justify-end gap-2">
                    <Button size="sm" className="min-h-11" disabled={isPending || loading} onClick={() => review(row.id, "approved")}>承認</Button>
                    <Button size="sm" className="min-h-11" variant="secondary" disabled={isPending || loading} onClick={() => review(row.id, "rejected")}>却下</Button>
                  </div>}
                </TD>
              </TR>
            ))}
          </TBody>
        </DataTable>
      )}
    </div>
  );
}
