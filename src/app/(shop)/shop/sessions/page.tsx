"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Input, Select } from "@/components/ui/input";
import { formatJst, formatMinutes } from "@/lib/mock-store/selectors";

type SessionRow = {
  id: string;
  playerName: string;
  playerRealName: string;
  status: string;
  startedAt: string;
  endedAt: string | null;
  totalPlayMinutes: number | null;
  totalBreakMinutes: number | null;
  currentRateLabel: string | null;
  endRequestAt: string | null;
};

const statusTone: Record<string, "info" | "warning" | "success" | "danger"> = {
  active: "info", on_break: "warning", completed: "success", force_closed: "danger",
};
const statusLabel: Record<string, string> = {
  active: "稼働中", on_break: "休憩中", completed: "完了", force_closed: "強制終了",
};

export default function ShopSessionsPage() {
  const [allSessions, setAllSessions] = useState<SessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  useEffect(() => {
    fetch("/api/sessions/shop-list")
      .then((res) => res.json())
      .then((data) => { if (data?.sessions) setAllSessions(data.sessions); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    return allSessions
      .filter((s) => statusFilter === "all" || s.status === statusFilter)
      .filter((s) => {
        if (dateFrom && new Date(s.startedAt).getTime() < new Date(dateFrom).getTime()) return false;
        if (dateTo && new Date(s.startedAt).getTime() > new Date(dateTo).getTime() + 24 * 3600 * 1000 - 1) return false;
        return true;
      });
  }, [allSessions, statusFilter, dateFrom, dateTo]);

  return (
    <PageContainer>
      <PageHeader title="稼働履歴" description="自店舗で発生したセッションの一覧。詳細からタイムライン確認・編集が可能です" />

      <Card className="mb-4 !p-3">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-[12px] font-bold text-[#9CA3AF] mb-1">ステータス</label>
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">全て</option>
              <option value="active">稼働中</option>
              <option value="on_break">休憩中</option>
              <option value="completed">完了</option>
              <option value="force_closed">強制終了</option>
            </Select>
          </div>
          <div>
            <label className="block text-[12px] font-bold text-[#9CA3AF] mb-1">開始日（以降）</label>
            <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          </div>
          <div>
            <label className="block text-[12px] font-bold text-[#9CA3AF] mb-1">開始日（以前）</label>
            <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          </div>
          <div className="flex items-end">
            <Button variant="ghost" onClick={() => { setStatusFilter("all"); setDateFrom(""); setDateTo(""); }}>
              条件クリア
            </Button>
          </div>
        </div>
      </Card>

      {loading ? (
        <p className="text-[13px] text-[#6B7280] py-8 text-center">読み込み中...</p>
      ) : (
        <DataTable paginated stickyActions>
          <THead>
            <TR>
              <TH>プレイヤー</TH>
              <TH>レート</TH>
              <TH>開始</TH>
              <TH>合計時間（稼働 / 休憩）</TH>
              <TH>ステータス</TH>
              <TH className="text-right">操作</TH>
            </TR>
          </THead>
          <TBody>
            {filtered.length === 0 && <EmptyRow colSpan={6}>該当するセッションがありません</EmptyRow>}
            {filtered.map((s) => (
              <TR key={s.id}>
                <TD>
                  <div className="font-bold">{s.playerName}</div>
                  <div className="text-[11px] text-[#6B7280]">{s.playerRealName}</div>
                </TD>
                <TD>{s.currentRateLabel ?? "-"}</TD>
                <TD>{formatJst(s.startedAt)}</TD>
                <TD className="tabular-nums">
                  {formatMinutes(s.totalPlayMinutes ?? 0)} / {formatMinutes(s.totalBreakMinutes ?? 0)}
                </TD>
                <TD>
                  <StatusTag tone={statusTone[s.status] ?? "neutral"}>{statusLabel[s.status] ?? s.status}</StatusTag>
                  {s.endRequestAt && (
                    <div className="mt-1 text-[10px] font-bold text-[#D97706]">
                      終了時刻修正依頼: {formatJst(s.endRequestAt)}
                    </div>
                  )}
                </TD>
                <TD className="text-right">
                  <Link href={`/shop/sessions/${s.id}`}>
                    <Button size="sm" variant="secondary">詳細</Button>
                  </Link>
                </TD>
              </TR>
            ))}
          </TBody>
        </DataTable>
      )}
    </PageContainer>
  );
}
