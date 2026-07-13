"use client";

import { useState } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Input } from "@/components/ui/input";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatJst } from "@/lib/mock-store/selectors";

export default function AdminMovementsPage() {
  const { state } = useMockStore();
  const [q, setQ] = useState("");

  if (state.auth.role !== "admin") return null;

  // 1. すべてのセッションイベントから "transfer" を抽出
  const transfers = state.sessionEvents
    .filter((e) => e.eventType === "transfer")
    .map((event) => {
      const session = state.sessions.find((s) => s.id === event.sessionId);
      const player = session ? state.players.find((p) => p.id === session.playerId) : null;
      const room = session ? state.rooms.find((r) => r.id === session.roomId) : null;

      // このセッションの全イベントを時系列順に並べ、移動元のテーブル情報を特定する
      const sEvents = state.sessionEvents
        .filter((se) => se.sessionId === event.sessionId)
        .sort((a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime());

      const eventIndex = sEvents.findIndex((se) => se.id === event.id);
      let fromTableId = "";
      let fromRateLabel = "";
      let fromRateAmount = 0;

      // 現在のイベントより前のイベントで、テーブル情報が設定されている直近のものを探す
      for (let i = eventIndex - 1; i >= 0; i--) {
        const prev = sEvents[i];
        if (prev.tableId) {
          fromTableId = prev.tableId;
          fromRateLabel = prev.rateLabel || "";
          fromRateAmount = prev.rateAmountMinor || 0;
          break;
        }
      }

      const fromTable = state.tables.find((t) => t.id === fromTableId);
      const toTable = state.tables.find((t) => t.id === event.tableId);

      return {
        id: event.id,
        player,
        room,
        occurredAt: event.occurredAt,
        fromTable: fromTable ? fromTable.name : "不明",
        toTable: toTable ? toTable.name : "不明",
        fromRate: fromRateLabel ? `${fromRateLabel} (${fromRateAmount})` : "不明",
        toRate: event.rateLabel ? `${event.rateLabel} (${event.rateAmountMinor})` : "不明",
        performedByActorType: event.performedByActorType,
      };
    })
    .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());

  // 2. キーワード検索（プレイヤー名、店舗名で絞り込み）
  const keyword = q.trim().toLowerCase();
  const filteredTransfers = transfers.filter((t) => {
    if (!keyword) return true;
    const screenName = t.player?.screenName?.toLowerCase() || "";
    const realName = t.player?.realNameAlpha?.toLowerCase() || "";
    const roomName = t.room?.name?.toLowerCase() || "";
    return (
      screenName.includes(keyword) ||
      realName.includes(keyword) ||
      roomName.includes(keyword)
    );
  });

  const getActorLabel = (type: string) => {
    switch (type) {
      case "admin":
        return "管理者";
      case "shop_staff":
        return "店舗スタッフ";
      case "player":
        return "プレイヤー";
      default:
        return type;
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="テーブル移動履歴"
        description="全プレイヤーのテーブル間・レート間の移動履歴を横断的に確認できます"
        actions={
          <div className="w-full md:w-80">
            <Input
              placeholder="プレイヤー名・店舗名で検索"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        }
      />

      <DataTable paginated>
        <THead>
          <TR>
            <TH>日時</TH>
            <TH>プレイヤー</TH>
            <TH>店舗（ルーム）</TH>
            <TH>移動元（テーブル / レート）</TH>
            <TH>移動先（テーブル / レート）</TH>
            <TH>操作者</TH>
          </TR>
        </THead>
        <TBody>
          {filteredTransfers.length === 0 && (
            <EmptyRow colSpan={6}>移動履歴が見つかりません</EmptyRow>
          )}
          {filteredTransfers.map((t) => (
            <TR key={t.id}>
              <TD className="text-[12px]">{formatJst(t.occurredAt)}</TD>
              <TD className="font-bold text-[#E5E7EB]">
                {t.player ? `${t.player.screenName} (${t.player.realNameAlpha})` : "不明"}
              </TD>
              <TD>{t.room ? t.room.name : "不明"}</TD>
              <TD className="text-[13px] text-[#A3A3A3]">
                {t.fromTable} / <span className="text-[11px] bg-[#22262E] px-1.5 py-0.5 rounded text-[#E5E7EB]">{t.fromRate}</span>
              </TD>
              <TD className="text-[13px] text-[#2864f0] font-semibold">
                {t.toTable} / <span className="text-[11px] bg-[#1e293b] px-1.5 py-0.5 rounded text-[#93B5FF]">{t.toRate}</span>
              </TD>
              <TD className="text-[12px] text-[#6B7280]">
                {getActorLabel(t.performedByActorType)}
              </TD>
            </TR>
          ))}
        </TBody>
      </DataTable>
    </PageContainer>
  );
}
