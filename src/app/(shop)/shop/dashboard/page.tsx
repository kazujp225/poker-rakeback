"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useSession } from "next-auth/react";
import {
  getRoomFloorStatus,
  staffForceBreak,
  staffForceResume,
  staffForceEnd,
  staffTransferSeat,
  addSeatToTable,
  removeSeatFromTable,
  type FloorTable,
  type FloorSession,
} from "@/lib/actions/sessions";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Modal, ConfirmModal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Input, Select } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { SeatMap } from "@/components/ui/seat-map";
import { useI18n } from "@/lib/i18n";

// ─── 型 ─────────────────────────────────────────────────────────────────────

type Picked = {
  tableId: string;
  seatNo: number;
  session?: FloorSession;
};


// ─── ヘルパー ─────────────────────────────────────────────────────────────────

function formatDuration(ms: number, hourLabel: string, minuteLabel: string): string {
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  if (h > 0) return `${h}${hourLabel}${m}${minuteLabel}`;
  return `${m}${minuteLabel}`;
}

// ─── StatCard ────────────────────────────────────────────────────────────────

function StatCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "info" | "warning" | "neutral";
}) {
  const color =
    tone === "info"
      ? "text-[color:var(--info-ink)]"
      : tone === "warning"
      ? "text-[color:var(--tone-warning-ink)]"
      : "text-[color:var(--ink-3)]";
  return (
    <Card className="border-[color:var(--line)] bg-[color:var(--surface-1)] !p-4 sm:!p-5">
      <div className="text-[13px] font-medium text-[color:var(--ink-3)]">{label}</div>
      <div className={`mt-1 text-[28px] font-bold tabular-nums lg:text-[32px] ${color}`}>{value}</div>
    </Card>
  );
}

// ─── TransferModal ───────────────────────────────────────────────────────────

function TransferModal({
  open,
  onClose,
  session,
  tables,
  onSubmit,
  isPending,
}: {
  open: boolean;
  onClose: () => void;
  session: FloorSession;
  tables: FloorTable[];
  onSubmit: (
    tableId: string,
    seatNo: number,
  ) => void;
  isPending: boolean;
}) {
  const { t } = useI18n();
  const [tableId, setTableId] = useState(session.currentTableId ?? tables[0]?.id ?? "");
  const [seatNo, setSeatNo] = useState(session.currentSeatNo ?? 1);
  const selectedTable = tables.find((table) => table.id === tableId);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("table_move")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>{t("cancel")}</Button>
          <Button
            onClick={() => {
              onSubmit(tableId, seatNo);
            }}
            disabled={isPending || !tableId || !selectedTable?.rateLabel || seatNo < 1}
          >
            {isPending ? t("moving") : t("move")}
          </Button>
        </>
      }
    >
      <FormRow>
        <FieldLabel required>{t("destination_table")}</FieldLabel>
        <Select value={tableId} onChange={(e) => setTableId(e.target.value)}>
          {tables.map((t) => (
            <option key={t.id} value={t.id} disabled={!t.rateLabel}>{t.name}</option>
          ))}
        </Select>
      </FormRow>
      <FormRow>
        <FieldLabel required>{t("seat_number")}</FieldLabel>
        <Input
          type="number"
          min={1}
          max={tables.find((t) => t.id === tableId)?.seatCount ?? 10}
          value={seatNo}
          onChange={(e) => setSeatNo(Number(e.target.value))}
        />
      </FormRow>
    </Modal>
  );
}

// ─── メインページ ─────────────────────────────────────────────────────────────

export default function ShopDashboardPage() {
  const { data: sessionData, status } = useSession();
  const { t } = useI18n();
  const [tables, setTables] = useState<FloorTable[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selectedTableId, setSelectedTableId] = useState<string>("");
  const [picked, setPicked] = useState<Picked | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const [addSeatOpen, setAddSeatOpen] = useState(false);
  const [removeSeatOpen, setRemoveSeatOpen] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [tablesOwner, setTablesOwner] = useState("");
  const [floorFailure, setFloorFailure] = useState<{ owner: string; message: string } | null>(null);
  const [isPending, startTransition] = useTransition();
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // 座席表の世代。操作・再取得のたびに進め、開始後に世代が進んだポーリング結果は捨てる。
  const floorGenerationRef = useRef(0);
  const actionPendingRef = useRef(false);

  const roomId = sessionData?.user?.scopeId ?? "";
  const floorOwner = status === "authenticated" && sessionData?.user?.role === "shop_staff"
    ? `${sessionData.user.id}:${roomId}` : "";
  const currentFloorOwner = useRef(floorOwner);
  currentFloorOwner.current = floorOwner;

  // 1秒ごとに「現在時刻」を更新して稼働時間をリアルタイム計算
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // selectedTableId を依存に持つとテーブルを選び直すたびにポーリングタイマーが
  // 再生成され、自動更新が実質起きなくなる。初期選択は別 effect に切り出す。
  const fetchFloor = useCallback(async (): Promise<boolean> => {
    if (!roomId || !floorOwner || currentFloorOwner.current !== floorOwner) return false;
    const generation = ++floorGenerationRef.current;
    const isCurrent = () => currentFloorOwner.current === floorOwner && generation === floorGenerationRef.current;
    try {
      const response = await fetch("/api/shop/floor-status", { cache: "no-store" });
      if (!response.ok) throw new Error("座席状況を取得できませんでした");
      const { tables: data } = await response.json() as { tables: Awaited<ReturnType<typeof getRoomFloorStatus>> };
      if (!isCurrent()) return false;
      setTables(data);
      setTablesOwner(floorOwner);
      setFloorFailure(null);
      return true;
    } catch {
      if (isCurrent()) setFloorFailure({ owner: floorOwner, message: "座席状況を取得できませんでした。再取得してください。" });
      return false;
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [roomId, floorOwner]);

  useEffect(() => {
    if (!selectedTableId && tables.length > 0) setSelectedTableId(tables[0].id);
  }, [tables, selectedTableId]);

  async function refreshFloor() {
    setRefreshing(true);
    const refreshed = await fetchFloor();
    setRefreshing(false);
    toast(
      refreshed ? "最新の座席状況に更新しました" : "座席状況を更新できませんでした",
      refreshed ? "success" : "danger",
    );
  }

  // 初回フェッチ
  useEffect(() => {
    setTables([]);
    setTablesOwner("");
    setFloorFailure(null);
    setSelectedTableId("");
    setPicked(null);
    setTransferOpen(false);
    setEndOpen(false);
    setAddSeatOpen(false);
    setRemoveSeatOpen(false);
    setLoading(Boolean(floorOwner));
    if (floorOwner) void fetchFloor();
    return () => { floorGenerationRef.current += 1; };
  }, [floorOwner, fetchFloor]);

  // 30秒ポーリング。Server Action はクライアントで直列実行され、実行中のポーリングが
  // 操作ボタンの送信を待たせるため、取得は共通の GET 経路を使う。非表示タブでは止める。
  useEffect(() => {
    if (!roomId || !floorOwner) return;
    const poll = async () => {
      if (document.hidden || actionPendingRef.current) return;
      await fetchFloor();
    };
    pollRef.current = setInterval(poll, 30000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [roomId, floorOwner, fetchFloor]);

  // ─── 操作ハンドラ ──────────────────────────────────────────────────────────

  async function handleAction(action: () => Promise<{ success: boolean; error?: string }>) {
    actionPendingRef.current = true;
    floorGenerationRef.current += 1;
    startTransition(async () => {
      try {
        const result = await action();
        floorGenerationRef.current += 1;
        if (result.success) {
          await fetchFloor();
          setPicked(null);
          setTransferOpen(false);
          setEndOpen(false);
        } else {
          toast(result.error ?? t("operation_failed"), "danger");
        }
      } finally {
        actionPendingRef.current = false;
      }
    });
  }

  function handleAddSeat() {
    if (!selectedTable) return;
    startTransition(async () => {
      const result = await addSeatToTable(selectedTable.id);
      if (result.success) {
        toast(`席 #${result.data.seatCount} を追加しました`, "success");
        setAddSeatOpen(false);
        await fetchFloor();
      } else {
        toast(result.error, "danger");
      }
    });
  }

  function handleRemoveSeat() {
    if (!selectedTable) return;
    startTransition(async () => {
      const result = await removeSeatFromTable(selectedTable.id);
      if (result.success) {
        toast(`席数を${result.data.seatCount}席に変更しました`, "success");
        setRemoveSeatOpen(false);
        await fetchFloor();
      } else {
        toast(result.error, "danger");
      }
    });
  }

  // ─── 計算 ──────────────────────────────────────────────────────────────────

  const allSessions = tables.flatMap((t) => t.sessions);
  const countActive = allSessions.filter((s) => s.status === "active").length;
  const countBreak = allSessions.filter((s) => s.status === "on_break").length;
  const totalSeats = tables.reduce((sum, t) => sum + t.seatCount, 0);
  const emptySeats = Math.max(0, totalSeats - allSessions.length);

  const selectedTable = tables.find((t) => t.id === selectedTableId);
  const lastSeatNo = selectedTable?.seatCount ?? 0;
  const isLastSeatOccupied = !!selectedTable?.sessions.some(
    (s) => s.currentSeatNo === lastSeatNo,
  );
  const selectedSeats = selectedTable
    ? Array.from({ length: selectedTable.seatCount }, (_, i) => {
        const n = i + 1;
        const ses = selectedTable.sessions.find((s) => s.currentSeatNo === n);
        return {
          seatNo: n,
          status: ses ? ses.status : ("empty" as const),
          playerName: ses?.playerName,
        };
      })
    : [];

  // ─── ログイン確認 ──────────────────────────────────────────────────────────

  const currentFailure = floorFailure?.owner === floorOwner ? floorFailure.message : "";
  if (status === "loading" || loading || (floorOwner && tablesOwner !== floorOwner && !currentFailure)) {
    return (
      <PageContainer>
        <p className="text-[13px] text-[color:var(--ink-4)] py-8 text-center">{t("loading")}</p>
      </PageContainer>
    );
  }

  if (!roomId || sessionData?.user?.role !== "shop_staff") {
    return (
      <PageContainer>
        <p className="text-[13px] text-[color:var(--ink-4)] py-8 text-center">
          {t("shop_login_required")}
        </p>
      </PageContainer>
    );
  }

  if (tablesOwner !== floorOwner) {
    return <PageContainer><p role="alert" className="mb-4 text-[13px]">{currentFailure}</p>
      <Button type="button" onClick={() => void fetchFloor()}>再取得</Button></PageContainer>;
  }

  // ─── pickedSession を安全に束ねる ──────────────────────────────────────────

  const pickedSession = picked?.session;

  return (
    <PageContainer>
      <div className="mb-6 flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <PageHeader title={t("floor_title")} description={t("floor_desc")} />
        <button
          type="button"
          onClick={() => void refreshFloor()}
          disabled={refreshing || isPending}
          aria-busy={refreshing}
          className="min-h-11 w-full shrink-0 rounded-[3px] border border-[#3A404A] px-4 text-[14px] font-bold text-[color:var(--ink-2)] transition-colors hover:border-[color:var(--ink-4)] hover:bg-[color:var(--surface-1)] hover:text-[color:var(--ink)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          aria-live="polite"
        >
          ↻ {refreshing ? "更新中..." : t("refresh")}
        </button>
      </div>

      {/* サマリカード */}
      <div className="mb-5 grid grid-cols-3 gap-2 sm:gap-3 lg:gap-4">
        <StatCard label={t("active_status")} value={countActive} tone="info" />
        <StatCard label={t("break_status")} value={countBreak} tone="warning" />
        <StatCard label={t("empty_seat")} value={emptySeats} tone="neutral" />
      </div>

      <div className="space-y-5">
        {/* テーブルタブ */}
        <div className="article-chip-scroller -mx-4 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:flex-wrap sm:px-0" role="tablist" aria-label="テーブル選択">
          {tables.map((t) => {
            const active = t.id === selectedTableId;
            const count = t.sessions.length;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedTableId(t.id)}
                className={
                  "h-11 flex-shrink-0 whitespace-nowrap rounded-[3px] border px-4 text-[14px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B72E8] " +
                  (active
                    ? "bg-[color:var(--tone-info-bg)] border-[#3B72E8] text-[color:var(--info-ink)] font-bold"
                    : "bg-transparent border-[color:var(--line)] text-[color:var(--ink-1)]")
                }
              >
                {t.name}
                <span className="ml-1.5 text-[11px] text-[color:var(--ink-4)]">
                  {count}/{t.seatCount}
                </span>
              </button>
            );
          })}
        </div>

        {selectedTable ? (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.65fr)] lg:items-start">
            {/* 座席マップ */}
            <Card className="border-[color:var(--line)] bg-[color:var(--surface-1)] !p-4 sm:!p-6">
              <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h2 className="text-[20px] font-bold text-[color:var(--ink-1)]">{selectedTable.name}</h2>
                  <p className="mt-1 text-[12px] font-bold text-[color:var(--info-ink)]">
                    {selectedTable.rateLabel ?? "レート未設定"}
                  </p>
                  <p className="mt-1 text-[13px] text-[color:var(--ink-3)]">
                    {selectedTable.sessions.length}/{selectedTable.seatCount} {t("seated")}・席を選択して操作
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="min-h-11"
                    onClick={() => setAddSeatOpen(true)}
                    disabled={selectedTable.seatCount >= 20}
                  >
                    ＋ 席を追加
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="min-h-11"
                    onClick={() => setRemoveSeatOpen(true)}
                    disabled={selectedTable.seatCount <= 2 || isLastSeatOccupied}
                    title={
                      isLastSeatOccupied
                        ? `席 #${lastSeatNo} は使用中のため減らせません`
                        : undefined
                    }
                  >
                    − 席を減らす
                  </Button>
                </div>
              </div>
              <SeatMap
                seatCount={selectedTable.seatCount}
                seats={selectedSeats}
                breakLabel={t("break")}
                allowOccupied
                maxWidth={640}
                onSelect={(seatNo) => {
                  const ses = selectedTable.sessions.find((s) => s.currentSeatNo === seatNo);
                  setPicked({ tableId: selectedTableId, seatNo, session: ses });
                }}
              />
            </Card>

            {/* アクティブセッション一覧（テキスト） */}
            <Card className="border-[color:var(--line)] bg-[color:var(--surface-1)] !p-4 sm:!p-5">
              <div className="mb-4">
                <h2 className="text-[16px] font-bold text-[color:var(--ink-1)]">{t("seated_players")}</h2>
                <p className="mt-1 text-[12px] text-[color:var(--ink-3)]">プレイヤーを選択して席操作を開きます</p>
              </div>
              {selectedTable.sessions.length > 0 ? (
                <div className="space-y-2">
                  {[...selectedTable.sessions]
                    .sort((a, b) => (a.currentSeatNo ?? 0) - (b.currentSeatNo ?? 0))
                    .map((s) => {
                      const elapsed = now - new Date(s.startedAt).getTime();
                      return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setPicked({ tableId: selectedTableId, seatNo: s.currentSeatNo ?? 0, session: s })}
                      className="flex min-h-14 w-full items-center gap-3 rounded-[3px] border border-[color:var(--line)] p-3 text-left transition-colors hover:border-[#3B72E8] hover:bg-[color:var(--surface-1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B72E8]"
                    >
                      <div
                        className="flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-[12px] font-bold"
                        style={{
                          background: s.status === "active" ? "rgba(59,130,246,0.2)" : "rgba(var(--overlay-rgb),0.05)",
                          color: s.status === "active" ? "var(--info-ink)" : "var(--ink-4)",
                        }}
                      >
                        {s.currentSeatNo}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="truncate text-[14px] font-bold text-[color:var(--ink-1)]">{s.playerName}</div>
                        <div className="mt-0.5 text-[12px] text-[color:var(--ink-3)]">
                          {s.currentRateLabel} · {formatDuration(elapsed, t("hours"), t("minutes"))}
                        </div>
                      </div>
                      <div>
                        {s.seatConflictReportedAt ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#7C2D12] text-[#FDBA74]">
                            重複報告
                          </span>
                        ) : s.status === "active" ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[color:var(--tone-info-bg)] text-[color:var(--info-ink)]">
                            {t("active_status")}
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#2A2010] text-[#FDE68A]">
                            {t("break_status")}
                          </span>
                        )}
                      </div>
                    </button>
                      );
                    })}
                </div>
              ) : (
                <div className="flex min-h-40 items-center justify-center rounded-[3px] border border-dashed border-[#343A43] px-6 text-center">
                  <p className="text-[14px] leading-6 text-[color:var(--ink-3)]">このテーブルに着席中のプレイヤーはいません。</p>
                </div>
              )}
            </Card>
          </div>
        ) : (
          <Card className="border-[color:var(--line)] bg-[color:var(--surface-1)] !p-8 text-center">
            <p className="text-[14px] text-[color:var(--ink-3)]">表示できるテーブルがありません。</p>
          </Card>
        )}
      </div>

      {/* ─── 席操作モーダル ─────────────────────────────────────────── */}
      <Modal
        open={addSeatOpen}
        onClose={() => {
          if (!isPending) setAddSeatOpen(false);
        }}
        title="席を追加する"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setAddSeatOpen(false)}
              disabled={isPending}
            >
              キャンセル
            </Button>
            <Button
              onClick={handleAddSeat}
              disabled={
                isPending ||
                !selectedTable ||
                selectedTable.seatCount >= 20
              }
            >
              {isPending ? "追加中..." : "1席追加する"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="font-bold text-[color:var(--ink-1)]">
            {selectedTable?.name ?? "選択中のテーブル"}
          </p>
          <p>
            現在の{selectedTable?.seatCount ?? 0}席に、新しい席
            #{(selectedTable?.seatCount ?? 0) + 1}を追加します。
          </p>
          <p className="text-[11px] text-[color:var(--ink-4)]">
            座席マップとプレイヤーの稼働開始画面にすぐ反映されます。最大20席まで追加できます。
          </p>
        </div>
      </Modal>

      <Modal
        open={removeSeatOpen}
        onClose={() => {
          if (!isPending) setRemoveSeatOpen(false);
        }}
        title="席を減らす"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setRemoveSeatOpen(false)}
              disabled={isPending}
            >
              キャンセル
            </Button>
            <Button
              variant="danger"
              onClick={handleRemoveSeat}
              disabled={
                isPending ||
                !selectedTable ||
                selectedTable.seatCount <= 2 ||
                isLastSeatOccupied
              }
            >
              {isPending ? "削減中..." : "1席減らす"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="font-bold text-[color:var(--ink-1)]">
            {selectedTable?.name ?? "選択中のテーブル"}
          </p>
          <p>
            最後の席 #{selectedTable?.seatCount ?? 0} を削除し、
            席数を{Math.max(0, (selectedTable?.seatCount ?? 0) - 1)}席に変更します。
          </p>
          <p className="text-[11px] text-[color:var(--ink-4)]">
            最後の席にプレイヤーがいる場合は削減できません。必要な場合は先に席移動または退出処理を行ってください。
          </p>
        </div>
      </Modal>

      {/* ─── 席操作モーダル ─────────────────────────────────────────── */}
      <Modal
        open={!!picked}
        onClose={() => setPicked(null)}
        title={picked ? `${t("seat")} #${picked.seatNo} ${t("operation")}` : ""}
      >
        {picked?.session ? (
          <div className="space-y-3">
            {/* プレイヤー情報カード */}
            <div className="p-3 rounded-[2px] bg-[color:var(--surface-4)]">
              <div className="text-[12px] text-[color:var(--ink-4)]">{t("player")}</div>
              <div className="font-bold">{picked.session.playerName}</div>
              <div className="text-[11px] text-[color:var(--ink-3)] mt-0.5">{picked.session.playerRealName}</div>
              <div className="text-[12px] text-[color:var(--ink-3)] mt-2">
                {picked.session.currentRateLabel} ／ {t("elapsed")}: {" "}
                {formatDuration(now - new Date(picked.session.startedAt).getTime(), t("hours"), t("minutes"))}
              </div>
              <div className="mt-1">
                {picked.session.status === "active" ? (
                  <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-[color:var(--tone-info-bg)] text-[color:var(--info-ink)]">
                    {t("active_status")}
                  </span>
                ) : (
                  <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#2A2010] text-[#FDE68A]">
                    {t("break_status")}
                  </span>
                )}
              </div>
            </div>

            {/* アンケート結果（好み・プレイ傾向） */}
            <div className="p-3 rounded-[4px] bg-[#161B22] border border-[color:var(--line)] text-xs space-y-2">
              <div className="font-bold text-[color:var(--accent-ink)] flex items-center gap-1">
                <span>📋 プレイヤー回答の傾向・お好み</span>
              </div>
              <div className="space-y-1.5 text-[11px]">
                <div className="flex justify-between items-center gap-2">
                  <span className="text-[color:var(--ink-3)] shrink-0">よく参加するバイイン:</span>
                  {picked.session.favoriteBuyinRanges.length > 0 ? (
                    <span className="font-bold text-[color:var(--accent-ink)] bg-yellow-500/10 px-2 py-0.5 rounded text-right">
                      {picked.session.favoriteBuyinRanges.join(", ")}
                    </span>
                  ) : (
                    <span className="text-[color:var(--ink-4)]">未回答</span>
                  )}
                </div>
                <div className="flex justify-between items-center gap-2">
                  <span className="text-[color:var(--ink-3)] shrink-0">よく行く地域:</span>
                  {picked.session.frequentRegions.length > 0 ? (
                    <span className="font-bold text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded text-right">
                      {picked.session.frequentRegions.join(", ")}
                    </span>
                  ) : (
                    <span className="text-[color:var(--ink-4)]">未回答</span>
                  )}
                </div>
              </div>
            </div>

            {/* 操作ボタン */}
            {picked.session.seatConflictReportedAt && (
              <div className="rounded-[3px] border border-[#F97316] bg-[#7C2D1233] px-3 py-3">
                <p className="text-[12px] font-bold text-[#FDBA74]">
                  終了押し忘れ・席重複の報告があります
                </p>
                <p className="mt-1 text-[11px] text-[color:var(--ink-2)]">
                  次のプレイヤーがこの席で開始できません。本人の退席を確認し、押し忘れの場合は「退出（強制終了）」で席を解放してください。
                </p>
              </div>
            )}
            {picked.session.status === "active" ? (
              <Button
                fullWidth
                disabled={isPending}
                onClick={() =>
                  handleAction(() => staffForceBreak(picked.session!.id))
                }
              >
                {t("break")}
              </Button>
            ) : (
              <Button
                fullWidth
                disabled={isPending}
                onClick={() =>
                  handleAction(() => staffForceResume(picked.session!.id))
                }
              >
                {t("resume")}
              </Button>
            )}
            <Button
              fullWidth
              variant="secondary"
              disabled={isPending}
              onClick={() => setTransferOpen(true)}
            >
              {t("table_move")}
            </Button>
            <Button
              fullWidth
              variant="danger"
              disabled={isPending}
              onClick={() => setEndOpen(true)}
            >
              {t("force_exit")}
            </Button>
          </div>
        ) : (
          <p className="text-[14px] text-[color:var(--ink-3)]">
            {t("empty_seat_description")}
          </p>
        )}
      </Modal>

      {/* ─── 席移動モーダル ─────────────────────────────────────────── */}
      {pickedSession && (
        <TransferModal
          open={transferOpen}
          onClose={() => setTransferOpen(false)}
          session={pickedSession}
          tables={tables}
          isPending={isPending}
          onSubmit={(tableId, seatNo) =>
            handleAction(() =>
              staffTransferSeat({
                sessionId: pickedSession.id,
                tableId,
                seatNo,
              })
            )
          }
        />
      )}

      {/* ─── 強制終了確認モーダル ──────────────────────────────────── */}
      {pickedSession && (
        <ConfirmModal
          open={endOpen}
          onClose={() => setEndOpen(false)}
          onConfirm={() =>
            handleAction(() => staffForceEnd(pickedSession.id))
          }
          title={t("force_end_title")}
          description={t("force_end_description").replace("{player}", pickedSession.playerName)}
          confirmLabel={t("force_exit")}
          confirmVariant="danger"
        />
      )}
    </PageContainer>
  );
}
