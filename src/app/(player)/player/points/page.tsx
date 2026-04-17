"use client";

import Link from "next/link";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import {
  formatJst,
  getPendingPointsOfPlayer,
  getPlayerBalance,
} from "@/lib/mock-store/selectors";

export default function PointsPage() {
  const { state } = useMockStore();
  const { auth } = state;
  if (auth.role !== "player") {
    return <PageContainer><Card>プレイヤーとしてログインしてください。</Card></PageContainer>;
  }
  const playerId = auth.playerId;
  const balance = getPlayerBalance(state, playerId);
  const pending = getPendingPointsOfPlayer(state, playerId);
  const ledger = state.ledger
    .filter((e) => e.playerId === playerId)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

  return (
    <PageContainer>
      <PageHeader
        title="ポイント"
        description="円建ての統一ポイント。最終稼働日から1年で有効期限が更新されます"
        actions={<Link href="/player/exchange"><Button>ポイント交換へ</Button></Link>}
      />

      <div className="grid gap-4 md:grid-cols-3 mb-6">
        <Card>
          <p className="text-[12px] text-[#8c8989] mb-1">現在残高</p>
          <p className="text-[32px] font-bold tabular-nums">{balance.toLocaleString()}<span className="text-[14px] font-normal">pt</span></p>
        </Card>
        <Card>
          <p className="text-[12px] text-[#8c8989] mb-1">承認待ち</p>
          <p className="text-[32px] font-bold tabular-nums">{pending.toLocaleString()}<span className="text-[14px] font-normal">pt</span></p>
        </Card>
        <Card>
          <p className="text-[12px] text-[#8c8989] mb-1">有効期限</p>
          <p className="text-[20px] font-bold text-[#323232]">
            {ledger.find((e) => e.expiresAt) ? formatJst(ledger.find((e) => e.expiresAt)!.expiresAt) : "-"}
          </p>
        </Card>
      </div>

      <DataTable>
        <THead>
          <TR>
            <TH>日時</TH>
            <TH>内容</TH>
            <TH className="text-right">ポイント</TH>
            <TH>ステータス</TH>
          </TR>
        </THead>
        <TBody>
          {ledger.length === 0 && <EmptyRow colSpan={4}>履歴がありません</EmptyRow>}
          {ledger.map((e) => (
            <TR key={e.id}>
              <TD>{formatJst(e.createdAt)}</TD>
              <TD>
                {e.entryType === "grant" && "稼働ポイント付与"}
                {e.entryType === "grant_bonus" && "達成報酬ボーナス"}
                {e.entryType === "expire" && "有効期限切れ"}
                {e.entryType === "exchange_reserve" && "ポイント交換"}
                {e.entryType === "exchange_confirm" && "ポイント交換（確定）"}
                {e.entryType === "exchange_cancel" && "ポイント交換（取消）"}
                {e.entryType === "adjust" && "調整"}
                {e.note && <span className="text-[12px] text-[#8c8989] block">{e.note}</span>}
              </TD>
              <TD className={"text-right tabular-nums font-bold " + (e.pointsDelta >= 0 ? "text-[#00772f]" : "text-[#a51826]")}>
                {e.pointsDelta >= 0 ? "+" : ""}
                {e.pointsDelta.toLocaleString()}
              </TD>
              <TD>
                {e.status === "applied" && <StatusTag tone="success">確定</StatusTag>}
                {e.status === "pending" && <StatusTag tone="warning">承認待ち</StatusTag>}
                {e.status === "approved" && <StatusTag tone="info">承認済</StatusTag>}
                {e.status === "rejected" && <StatusTag tone="danger">却下</StatusTag>}
              </TD>
            </TR>
          ))}
        </TBody>
      </DataTable>
    </PageContainer>
  );
}
