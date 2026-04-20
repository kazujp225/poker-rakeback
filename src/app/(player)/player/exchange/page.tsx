"use client";

import { useState } from "react";
import { nanoid } from "nanoid";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Alert } from "@/components/ui/alert";
import { toast } from "@/components/ui/toaster";
import { ConfirmModal } from "@/components/ui/modal";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatJst, getPlayerBalance } from "@/lib/mock-store/selectors";

export default function ExchangePage() {
  const { state, setState } = useMockStore();
  const { auth } = state;
  const [selected, setSelected] = useState<string | null>(null);

  if (auth.role !== "player") {
    return <PageContainer><Card>プレイヤーとしてログインしてください。</Card></PageContainer>;
  }
  const playerId = auth.playerId;
  const balance = getPlayerBalance(state, playerId);
  const menus = state.exchangeMenus.filter((m) => m.status === "active").sort((a, b) => a.sortOrder - b.sortOrder);
  const myRequests = state.exchangeRequests
    .filter((r) => r.playerId === playerId)
    .sort((a, b) => (a.requestedAt < b.requestedAt ? 1 : -1));

  function request(menuId: string) {
    const menu = menus.find((m) => m.id === menuId);
    if (!menu) return;
    const now = new Date().toISOString();
    const exchangeId = `ex-${nanoid(8)}`;
    const ledgerId = `le-${nanoid(8)}`;
    setState((prev) => {
      // 最新残高を setState updater 内で再計算（連打レース対策）
      const currentBalance = prev.ledger
        .filter((e) => e.playerId === playerId && e.status === "applied")
        .reduce((acc, e) => (e.createdAt > acc.createdAt ? e : acc), {
          createdAt: "",
          balanceAfter: 0,
        } as { createdAt: string; balanceAfter: number }).balanceAfter;
      if (currentBalance < menu.pricePoints) {
        return prev;
      }
      const balanceAfter = currentBalance - menu.pricePoints;
      return {
        ...prev,
        exchangeRequests: [
          ...prev.exchangeRequests,
          {
            id: exchangeId,
            playerId,
            menuId,
            pointsUsed: menu.pricePoints,
            status: "requested",
            requestedAt: now,
          },
        ],
        // 申請時に台帳で予約（applied で即座に残高を減算、承認/却下は後続でconfirm/cancelを追加）
        ledger: [
          ...prev.ledger,
          {
            id: ledgerId,
            playerId,
            entryType: "exchange_reserve",
            pointsDelta: -menu.pricePoints,
            balanceAfter,
            relatedExchangeId: exchangeId,
            status: "applied",
            effectiveAt: now,
            createdAt: now,
            note: menu.name,
          },
        ],
      };
    });
    setSelected(null);
    toast("交換リクエストを送信しました（残高から予約差引）", "success");
  }

  return (
    <PageContainer>
      <PageHeader title="ポイント交換" description="宿泊・食事券などへの交換リクエスト" />

      <Alert tone="info" className="mb-4">
        現在の残高: <strong className="text-[18px] tabular-nums">{balance.toLocaleString()}pt</strong>
        <br />
        承認後の具体的なやり取りは公式LINE（モック: @poker-rakeback）で行います。
      </Alert>

      <div className="grid gap-4 md:grid-cols-2 mb-8">
        {menus.map((m) => {
          const canRequest = balance >= m.pricePoints;
          return (
            <Card key={m.id} className={canRequest ? "" : "opacity-60"}>
              <div className="flex items-start justify-between mb-2">
                <div>
                  <StatusTag tone={m.category === "lodging" ? "info" : m.category === "meal" ? "warning" : "neutral"}>
                    {m.category === "lodging" ? "宿泊" : m.category === "meal" ? "食事" : "その他"}
                  </StatusTag>
                  <h3 className="text-[16px] font-bold mt-2">{m.name}</h3>
                  <p className="text-[13px] text-[#595959] mt-1">{m.description}</p>
                </div>
                <div className="text-right">
                  <div className="text-[22px] font-bold tabular-nums">{m.pricePoints.toLocaleString()}<span className="text-[12px] font-normal">pt</span></div>
                </div>
              </div>
              <div className="flex justify-end">
                <Button disabled={!canRequest} onClick={() => setSelected(m.id)}>
                  {canRequest ? "交換を申請" : "残高不足"}
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      <h2 className="text-[18px] font-bold mb-3">申請履歴</h2>
      <DataTable>
        <THead>
          <TR>
            <TH>申請日時</TH>
            <TH>メニュー</TH>
            <TH className="text-right">使用pt</TH>
            <TH>ステータス</TH>
          </TR>
        </THead>
        <TBody>
          {myRequests.length === 0 && <EmptyRow colSpan={4}>まだ申請がありません</EmptyRow>}
          {myRequests.map((r) => {
            const menu = state.exchangeMenus.find((m) => m.id === r.menuId);
            return (
              <TR key={r.id}>
                <TD>{formatJst(r.requestedAt)}</TD>
                <TD>{menu?.name ?? "-"}</TD>
                <TD className="text-right tabular-nums">{r.pointsUsed.toLocaleString()}pt</TD>
                <TD>
                  {r.status === "requested" && <StatusTag tone="warning">申請中</StatusTag>}
                  {r.status === "approved" && <StatusTag tone="info">承認済</StatusTag>}
                  {r.status === "rejected" && <StatusTag tone="danger">却下</StatusTag>}
                  {r.status === "completed" && <StatusTag tone="success">完了</StatusTag>}
                  {r.status === "cancelled" && <StatusTag tone="neutral">取消</StatusTag>}
                </TD>
              </TR>
            );
          })}
        </TBody>
      </DataTable>

      <ConfirmModal
        open={selected !== null}
        onClose={() => setSelected(null)}
        onConfirm={() => selected && request(selected)}
        title="交換を申請しますか？"
        description={`このリクエストは管理者の承認後、公式LINEで個別にやり取りします。残高から ${selected ? menus.find((m) => m.id === selected)?.pricePoints.toLocaleString() : ""} pt 差し引きます。`}
        confirmLabel="申請する"
      />
    </PageContainer>
  );
}
