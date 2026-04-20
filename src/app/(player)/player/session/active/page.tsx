"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { nanoid } from "nanoid";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FieldLabel, FormRow, Input, Select } from "@/components/ui/input";
import { StatusTag } from "@/components/ui/status-tag";
import { toast } from "@/components/ui/toaster";
import { ConfirmModal, Modal } from "@/components/ui/modal";
import type { SessionEvent, SessionEventType } from "@/lib/mock-store/types";
import {
  computePlayMinutes,
  formatDuration,
  formatJst,
  formatMinutes,
  getActiveSessionOfPlayer,
  getRoomById,
  getSessionEvents,
  getTableById,
  getTablesInRoom,
} from "@/lib/mock-store/selectors";

export default function ActiveSessionPage() {
  const router = useRouter();
  const { state, setState } = useMockStore();
  const { auth } = state;

  const session = auth.role === "player" ? getActiveSessionOfPlayer(state, auth.playerId) : undefined;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const [transferOpen, setTransferOpen] = useState(false);
  const [seatMoveOpen, setSeatMoveOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);

  if (auth.role !== "player") {
    return <PageContainer><Card>プレイヤーとしてログインしてください。</Card></PageContainer>;
  }

  if (!session) {
    return (
      <PageContainer>
        <Card>
          <p className="mb-3">アクティブなセッションがありません。</p>
          <Link href="/player/session/start"><Button>稼働を開始する</Button></Link>
        </Card>
      </PageContainer>
    );
  }

  const playerId = auth.playerId;
  const room = getRoomById(state, session.roomId);
  const table = getTableById(state, session.currentTableId);
  const events = getSessionEvents(state, session.id);
  const { playMinutes, breakMinutes } = computePlayMinutes(state, session.id);

  // 経過表示は playMinutes のmsベースで加算。events が空の場合はクラッシュしないよう防御。
  const lastEvent = events.length > 0 ? events[events.length - 1] : undefined;
  const displayMs =
    playMinutes * 60000 +
    (session.status === "active" && lastEvent
      ? (now - new Date(lastEvent.occurredAt).getTime()) % 60000
      : 0);

  // eventType を必須にして start が暗黙生成されないように（C-5）。
  function appendEvent(
    eventType: SessionEventType,
    patch: Omit<Partial<SessionEvent>, "eventType"> = {}
  ) {
    const nowIso = new Date().toISOString();
    const id = `se-${nanoid(8)}`;
    setState((prev) => ({
      ...prev,
      sessionEvents: [
        ...prev.sessionEvents,
        {
          id,
          sessionId: session!.id,
          eventType,
          occurredAt: nowIso,
          performedByActorType: "player",
          performedByActorId: playerId,
          ...patch,
        } satisfies SessionEvent,
      ],
    }));
  }

  function onBreak() {
    appendEvent("break");
    setState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) => (s.id === session!.id ? { ...s, status: "on_break" } : s)),
    }));
    toast("休憩を開始しました", "info");
  }

  function onResume() {
    appendEvent("resume");
    setState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) => (s.id === session!.id ? { ...s, status: "active" } : s)),
    }));
    toast("プレイを再開しました", "success");
  }

  function onTransfer(newTableId: string, newRateLabel: string, newRateAmount: number, newSeat: number) {
    appendEvent("transfer", {
      tableId: newTableId,
      rateLabel: newRateLabel,
      rateAmountMinor: newRateAmount,
      currencyCode: session!.currentCurrencyCode,
      seatNo: newSeat,
    });
    setState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) =>
        s.id === session!.id
          ? {
              ...s,
              currentTableId: newTableId,
              currentRateLabel: newRateLabel,
              currentRateAmountMinor: newRateAmount,
              currentSeatNo: newSeat,
            }
          : s
      ),
    }));
    toast("テーブル移動を記録しました", "success");
  }

  function onSeatChange(newSeat: number) {
    appendEvent("seat_change", { seatNo: newSeat });
    setState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) => (s.id === session!.id ? { ...s, currentSeatNo: newSeat } : s)),
    }));
    toast("席を移動しました", "success");
  }

  function onEnd() {
    const nowIso = new Date().toISOString();
    const { playMinutes, breakMinutes } = computePlayMinutes(state, session!.id);
    const grantedPoints = Math.floor(playMinutes / 6);
    appendEvent("end");
    setState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) =>
        s.id === session!.id
          ? {
              ...s,
              status: "completed",
              endedAt: nowIso,
              totalPlayMinutes: playMinutes,
              totalBreakMinutes: breakMinutes,
              endedByActorType: "player",
              endedByActorId: playerId,
            }
          : s
      ),
      players: prev.players.map((p) =>
        p.id === playerId ? { ...p, lastActiveAt: nowIso } : p
      ),
      // ポイント付与（継続付与型、pending。承認時に balanceAfter が正しく計算される）
      ledger: [
        ...prev.ledger,
        {
          id: `le-${nanoid(8)}`,
          playerId,
          entryType: "grant",
          pointsDelta: grantedPoints,
          balanceAfter: 0, // pending 時は未確定、承認時に再計算
          relatedSessionId: session!.id,
          relatedRuleId: "pr-1",
          status: "pending",
          effectiveAt: nowIso,
          createdAt: nowIso,
        },
      ],
    }));
    toast(`稼働を終了しました（${formatMinutes(playMinutes)} / 承認待ち ${grantedPoints}pt）`, "success");
    router.push("/player/session");
  }

  const isBreak = session.status === "on_break";

  return (
    <div className={isBreak ? "bg-[#fff8e6] min-h-screen" : ""}>
      <PageContainer>
        <Card className={"mb-4 " + (isBreak ? "!bg-[#fff3cc]" : "")}>
          <div className="flex items-center justify-between mb-2">
            <div>
              <div className="text-[12px] text-[#8c8989]">現在のステータス</div>
              <div className="mt-1">
                {isBreak ? (
                  <StatusTag tone="warning">休憩中</StatusTag>
                ) : (
                  <StatusTag tone="info">稼働中</StatusTag>
                )}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[12px] text-[#8c8989]">席</div>
              <div className="text-[24px] font-bold tabular-nums">#{session.currentSeatNo}</div>
            </div>
          </div>
          <div className="text-center my-4">
            <div className="text-[12px] text-[#8c8989]">プレイ時間</div>
            <div className="text-[48px] md:text-[56px] font-bold tabular-nums leading-none">
              {formatDuration(displayMs)}
            </div>
            <div className="text-[13px] text-[#595959] mt-2">
              休憩合計 {formatMinutes(breakMinutes)}
            </div>
          </div>
          <div className="text-center">
            <p className="text-[14px] text-[#323232]">
              <strong>{room?.name}</strong> ／ {table?.name} ／ {session.currentRateLabel}
            </p>
            <p className="text-[12px] text-[#8c8989] mt-1">開始: {formatJst(session.startedAt)}</p>
          </div>
        </Card>

        <div className="space-y-3 max-w-[520px] mx-auto mb-8">
          {isBreak ? (
            <Button size="lg" fullWidth onClick={onResume}>プレイを再開する</Button>
          ) : (
            <Button size="lg" variant="primary" fullWidth onClick={onBreak}>
              休憩にする
            </Button>
          )}
          <Button size="md" variant="secondary" fullWidth onClick={() => setSeatMoveOpen(true)} disabled={isBreak}>
            席を移動
          </Button>
          <Button size="md" variant="secondary" fullWidth onClick={() => setTransferOpen(true)} disabled={isBreak}>
            テーブル移動（レート変更）
          </Button>
          <Button size="lg" variant="danger" fullWidth onClick={() => setEndOpen(true)}>
            稼働を終了する
          </Button>
        </div>

        <Card>
          <h3 className="text-[15px] font-bold mb-2">イベント履歴</h3>
          <ul className="text-[13px] divide-y divide-[#e7e7e7]">
            {events.map((e) => (
              <li key={e.id} className="py-2 flex items-center justify-between">
                <span className="tabular-nums text-[#8c8989] w-[140px]">{formatJst(e.occurredAt)}</span>
                <span className="flex-1 text-[#323232]">{labelOf(e.eventType)}</span>
                <span className="text-[#595959] text-right">
                  {e.rateLabel ? `${e.rateLabel} ／ 席#${e.seatNo ?? "-"}` : e.seatNo ? `席#${e.seatNo}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </PageContainer>

      <SeatMoveModal
        open={seatMoveOpen}
        onClose={() => setSeatMoveOpen(false)}
        current={session.currentSeatNo ?? 1}
        onSubmit={(s) => {
          onSeatChange(s);
          setSeatMoveOpen(false);
        }}
      />
      <TransferModal
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        roomId={session.roomId}
        currentTableId={session.currentTableId}
        onSubmit={(t, r, ra, s) => {
          onTransfer(t, r, ra, s);
          setTransferOpen(false);
        }}
      />
      <ConfirmModal
        open={endOpen}
        onClose={() => setEndOpen(false)}
        onConfirm={() => {
          setEndOpen(false);
          onEnd();
        }}
        title="稼働を終了しますか？"
        description={`現時点でプレイ ${formatMinutes(playMinutes)} / 休憩 ${formatMinutes(breakMinutes)} です。終了すると再開できません。`}
        confirmLabel="終了する"
        confirmVariant="danger"
      />
    </div>
  );
}

function labelOf(t: SessionEventType) {
  switch (t) {
    case "start": return "開始";
    case "break": return "休憩";
    case "resume": return "復帰";
    case "seat_change": return "席移動";
    case "transfer": return "テーブル移動";
    case "end": return "終了";
    case "force_end": return "強制終了";
  }
}

function SeatMoveModal({
  open,
  onClose,
  current,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  current: number;
  onSubmit: (seat: number) => void;
}) {
  const [seat, setSeat] = useState(current);
  useEffect(() => setSeat(current), [current, open]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="席を移動"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>キャンセル</Button>
          <Button onClick={() => onSubmit(seat)}>確定</Button>
        </>
      }
    >
      <FormRow>
        <FieldLabel>新しい席番号</FieldLabel>
        <Input type="number" min={1} max={10} value={seat} onChange={(e) => setSeat(Number(e.target.value))} />
      </FormRow>
    </Modal>
  );
}

function TransferModal({
  open,
  onClose,
  roomId,
  currentTableId,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  roomId: string;
  currentTableId?: string;
  onSubmit: (tableId: string, rateLabel: string, rateAmount: number, seat: number) => void;
}) {
  const { state } = useMockStore();
  const tables = useMemo(() => getTablesInRoom(state, roomId), [state, roomId]);
  const [tableId, setTableId] = useState(currentTableId ?? tables[0]?.id ?? "");
  const [rateLabel, setRateLabel] = useState("2/5 NL");
  const [rateAmount, setRateAmount] = useState(500);
  const [seat, setSeat] = useState(1);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="テーブル移動"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>キャンセル</Button>
          <Button onClick={() => onSubmit(tableId, rateLabel, rateAmount, seat)}>確定</Button>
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
          <FieldLabel required>レート名</FieldLabel>
          <Input value={rateLabel} onChange={(e) => setRateLabel(e.target.value)} />
        </FormRow>
        <FormRow>
          <FieldLabel required>基準額（最小単位）</FieldLabel>
          <Input type="number" min={0} value={rateAmount} onChange={(e) => setRateAmount(Number(e.target.value))} />
        </FormRow>
      </div>
      <FormRow>
        <FieldLabel required>席番号</FieldLabel>
        <Input type="number" min={1} max={10} value={seat} onChange={(e) => setSeat(Number(e.target.value))} />
      </FormRow>
    </Modal>
  );
}
