"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { getPendingVisitExtensions, reviewVisitExtensions } from "@/lib/actions/promo-visit-extensions";
import { MAX_BULK_APPROVAL } from "@/lib/points/approval-limits";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { SectionHeader } from "@/components/ui/page";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { toast } from "@/components/ui/toaster";

type Extension = Awaited<ReturnType<typeof getPendingVisitExtensions>>[number];

export function AdminVisitExtensionRequests({ hideWhenEmpty = false }: { hideWhenEmpty?: boolean }) {
  const [rows, setRows] = useState<Extension[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState<{ rows: Extension[]; decision: "approved" | "rejected" } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const next = await getPendingVisitExtensions();
      setRows(next);
      const ids = new Set(next.map((row) => row.id));
      setSelected((previous) => new Set([...previous].filter((id) => ids.has(id))));
      setError(null);
    } catch {
      setError("訪問予定の延長申請を取得できませんでした。再取得してください。");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  function review() {
    if (!target || pending || loading) return;
    startTransition(async () => {
      try {
        const result = await reviewVisitExtensions({ requestIds: target.rows.map((row) => row.id), decision: target.decision, reason });
        const label = target.decision === "approved" ? "承認" : "却下";
        if (result.processedIds.length > 0) toast(`${result.processedIds.length}件の延長申請を${label}しました`, "success");
        if (result.failed.length > 0) toast(`${result.failed.length}件を${label}できませんでした：${result.failed[0].error}`, "danger");
        setTarget(null);
        await load();
      } catch {
        toast("審査結果を確認できませんでした。再取得してください", "danger");
        await load();
      }
    });
  }
  if (hideWhenEmpty && !loading && !error && rows.length === 0) return null;
  const selectedRows = rows.filter((row) => selected.has(row.id));
  const allChecked = rows.length > 0 && rows.slice(0, MAX_BULK_APPROVAL).every((row) => selected.has(row.id));

  return <section className="mb-8">
    <div className="mb-3 flex items-center justify-between gap-3">
      <SectionHeader title="訪問予定の延長申請" description={`承認待ち ${rows.length}件。承認すると終了日を延長します。`} />
      <Button variant="secondary" disabled={loading || pending} onClick={() => void load()}>再取得</Button>
    </div>
    {error && <p role="alert" className="mb-3 text-[13px] text-[color:var(--danger-ink)]">{error}</p>}
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
      <span className="text-[13px]" role="status">{selectedRows.length ? `${selectedRows.length}件を選択中` : `チェックを入れてまとめて処理できます（1回${MAX_BULK_APPROVAL}件まで）。`}</span>
      <div className="flex gap-2">
        <Button size="sm" disabled={pending || loading || !!error || selectedRows.length === 0} onClick={() => { setReason(""); setTarget({ rows: selectedRows, decision: "approved" }); }}>まとめて承認</Button>
        <Button size="sm" variant="danger" disabled={pending || loading || !!error || selectedRows.length === 0} onClick={() => { setReason(""); setTarget({ rows: selectedRows, decision: "rejected" }); }}>まとめて却下</Button>
        {selectedRows.length > 0 && <Button size="sm" variant="ghost" disabled={pending} onClick={() => setSelected(new Set())}>選択解除</Button>}
      </div>
    </div>
    {loading && rows.length === 0 ? <p>読み込み中...</p> : <DataTable paginated>
      <THead><TR><TH className="w-11"><input type="checkbox" aria-label="延長申請を選択（最大25件）" checked={allChecked} disabled={pending || loading || !!error || rows.length === 0}
        onChange={() => setSelected(allChecked ? new Set() : new Set(rows.slice(0, MAX_BULK_APPROVAL).map((row) => row.id)))} /></TH><TH>プレイヤー</TH><TH>特典</TH><TH>現在の終了日</TH><TH>延長後の終了日</TH><TH>申請理由</TH><TH>操作</TH></TR></THead>
      <TBody>
        {rows.length === 0 && <EmptyRow colSpan={7}>承認待ちの延長申請はありません</EmptyRow>}
        {rows.map((row) => <TR key={row.id}>
          <TD><input type="checkbox" aria-label={`${row.playerName}の延長申請を選択`} checked={selected.has(row.id)} disabled={pending || loading || !!error || (selected.size >= MAX_BULK_APPROVAL && !selected.has(row.id))}
            onChange={() => setSelected((previous) => { const next = new Set(previous); if (next.has(row.id)) next.delete(row.id); else if (next.size < MAX_BULK_APPROVAL) next.add(row.id); return next; })} /></TD>
          <TD><div className="font-bold">{row.playerName}</div><div>{row.realName}</div></TD>
          <TD>{row.promotionTitle}</TD><TD>{row.currentEndDate}</TD><TD>{row.requestedEndDate}</TD><TD>{row.reason || "-"}</TD>
          <TD><div className="flex gap-2">
            <Button size="sm" disabled={pending || loading || !!error} onClick={() => { setReason(""); setTarget({ rows: [row], decision: "approved" }); }}>承認</Button>
            <Button size="sm" variant="danger" disabled={pending || loading || !!error} onClick={() => { setReason(""); setTarget({ rows: [row], decision: "rejected" }); }}>却下</Button>
          </div></TD>
        </TR>)}
      </TBody>
    </DataTable>}
    <Modal open={target !== null} onClose={() => { if (!pending) setTarget(null); }} closeDisabled={pending}
      title={target?.decision === "approved" ? "訪問予定の延長を承認しますか？" : "訪問予定の延長を却下しますか？"}
      footer={<>
        <Button variant="ghost" disabled={pending} onClick={() => setTarget(null)}>キャンセル</Button>
        <Button variant={target?.decision === "approved" ? "primary" : "danger"} disabled={pending || loading} onClick={review}>
          {pending ? "処理中..." : target?.decision === "approved" ? "承認する" : "却下する"}
        </Button>
      </>}>
      {target && <div className="space-y-3 text-[13px]">
        <p className="font-bold">選択した延長申請：{target.rows.length}件</p>
        <ul className="max-h-72 space-y-3 overflow-y-auto">{target.rows.map((row) => <li key={row.id}>
          <p className="font-bold">{row.playerName} / {row.promotionTitle}</p>
          <p>訪問開始日：{row.visitStartDate}</p>
          <p>終了日：{row.currentEndDate} → {row.requestedEndDate}</p>
          <p className="whitespace-pre-wrap">申請理由：{row.reason || "-"}</p>
        </li>)}</ul>
        {target.decision === "rejected" && <label className="block">却下理由（任意）
          <textarea className="mt-1 w-full rounded border border-[color:var(--line)] bg-[color:var(--surface-2)] p-2" maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} disabled={pending} />
        </label>}
      </div>}
    </Modal>
  </section>;
}
