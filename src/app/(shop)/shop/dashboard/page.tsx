"use client";

import { useMemo, useState } from "react";
import { nanoid } from "nanoid";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal, ConfirmModal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toaster";
import { FieldLabel, FormRow, Input, Select } from "@/components/ui/input";
import {
  computePlayMinutes,
  formatDuration,
  formatJst,
  getActiveSessionsInRoom,
  getPlayerById,
  getTablesInRoom,
} from "@/lib/mock-store/selectors";
import type { Session, SessionEvent } from "@/lib/mock-store/types";
import { calculateSessionPoints, getCurrentBalance } from "@/lib/points/calculate";

type SeatInfo = {
  seatNo: number;
  status: "active" | "on_break" | "empty";
  session?: Session;
  playerName?: string;
};

export default function ShopDashboardPage() {
  const { state, setState } = useMockStore();
  if (state.auth.role !== "shop_staff") return null;
  const roomId = state.auth.roomId;
  const staffId = state.auth.staffId;

  const tables = getTablesInRoom(state, roomId);
  const activeSessions = getActiveSessionsInRoom(state, roomId);
  const [selectedTableId, setSelectedTableId] = useState<string>(tables[0]?.id ?? "");
  const [picked, setPicked] = useState<{ tableId: string; seatNo: number; session?: Session } | null>(null);

  const [transferOpen, setTransferOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);

  // H-7: アクティブセッションを (tableId, seatNo) で索引化（席の総当たり検索を O(1) に）
  const sessionByTableSeat = useMemo(() => {
    const m = new Map<string, Session>();
    for (const s of activeSessions) {
      if (s.currentTableId && s.currentSeatNo !== undefined) {
        m.set(`${s.currentTableId}::${s.currentSeatNo}`, s);
      }
    }
    return m;
  }, [activeSessions]);

  // プレイヤーID→ScreenName もキャッシュ
  const playerNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of state.players) m.set(p.id, p.screenName);
    return m;
  }, [state.players]);

  const tableSeats = (tableId: string): SeatInfo[] => {
    const t = tables.find((x) => x.id === tableId);
    if (!t) return [];
    const list: SeatInfo[] = [];
    for (let i = 1; i <= t.seatCount; i++) {
      const ses = sessionByTableSeat.get(`${tableId}::${i}`);
      if (ses) {
        list.push({
          seatNo: i,
          status: ses.status as "active" | "on_break",
          session: ses,
          playerName: playerNameById.get(ses.playerId),
        });
      } else {
        list.push({ seatNo: i, status: "empty" });
      }
    }
    return list;
  };

  const selectedSeats = tableSeats(selectedTableId);
  const countActive = activeSessions.filter((s) => s.status === "active").length;
  const countBreak = activeSessions.filter((s) => s.status === "on_break").length;
  const totalSeats = tables.reduce((sum, t) => sum + t.seatCount, 0);
  const emptySeats = totalSeats - activeSessions.length;

  function appendEvent(sessionId: string, ev: Partial<SessionEvent> & { eventType: SessionEvent["eventType"] }) {
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      sessionEvents: [
        ...prev.sessionEvents,
        {
          id: `se-${nanoid(8)}`,
          sessionId,
          occurredAt: now,
          performedByActorType: "shop_staff",
          performedByActorId: staffId,
          ...ev,
        } as SessionEvent,
      ],
    }));
  }

  function forceBreak(session: Session) {
    appendEvent(session.id, { eventType: "break" });
    setState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) => (s.id === session.id ? { ...s, status: "on_break" } : s)),
    }));
    toast(`${getPlayerById(state, session.playerId)?.screenName} を休憩扱いにしました`, "info");
    setPicked(null);
  }

  function forceResume(session: Session) {
    appendEvent(session.id, { eventType: "resume" });
    setState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) => (s.id === session.id ? { ...s, status: "active" } : s)),
    }));
    toast(`${getPlayerById(state, session.playerId)?.screenName} の復帰を記録しました`, "success");
    setPicked(null);
  }

  function forceEnd(session: Session) {
    const now = new Date().toISOString();
    const { playMinutes, breakMinutes } = computePlayMinutes(state, session.id);
    const grantedPoints = calculateSessionPoints(state, playMinutes, session.id);
    appendEvent(session.id, { eventType: "force_end" });
    setState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) =>
        s.id === session.id
          ? {
              ...s,
              status: "force_closed",
              endedAt: now,
              totalPlayMinutes: playMinutes,
              totalBreakMinutes: breakMinutes,
              endedByActorType: "shop_staff",
              endedByActorId: staffId,
            }
          : s
      ),
      // 強制終了でも稼働実績分は pending で付与して、承認フローに委ねる（H-6）
      ledger: grantedPoints > 0
        ? [
            ...prev.ledger,
            {
              id: `le-${nanoid(8)}`,
              playerId: session.playerId,
              entryType: "grant",
              pointsDelta: grantedPoints,
              // pending エントリのため balanceAfter は承認時に確定する
              balanceAfter: getCurrentBalance(prev, session.playerId),
              relatedSessionId: session.id,
              relatedRuleId: "pr-1",
              status: "pending",
              effectiveAt: now,
              createdAt: now,
            },
          ]
        : prev.ledger,
    }));
    toast(
      `${getPlayerById(state, session.playerId)?.screenName} の稼働を強制終了しました` +
        (grantedPoints > 0 ? `（承認待ち ${grantedPoints}pt）` : ""),
      "warning"
    );
    setPicked(null);
    setEndOpen(false);
  }

  function transferSession(session: Session, tableId: string, seatNo: number, rateLabel: string, rateAmount: number) {
    // 席衝突検出（H-10）: 同一テーブル・同一席の別アクティブセッションがあれば拒否
    const conflict = activeSessions.find(
      (s) =>
        s.id !== session.id &&
        s.currentTableId === tableId &&
        s.currentSeatNo === seatNo
    );
    if (conflict) {
      const conflictName = getPlayerById(state, conflict.playerId)?.screenName ?? "-";
      toast(`席#${seatNo} は既に ${conflictName} が使用中です`, "danger");
      return;
    }
    appendEvent(session.id, {
      eventType: "transfer",
      tableId,
      rateLabel,
      rateAmountMinor: rateAmount,
      currencyCode: session.currentCurrencyCode,
      seatNo,
    });
    setState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) =>
        s.id === session.id
          ? {
              ...s,
              currentTableId: tableId,
              currentSeatNo: seatNo,
              currentRateLabel: rateLabel,
              currentRateAmountMinor: rateAmount,
            }
          : s
      ),
    }));
    toast("テーブル移動を記録しました", "success");
    setTransferOpen(false);
    setPicked(null);
  }

  return (
    <PageContainer>
      <PageHeader title="席ダッシュボード" description="席をタップして操作します" />

      <div className="grid grid-cols-3 gap-2 mb-4">
        <StatCard label="稼働中" value={countActive} tone="info" />
        <StatCard label="休憩中" value={countBreak} tone="warning" />
        <StatCard label="空席" value={emptySeats} tone="neutral" />
      </div>

      <div className="space-y-4">
        {/* テーブルタブ（水平スクロール） */}
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-4 px-4">
          {tables.map((t) => {
            const active = t.id === selectedTableId;
            const count = activeSessions.filter((s) => s.currentTableId === t.id).length;
            return (
              <button
                key={t.id}
                onClick={() => setSelectedTableId(t.id)}
                className={
                  "flex-shrink-0 h-10 px-3 rounded-[2px] border text-[13px] whitespace-nowrap " +
                  (active
                    ? "bg-[#1E2A4A] border-[#3B72E8] text-[#93B5FF] font-bold"
                    : "bg-transparent border-[#2A2E36] text-[#E5E7EB]")
                }
              >
                {t.name}
                <span className="ml-1.5 text-[11px] text-[#6B7280]">{count}/{t.seatCount}</span>
              </button>
            );
          })}
        </div>

        {/* 席グリッド */}
        <Card>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-[16px] font-bold">{tables.find((t) => t.id === selectedTableId)?.name ?? "-"}</h3>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {selectedSeats.map((s) => (
              <SeatCell
                key={s.seatNo}
                info={s}
                onClick={() => setPicked({ tableId: selectedTableId, seatNo: s.seatNo, session: s.session })}
              />
            ))}
          </div>
          <div className="flex items-center gap-3 mt-4 text-[11px] text-[#9CA3AF]">
            <LegendDot className="bg-[#2864f0]" /> アクティブ
            <LegendDot className="bg-[#888888]" /> 休憩中
            <LegendDot className="bg-[#22262E] border border-dashed border-[#374151]" /> 空席
          </div>
        </Card>
      </div>

      {/* 席操作モーダル */}
      <Modal
        open={!!picked}
        onClose={() => setPicked(null)}
        title={picked ? `席 #${picked.seatNo} の操作` : ""}
      >
        {picked?.session ? (
          <div className="space-y-3">
            <div className="p-3 rounded-[2px] bg-[#22262E]">
              <div className="text-[12px] text-[#6B7280]">プレイヤー</div>
              <div className="font-bold">{getPlayerById(state, picked.session.playerId)?.screenName}</div>
              <div className="text-[12px] text-[#9CA3AF] mt-1">
                {picked.session.currentRateLabel} ／ 経過: {formatDuration(Date.now() - new Date(picked.session.startedAt).getTime())}
              </div>
              <div className="text-[11px] text-[#6B7280]">開始 {formatJst(picked.session.startedAt)}</div>
            </div>
            {picked.session.status === "active" ? (
              <Button fullWidth onClick={() => picked?.session && forceBreak(picked.session)}>休憩にする</Button>
            ) : (
              <Button fullWidth onClick={() => picked?.session && forceResume(picked.session)}>復帰させる</Button>
            )}
            <Button fullWidth variant="secondary" onClick={() => setTransferOpen(true)}>テーブル移動</Button>
            <Button fullWidth variant="danger" onClick={() => setEndOpen(true)}>退出（強制終了）</Button>
          </div>
        ) : (
          <p className="text-[14px] text-[#9CA3AF]">
            この席は空席です。通常、プレイヤー自身が着席操作を行います。
          </p>
        )}
      </Modal>

      {/* picked.session をローカル変数に束ねて参照、閉じる途中で null 化しても落ちないように H-5 */}
      {(() => {
        const pickedSession = picked?.session;
        if (!pickedSession) return null;
        return (
          <>
            <TransferModal
              open={transferOpen}
              onClose={() => setTransferOpen(false)}
              session={pickedSession}
              tables={tables}
              onSubmit={(t, s, rl, ra) => transferSession(pickedSession, t, s, rl, ra)}
            />
            <ConfirmModal
              open={endOpen}
              onClose={() => setEndOpen(false)}
              onConfirm={() => forceEnd(pickedSession)}
              title="セッションを強制終了しますか？"
              description={`${getPlayerById(state, pickedSession.playerId)?.screenName} のセッションを終了します。稼働時間は現在までで確定します。`}
              confirmLabel="強制終了"
              confirmVariant="danger"
            />
          </>
        );
      })()}
    </PageContainer>
  );
}

function StatCard({ label, value, tone }: { label: string; value: number; tone: "info" | "warning" | "neutral" }) {
  const color = tone === "info" ? "text-[#93B5FF]" : tone === "warning" ? "text-[#555555]" : "text-[#9CA3AF]";
  return (
    <Card className="!p-3">
      <div className="text-[11px] text-[#6B7280]">{label}</div>
      <div className={"text-[24px] font-bold tabular-nums " + color}>{value}</div>
    </Card>
  );
}

function LegendDot({ className }: { className: string }) {
  return <span className={"inline-block h-3 w-3 rounded-full " + className}></span>;
}

function SeatCell({ info, onClick }: { info: SeatInfo; onClick: () => void }) {
  const base = "aspect-square w-full min-h-[84px] rounded-[2px] flex flex-col items-center justify-center transition-all";
  if (info.status === "active") {
    return (
      <button
        onClick={onClick}
        className={base + " bg-[#2864f0] text-white shadow-[0_2px_8px_rgba(40,100,240,0.25)] hover:brightness-110"}
      >
        <span className="text-[11px] opacity-80">#{info.seatNo}</span>
        <span className="text-[13px] font-bold mt-0.5 text-center px-1 truncate max-w-full">{info.playerName ?? "-"}</span>
        <span className="text-[10px] opacity-80 mt-0.5">アクティブ</span>
      </button>
    );
  }
  if (info.status === "on_break") {
    return (
      <button
        onClick={onClick}
        className={base + " bg-[#888888] text-[#E5E7EB] hover:brightness-105"}
      >
        <span className="text-[11px] opacity-80">#{info.seatNo}</span>
        <span className="text-[13px] font-bold mt-0.5 text-center px-1 truncate max-w-full">{info.playerName ?? "-"}</span>
        <span className="text-[10px] opacity-80 mt-0.5">休憩中</span>
      </button>
    );
  }
  return (
    <button
      onClick={onClick}
      className={base + " bg-[#22262E] text-[#6B7280] border border-dashed border-[#374151] hover:bg-[#2A2E36]"}
    >
      <span className="text-[11px]">#{info.seatNo}</span>
      <span className="text-[10px] mt-1">空席</span>
    </button>
  );
}

function TransferModal({
  open,
  onClose,
  session,
  tables,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  session: Session;
  tables: { id: string; name: string; seatCount: number }[];
  onSubmit: (tableId: string, seatNo: number, rateLabel: string, rateAmount: number) => void;
}) {
  const [tableId, setTableId] = useState(session.currentTableId ?? tables[0]?.id ?? "");
  const [seatNo, setSeatNo] = useState(1);
  const [rateLabel, setRateLabel] = useState(session.currentRateLabel ?? "");
  const [rateAmount, setRateAmount] = useState(session.currentRateAmountMinor ?? 0);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="テーブル移動"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>キャンセル</Button>
          <Button onClick={() => onSubmit(tableId, seatNo, rateLabel, rateAmount)}>移動</Button>
        </>
      }
    >
      <FormRow>
        <FieldLabel required>移動先テーブル</FieldLabel>
        <Select value={tableId} onChange={(e) => setTableId(e.target.value)}>
          {tables.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </Select>
      </FormRow>
      <div className="grid grid-cols-2 gap-3">
        <FormRow>
          <FieldLabel required>席番号</FieldLabel>
          <Input type="number" min={1} max={10} value={seatNo} onChange={(e) => setSeatNo(Number(e.target.value))} />
        </FormRow>
        <FormRow>
          <FieldLabel required>レート名</FieldLabel>
          <Input value={rateLabel} onChange={(e) => setRateLabel(e.target.value)} />
        </FormRow>
      </div>
      <FormRow>
        <FieldLabel required>基準額（最小単位）</FieldLabel>
        <Input type="number" min={0} value={rateAmount} onChange={(e) => setRateAmount(Number(e.target.value))} />
      </FormRow>
    </Modal>
  );
}
