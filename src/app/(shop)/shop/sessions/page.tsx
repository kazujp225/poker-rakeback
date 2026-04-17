"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Input, Select } from "@/components/ui/input";
import {
  computePlayMinutes,
  formatJst,
  formatMinutes,
  getPlayerById,
} from "@/lib/mock-store/selectors";
import type { SessionStatus } from "@/lib/mock-store/types";

const statusTone: Record<SessionStatus, "info" | "warning" | "success" | "danger"> = {
  active: "info",
  on_break: "warning",
  completed: "success",
  force_closed: "danger",
};

const statusLabel: Record<SessionStatus, string> = {
  active: "稼働中",
  on_break: "休憩中",
  completed: "完了",
  force_closed: "強制終了",
};

type StatusFilter = "all" | SessionStatus;

export default function ShopSessionsPage() {
  const { state } = useMockStore();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  if (state.auth.role !== "shop_staff") return null;
  const roomId = state.auth.roomId;

  const filtered = useMemo(() => {
    return state.sessions
      .filter((s) => s.roomId === roomId)
      .filter((s) => (statusFilter === "all" ? true : s.status === statusFilter))
      .filter((s) => {
        if (dateFrom) {
          const from = new Date(dateFrom).getTime();
          if (new Date(s.startedAt).getTime() < from) return false;
        }
        if (dateTo) {
          const to = new Date(dateTo).getTime() + 24 * 3600 * 1000 - 1;
          if (new Date(s.startedAt).getTime() > to) return false;
        }
        return true;
      })
      .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
  }, [state.sessions, roomId, statusFilter, dateFrom, dateTo]);

  return (
    <PageContainer className="max-w-none px-4 md:px-6">
      <PageHeader
        title="稼働履歴"
        description="自店舗で発生したセッションの一覧。詳細からタイムライン確認・編集が可能です"
      />

      <Card className="mb-4 !p-3">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-[12px] font-bold text-[#595959] mb-1">ステータス</label>
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            >
              <option value="all">全て</option>
              <option value="active">稼働中</option>
              <option value="on_break">休憩中</option>
              <option value="completed">完了</option>
              <option value="force_closed">強制終了</option>
            </Select>
          </div>
          <div>
            <label className="block text-[12px] font-bold text-[#595959] mb-1">開始日（以降）</label>
            <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          </div>
          <div>
            <label className="block text-[12px] font-bold text-[#595959] mb-1">開始日（以前）</label>
            <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          </div>
          <div className="flex items-end">
            <Button
              variant="ghost"
              onClick={() => {
                setStatusFilter("all");
                setDateFrom("");
                setDateTo("");
              }}
            >
              条件クリア
            </Button>
          </div>
        </div>
      </Card>

      <DataTable>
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
          {filtered.map((s) => {
            const player = getPlayerById(state, s.playerId);
            let playMin = s.totalPlayMinutes ?? 0;
            let breakMin = s.totalBreakMinutes ?? 0;
            if (s.status === "active" || s.status === "on_break") {
              const computed = computePlayMinutes(state, s.id);
              playMin = computed.playMinutes;
              breakMin = computed.breakMinutes;
            }
            return (
              <TR key={s.id}>
                <TD>
                  <div className="font-bold">{player?.screenName ?? "-"}</div>
                  <div className="text-[11px] text-[#8c8989]">{player?.realNameAlpha ?? ""}</div>
                </TD>
                <TD>{s.currentRateLabel ?? "-"}</TD>
                <TD>{formatJst(s.startedAt)}</TD>
                <TD className="tabular-nums">
                  {formatMinutes(playMin)} / {formatMinutes(breakMin)}
                </TD>
                <TD>
                  <StatusTag tone={statusTone[s.status]}>{statusLabel[s.status]}</StatusTag>
                </TD>
                <TD className="text-right">
                  <Link href={`/shop/sessions/${s.id}`}>
                    <Button size="sm" variant="secondary">詳細</Button>
                  </Link>
                </TD>
              </TR>
            );
          })}
        </TBody>
      </DataTable>
    </PageContainer>
  );
}
