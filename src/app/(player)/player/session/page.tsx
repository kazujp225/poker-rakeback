"use client";

import Link from "next/link";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { StatusTag } from "@/components/ui/status-tag";
import {
  DataTable,
  EmptyRow,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from "@/components/ui/table";
import {
  formatJst,
  formatMinutes,
  getActiveSessionOfPlayer,
  getRoomById,
} from "@/lib/mock-store/selectors";

export default function SessionIndexPage() {
  const { state } = useMockStore();
  const { auth } = state;
  if (auth.role !== "player") {
    return (
      <PageContainer>
        <Card><p>プレイヤーとしてログインしてください。</p></Card>
      </PageContainer>
    );
  }
  const playerId = auth.playerId;
  const active = getActiveSessionOfPlayer(state, playerId);
  const history = state.sessions
    .filter((s) => s.playerId === playerId && (s.status === "completed" || s.status === "force_closed"))
    .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));

  return (
    <PageContainer>
      <PageHeader title="稼働" description="稼働の開始・再開・履歴" />

      {active ? (
        <Card className="mb-4 bg-[#e3ecfd] !border-[#2864f0]/40">
          <div className="flex items-center justify-between mb-2">
            <StatusTag tone="info">
              {active.status === "active" ? "稼働中" : "休憩中"}
            </StatusTag>
            <span className="text-[12px] text-[#8c8989]">開始: {formatJst(active.startedAt)}</span>
          </div>
          <h2 className="text-[18px] font-bold mb-1">{getRoomById(state, active.roomId)?.name}</h2>
          <p className="text-[14px] text-[#595959] mb-3">
            {active.currentRateLabel} ／ 席#{active.currentSeatNo}
          </p>
          <Link href="/player/session/active"><Button>稼働画面へ</Button></Link>
        </Card>
      ) : (
        <Alert tone="info" title="稼働を開始できます">
          承認済みの店舗を選んでセッションを開始してください。
        </Alert>
      )}

      <div className="flex justify-end my-4">
        <Link href="/player/session/start">
          <Button disabled={!!active}>新しい稼働を開始</Button>
        </Link>
      </div>

      <DataTable>
        <THead>
          <TR>
            <TH>開始日時</TH>
            <TH>店舗</TH>
            <TH>レート</TH>
            <TH className="text-right">実稼働</TH>
            <TH className="text-right">休憩</TH>
            <TH>ステータス</TH>
          </TR>
        </THead>
        <TBody>
          {history.length === 0 && <EmptyRow colSpan={6}>まだ稼働履歴がありません</EmptyRow>}
          {history.map((s) => (
            <TR key={s.id}>
              <TD>{formatJst(s.startedAt)}</TD>
              <TD>{getRoomById(state, s.roomId)?.name}</TD>
              <TD>{s.currentRateLabel ?? "-"}</TD>
              <TD className="text-right tabular-nums">{formatMinutes(s.totalPlayMinutes ?? 0)}</TD>
              <TD className="text-right tabular-nums">{formatMinutes(s.totalBreakMinutes ?? 0)}</TD>
              <TD>
                {s.status === "completed" ? (
                  <StatusTag tone="success">完了</StatusTag>
                ) : (
                  <StatusTag tone="danger">強制終了</StatusTag>
                )}
              </TD>
            </TR>
          ))}
        </TBody>
      </DataTable>
    </PageContainer>
  );
}
