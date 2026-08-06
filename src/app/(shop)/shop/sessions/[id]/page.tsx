"use client";

import Link from "next/link";
import { use, useMemo, useState, useTransition } from "react";
import { nanoid } from "nanoid";
import { updateSessionLog } from "@/lib/actions/sessions";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Alert } from "@/components/ui/alert";
import { ConfirmModal, Modal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import {
  computePlayMinutes,
  formatJst,
  formatMinutes,
  getPlayerById,
  getSessionEvents,
  getTableById,
} from "@/lib/mock-store/selectors";
import { buildSessionEndUpdates } from "@/lib/points/calculate";
import type { SessionEvent, SessionEventType, SessionStatus } from "@/lib/mock-store/types";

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

const eventLabel: Record<SessionEventType, string> = {
  start: "開始",
  break: "休憩",
  resume: "復帰",
  seat_change: "席変更",
  transfer: "テーブル移動",
  end: "終了",
  force_end: "強制終了",
  end_request: "開始・休憩・終了時刻修正依頼",
  end_request_approved: "開始・休憩・終了時刻修正承認",
  seat_conflict_report: "席の重複報告",
};

// ISO → datetime-local の value（"YYYY-MM-DDTHH:mm"）。ローカル時刻ベースで扱う
function isoToLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function localInputToIso(v: string): string {
  // "YYYY-MM-DDTHH:mm" を new Date() で解釈（ローカル扱い）→ ISO
  return new Date(v).toISOString();
}

export default function ShopSessionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { state, setState } = useMockStore();
  const [endOpen, setEndOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<SessionEvent | null>(null);
  const [editValue, setEditValue] = useState("");

  if (state.auth.role !== "shop_staff") return null;
  const roomId = state.auth.roomId;
  const staffId = state.auth.staffId;

  const session = state.sessions.find((s) => s.id === id);

  // ログ編集用ステート
  const [logEditOpen, setLogEditOpen] = useState(false);
  const [startedAtInput, setStartedAtInput] = useState(session ? isoToLocalInput(session.startedAt) : "");
  const [endedAtInput, setEndedAtInput] = useState(session?.endedAt ? isoToLocalInput(session.endedAt) : "");
  const [rateLabelInput, setRateLabelInput] = useState(session?.currentRateLabel ?? "");
  const [rateAmountInput, setRateAmountInput] = useState(session?.currentRateAmountMinor ?? 0);
  const [currencyCodeInput, setCurrencyCodeInput] = useState(session?.currentCurrencyCode ?? "PHP");
  const [playMinInput, setPlayMinInput] = useState(session?.totalPlayMinutes ?? 0);
  const [breakMinInput, setBreakMinInput] = useState(session?.totalBreakMinutes ?? 0);
  const [isPending, startTransition] = useTransition();

  const openLogEdit = () => {
    if (!session) return;
    setStartedAtInput(isoToLocalInput(session.startedAt));
    setEndedAtInput(session.endedAt ? isoToLocalInput(session.endedAt) : "");
    setRateLabelInput(session.currentRateLabel ?? "");
    setRateAmountInput(session.currentRateAmountMinor ?? 0);
    setCurrencyCodeInput(session.currentCurrencyCode ?? "PHP");
    setPlayMinInput(session.totalPlayMinutes ?? 0);
    setBreakMinInput(session.totalBreakMinutes ?? 0);
    setLogEditOpen(true);
  };
  const events = useMemo(() => getSessionEvents(state, id), [state, id]);

  if (!session) {
    return (
      <PageContainer>
        <PageHeader title="セッション詳細" />
        <Alert tone="warning" title="セッションが見つかりません">
          ID: {id} のセッションは存在しません。
        </Alert>
        <div className="mt-4">
          <Link href="/shop/sessions">
            <Button variant="secondary">一覧に戻る</Button>
          </Link>
        </div>
      </PageContainer>
    );
  }

  if (session.roomId !== roomId) {
    return (
      <PageContainer>
        <PageHeader title="セッション詳細" />
        <Alert tone="danger" title="アクセス権がありません">
          このセッションは自店舗のものではありません。
        </Alert>
      </PageContainer>
    );
  }

  const player = getPlayerById(state, session.playerId);
  const isActiveLike = session.status === "active" || session.status === "on_break";
  let playMin = session.totalPlayMinutes ?? 0;
  let breakMin = session.totalBreakMinutes ?? 0;
  if (isActiveLike) {
    const computed = computePlayMinutes(state, session.id);
    playMin = computed.playMinutes;
    breakMin = computed.breakMinutes;
  }

  function forceEnd() {
    const now = new Date().toISOString();

    const preCalc = buildSessionEndUpdates(state, {
      playerId: session!.playerId,
      sessionId: session!.id,
      now,
    });

    setState((prev) => {
      const { playMinutes, breakMinutes } = computePlayMinutes(prev, session!.id);
      const { newLedger, newAllocations } = buildSessionEndUpdates(prev, {
        playerId: session!.playerId,
        sessionId: session!.id,
        now,
      });

      return {
        ...prev,
        sessionEvents: [
          ...prev.sessionEvents,
          {
            id: `se-${nanoid(8)}`,
            sessionId: session!.id,
            eventType: "force_end",
            occurredAt: now,
            performedByActorType: "shop_staff",
            performedByActorId: staffId,
          },
        ],
        sessions: prev.sessions.map((s) =>
          s.id === session!.id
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
        ledger: newLedger,
        unapprovedPointAllocations: newAllocations,
      };
    });

    const r = preCalc.result;
    const grantedPoints = r.regularGrant?.points ?? 0;
    const missionInfo = r.missionConsumptions.length > 0
      ? `ミッション${r.totalMissionMinutes}分消化 / `
      : "";
    toast(
      "セッションを強制終了しました" +
        `（${missionInfo}${grantedPoints > 0 ? `承認待ち ${grantedPoints}pt` : "ポイント対象なし"}）`,
      "warning"
    );
    setEndOpen(false);
  }

  const handleSaveLog = () => {
    if (!session) return;
    const startIso = localInputToIso(startedAtInput);
    const endIso = endedAtInput ? localInputToIso(endedAtInput) : new Date().toISOString();

    startTransition(async () => {
      const res = await updateSessionLog({
        sessionId: session.id,
        startedAt: startIso,
        endedAt: endIso,
        rateLabel: rateLabelInput,
        rateAmountMinor: rateAmountInput,
        currencyCode: currencyCodeInput,
        totalPlayMinutes: playMinInput,
        totalBreakMinutes: breakMinInput,
      });

      if (res.success) {
        // モックストアの同期
        setState((prev) => {
          const previousPlayMinutes = session.totalPlayMinutes ?? 0;
          const revertedAllocations = prev.unapprovedPointAllocations.map((a) => {
            if (a.playerId === session.playerId && (a.status === "active" || a.status === "completed")) {
              const elapsedHours = previousPlayMinutes / 60;
              return {
                ...a,
                completedHours: Math.max(0, a.completedHours - elapsedHours),
                status: "active" as const,
              };
            }
            return a;
          });

          const clearedLedger = prev.ledger.filter((e) => e.relatedSessionId !== session.id);

          const updatedSessions = prev.sessions.map((s) =>
            s.id === session.id
              ? {
                  ...s,
                  startedAt: startIso,
                  endedAt: endIso,
                  currentRateLabel: rateLabelInput,
                  currentRateAmountMinor: rateAmountInput,
                  currentCurrencyCode: currencyCodeInput,
                  totalPlayMinutes: playMinInput,
                  totalBreakMinutes: breakMinInput,
                }
              : s
          );

          const newEvent = {
            id: `se-${nanoid(8)}`,
            sessionId: session.id,
            eventType: "seat_change" as const,
            occurredAt: new Date().toISOString(),
            performedByActorType: "shop_staff" as const,
            performedByActorId: staffId,
            note: `セッションログ編集 (稼働:${playMinInput}分, レート:${rateLabelInput})`,
          };

          const tempState = {
            ...prev,
            sessions: updatedSessions,
            unapprovedPointAllocations: revertedAllocations,
            ledger: clearedLedger,
          };

          const { newLedger, newAllocations } = buildSessionEndUpdates(tempState, {
            playerId: session.playerId,
            sessionId: session.id,
            now: new Date().toISOString(),
          });

          return {
            ...prev,
            sessions: updatedSessions,
            sessionEvents: [...prev.sessionEvents, newEvent],
            ledger: newLedger,
            unapprovedPointAllocations: newAllocations,
          };
        });

        toast("セッション情報を更新し、ポイントを再計算しました", "success");
        setLogEditOpen(false);
      } else {
        alert(res.error || "更新に失敗しました");
      }
    });
  };

  function openEdit(ev: SessionEvent) {
    setEditTarget(ev);
    setEditValue(isoToLocalInput(ev.occurredAt));
  }

  function saveEdit() {
    if (!editTarget) return;
    let nextIso: string;
    try {
      nextIso = localInputToIso(editValue);
      if (isNaN(new Date(nextIso).getTime())) throw new Error("invalid date");
    } catch {
      toast("時刻の指定が不正です", "danger");
      return;
    }
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      sessionEvents: prev.sessionEvents.map((e) =>
        e.id === editTarget.id
          ? {
              ...e,
              occurredAt: nextIso,
              editedByActorType: "shop_staff",
              editedByActorId: staffId,
              editedAt: now,
            }
          : e
      ),
    }));
    toast("イベント時刻を更新しました", "success");
    setEditTarget(null);
  }

  return (
    <PageContainer>
      <PageHeader
        title="セッション詳細"
        description={`ID: ${session.id}`}
        actions={
          <div className="flex gap-2">
            <Link href="/shop/sessions">
              <Button variant="ghost" size="sm">一覧へ戻る</Button>
            </Link>
            {isActiveLike ? (
              <Button variant="danger" size="sm" onClick={() => setEndOpen(true)}>
                強制終了
              </Button>
            ) : (
              <Button size="sm" onClick={openLogEdit}>
                ログ編集
              </Button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
        <Card className="!p-3">
          <div className="text-[11px] text-[#6B7280]">プレイヤー</div>
          <div className="font-bold text-[16px]">{player?.screenName ?? "-"}</div>
          <div className="text-[12px] text-[#6B7280]">{player?.realNameAlpha ?? ""}</div>
        </Card>
        <Card className="!p-3">
          <div className="text-[11px] text-[#6B7280]">ステータス</div>
          <div className="mt-1">
            <StatusTag tone={statusTone[session.status]}>{statusLabel[session.status]}</StatusTag>
          </div>
          <div className="text-[12px] text-[#9CA3AF] mt-2">
            開始: {formatJst(session.startedAt)}
          </div>
          {session.endedAt && (
            <div className="text-[12px] text-[#9CA3AF]">
              終了: {formatJst(session.endedAt)}
            </div>
          )}
        </Card>
        <Card className="!p-3">
          <div className="text-[11px] text-[#6B7280]">合計時間</div>
          <div className="font-bold text-[16px] tabular-nums">
            稼働 {formatMinutes(playMin)} / 休憩 {formatMinutes(breakMin)}
          </div>
          <div className="text-[12px] text-[#9CA3AF] mt-1">
            レート: {session.currentRateLabel ?? "-"}
          </div>
        </Card>
      </div>

      <Card>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[16px] font-bold">タイムライン</h3>
          <div className="text-[12px] text-[#6B7280]">行の「時刻編集」で記録時刻を修正できます</div>
        </div>
        <ol className="relative border-l-2 border-[#2A2E36] pl-4 space-y-4">
          {events.length === 0 && (
            <li className="text-[14px] text-[#6B7280]">イベントはまだありません</li>
          )}
          {events.map((ev) => {
            const table = ev.tableId ? getTableById(state, ev.tableId) : undefined;
            return (
              <li key={ev.id} className="relative">
                <span className="absolute -left-[22px] top-1 h-3 w-3 rounded-full bg-[#2864f0] border-2 border-white shadow" />
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[#E5E7EB]">{eventLabel[ev.eventType]}</span>
                      <span className="text-[12px] text-[#6B7280]">{formatJst(ev.occurredAt)}</span>
                    </div>
                    <div className="text-[12px] text-[#9CA3AF] mt-0.5">
                      {table && <>卓: {table.name} </>}
                      {ev.seatNo !== undefined && <>／ 席#{ev.seatNo} </>}
                      {ev.rateLabel && <>／ {ev.rateLabel} </>}
                      {ev.note && <>／ 備考: {ev.note}</>}
                    </div>
                    {ev.editedAt && (
                      <div className="text-[11px] text-[#555555] mt-0.5">
                        編集済み（{formatJst(ev.editedAt)}）
                      </div>
                    )}
                  </div>
                  <div>
                    <Button size="sm" variant="ghost" onClick={() => openEdit(ev)}>
                      時刻編集
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </Card>

      <ConfirmModal
        open={endOpen}
        onClose={() => setEndOpen(false)}
        onConfirm={forceEnd}
        title="セッションを強制終了しますか？"
        description="強制終了は取り消せません。稼働時間は現在時刻で確定します。"
        confirmLabel="強制終了"
        confirmVariant="danger"
      />

      <Modal
        open={editTarget !== null}
        onClose={() => setEditTarget(null)}
        title="イベント時刻を編集"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditTarget(null)}>キャンセル</Button>
            <Button onClick={saveEdit}>保存</Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel required>発生時刻</FieldLabel>
          <Input
            type="datetime-local"
            value={editValue}
            onChange={(e) => setEditValue(e.target.value)}
          />
        </FormRow>
        {editTarget && (
          <div className="text-[12px] text-[#6B7280]">
            対象: {eventLabel[editTarget.eventType]} / 元: {formatJst(editTarget.occurredAt)}
          </div>
        )}
      </Modal>

      {/* ─── セッションログ編集モーダル ────────────────────────────────── */}
      <Modal
        open={logEditOpen}
        onClose={() => setLogEditOpen(false)}
        title="セッションログを編集"
        footer={
          <>
            <Button variant="ghost" onClick={() => setLogEditOpen(false)}>キャンセル</Button>
            <Button onClick={handleSaveLog} disabled={isPending}>
              {isPending ? "保存中..." : "保存（再計算）"}
            </Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel required>開始日時</FieldLabel>
          <Input
            type="datetime-local"
            value={startedAtInput}
            onChange={(e) => setStartedAtInput(e.target.value)}
            disabled={isPending}
          />
        </FormRow>
        <FormRow>
          <FieldLabel required>終了日時</FieldLabel>
          <Input
            type="datetime-local"
            value={endedAtInput}
            onChange={(e) => setEndedAtInput(e.target.value)}
            disabled={isPending}
          />
        </FormRow>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormRow>
            <FieldLabel required>稼働時間 (分)</FieldLabel>
            <Input
              type="number"
              min={0}
              value={playMinInput}
              onChange={(e) => setPlayMinInput(Number(e.target.value))}
              disabled={isPending}
            />
          </FormRow>
          <FormRow>
            <FieldLabel required>休憩時間 (分)</FieldLabel>
            <Input
              type="number"
              min={0}
              value={breakMinInput}
              onChange={(e) => setBreakMinInput(Number(e.target.value))}
              disabled={isPending}
            />
          </FormRow>
        </div>
        <FormRow>
          <FieldLabel required>レート名</FieldLabel>
          <Input
            value={rateLabelInput}
            onChange={(e) => setRateLabelInput(e.target.value)}
            disabled={isPending}
          />
        </FormRow>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormRow>
            <FieldLabel required>基準額（最小単位）</FieldLabel>
            <Input
              type="number"
              min={0}
              value={rateAmountInput}
              onChange={(e) => setRateAmountInput(Number(e.target.value))}
              disabled={isPending}
            />
          </FormRow>
          <FormRow>
            <FieldLabel required>通貨コード</FieldLabel>
            <Input
              maxLength={3}
              value={currencyCodeInput}
              onChange={(e) => setCurrencyCodeInput(e.target.value.toUpperCase())}
              disabled={isPending}
            />
          </FormRow>
        </div>
      </Modal>
    </PageContainer>
  );
}
