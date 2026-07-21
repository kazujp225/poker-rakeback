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
  getRateOptionsForRoom,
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

type RateOption = Awaited<ReturnType<typeof getRateOptionsForRoom>>[number];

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
      ? "text-[#93B5FF]"
      : tone === "warning"
      ? "text-[#FBBF24]"
      : "text-[#9CA3AF]";
  return (
    <Card className="!p-3">
      <div className="text-[11px] text-[#6B7280]">{label}</div>
      <div className={`text-[24px] font-bold tabular-nums ${color}`}>{value}</div>
    </Card>
  );
}

// ─── TransferModal ───────────────────────────────────────────────────────────

function TransferModal({
  open,
  onClose,
  session,
  tables,
  rateOptions,
  defaultRateOptionId,
  onSubmit,
  isPending,
}: {
  open: boolean;
  onClose: () => void;
  session: FloorSession;
  tables: FloorTable[];
  rateOptions: RateOption[];
  defaultRateOptionId: string;
  onSubmit: (
    tableId: string,
    seatNo: number,
    rateLabel: string,
    rateAmountMinor: number,
    currencyCode: string,
  ) => void;
  isPending: boolean;
}) {
  const { t } = useI18n();
  const [tableId, setTableId] = useState(session.currentTableId ?? tables[0]?.id ?? "");
  const [seatNo, setSeatNo] = useState(session.currentSeatNo ?? 1);
  const [rateOptionId, setRateOptionId] = useState("");

  useEffect(() => {
    if (!open) return;
    const defaultRate = rateOptions.find(
      (rate) => rate.id === defaultRateOptionId,
    );
    const currentRate = rateOptions.find(
      (rate) =>
        rate.label === session.currentRateLabel &&
        rate.amountMinor === session.currentRateAmountMinor &&
        rate.currencyCode === session.currentCurrencyCode,
    );
    setRateOptionId(
      defaultRate?.id ?? currentRate?.id ?? rateOptions[0]?.id ?? "",
    );
  }, [
    open,
    rateOptions,
    defaultRateOptionId,
    session.currentRateLabel,
    session.currentRateAmountMinor,
    session.currentCurrencyCode,
  ]);

  const selectedRate = rateOptions.find((rate) => rate.id === rateOptionId);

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
              if (!selectedRate) return;
              onSubmit(
                tableId,
                seatNo,
                selectedRate.label,
                selectedRate.amountMinor,
                selectedRate.currencyCode,
              );
            }}
            disabled={isPending || !tableId || !selectedRate || seatNo < 1}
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
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </Select>
      </FormRow>
      <FormRow>
        <FieldLabel required>{t("rate_name")}</FieldLabel>
        <Select
          value={rateOptionId}
          onChange={(e) => setRateOptionId(e.target.value)}
          disabled={rateOptions.length === 0}
        >
          <option value="">
            {rateOptions.length === 0
              ? "レートマスタに有効なレートがありません"
              : "レートを選択してください"}
          </option>
          {rateOptions.map((rate) => (
            <option key={rate.id} value={rate.id}>
              {rate.label} ／ {rate.amountMinor} {rate.currencyCode}
            </option>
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
  const [rateOptions, setRateOptions] = useState<RateOption[]>([]);
  const [selectedRateOptionId, setSelectedRateOptionId] = useState("");
  const [loading, setLoading] = useState(true);
  const [selectedTableId, setSelectedTableId] = useState<string>("");
  const [picked, setPicked] = useState<Picked | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const [addSeatOpen, setAddSeatOpen] = useState(false);
  const [removeSeatOpen, setRemoveSeatOpen] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [isPending, startTransition] = useTransition();
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const roomId = sessionData?.user?.scopeId ?? "";

  // 1秒ごとに「現在時刻」を更新して稼働時間をリアルタイム計算
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const fetchFloor = useCallback(async () => {
    if (!roomId) return;
    try {
      const [data, rates] = await Promise.all([
        getRoomFloorStatus(roomId),
        getRateOptionsForRoom(roomId),
      ]);
      setTables(data);
      setRateOptions(rates);
      setSelectedRateOptionId((current) =>
        rates.some((rate) => rate.id === current)
          ? current
          : rates[0]?.id ?? "",
      );
      if (!selectedTableId && data.length > 0) setSelectedTableId(data[0].id);
    } catch {
      // サイレントフェイル（ポーリング中のエラーは無視）
    } finally {
      setLoading(false);
    }
  }, [roomId, selectedTableId]);

  // 初回フェッチ
  useEffect(() => {
    if (status === "loading") return;
    fetchFloor();
  }, [status, roomId]);

  // 30秒ポーリング
  useEffect(() => {
    if (!roomId) return;
    pollRef.current = setInterval(fetchFloor, 30000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [roomId, fetchFloor]);

  // ─── 操作ハンドラ ──────────────────────────────────────────────────────────

  async function handleAction(action: () => Promise<{ success: boolean; error?: string }>) {
    startTransition(async () => {
      const result = await action();
      if (result.success) {
        await fetchFloor();
        setPicked(null);
        setTransferOpen(false);
        setEndOpen(false);
      } else {
        toast(result.error ?? t("operation_failed"), "danger");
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

  if (status === "loading" || loading) {
    return (
      <PageContainer>
        <p className="text-[13px] text-[#6B7280] py-8 text-center">{t("loading")}</p>
      </PageContainer>
    );
  }

  if (!roomId || sessionData?.user?.role !== "shop_staff") {
    return (
      <PageContainer>
        <p className="text-[13px] text-[#6B7280] py-8 text-center">
          {t("shop_login_required")}
        </p>
      </PageContainer>
    );
  }

  // ─── pickedSession を安全に束ねる ──────────────────────────────────────────

  const pickedSession = picked?.session;

  return (
    <PageContainer>
      <div className="flex items-center justify-between mb-4">
        <PageHeader title={t("floor_title")} description={t("floor_desc")} />
        <button
          type="button"
          onClick={fetchFloor}
          className="text-[12px] text-[#6B7280] hover:text-white transition-colors px-3 py-1.5 rounded border border-[#2A2E36]"
        >
          ↻ {t("refresh")}
        </button>
      </div>

      {/* サマリカード */}
      <div className="grid grid-cols-3 gap-2 mb-4">
        <StatCard label={t("active_status")} value={countActive} tone="info" />
        <StatCard label={t("break_status")} value={countBreak} tone="warning" />
        <StatCard label={t("empty_seat")} value={emptySeats} tone="neutral" />
      </div>

      <Card className="!p-4 mb-4">
        <div className="grid gap-2 sm:grid-cols-[160px_minmax(0,1fr)] sm:items-center">
          <div>
            <div className="text-[13px] font-bold text-[#E5E7EB]">レート選択</div>
            <div className="mt-0.5 text-[11px] text-[#6B7280]">
              席操作に使用するレート
            </div>
          </div>
          <Select
            value={selectedRateOptionId}
            onChange={(e) => setSelectedRateOptionId(e.target.value)}
            disabled={rateOptions.length === 0}
          >
            <option value="">
              {rateOptions.length === 0
                ? "レートマスタに有効なレートがありません"
                : "レートを選択してください"}
            </option>
            {rateOptions.map((rate) => (
              <option key={rate.id} value={rate.id}>
                {rate.label} ／ {rate.amountMinor} {rate.currencyCode}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      <div className="space-y-4">
        {/* テーブルタブ */}
        <div className="flex flex-wrap gap-2 pb-1">
          {tables.map((t) => {
            const active = t.id === selectedTableId;
            const count = t.sessions.length;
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
                <span className="ml-1.5 text-[11px] text-[#6B7280]">
                  {count}/{t.seatCount}
                </span>
              </button>
            );
          })}
        </div>

        {/* 座席マップ */}
        <Card>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-[16px] font-bold">{selectedTable?.name ?? "-"}</h3>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-[#6B7280]">
                {selectedTable?.sessions.length ?? 0}/{selectedTable?.seatCount ?? 0} {t("seated")}
              </span>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setAddSeatOpen(true)}
                disabled={!selectedTable || selectedTable.seatCount >= 20}
              >
                ＋ 席を追加する
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setRemoveSeatOpen(true)}
                disabled={
                  !selectedTable ||
                  selectedTable.seatCount <= 1 ||
                  isLastSeatOccupied
                }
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
            seatCount={selectedTable?.seatCount ?? 9}
            seats={selectedSeats}
            breakLabel={t("break")}
            allowOccupied
            onSelect={(seatNo) => {
              const ses = selectedTable?.sessions.find((s) => s.currentSeatNo === seatNo);
              setPicked({ tableId: selectedTableId, seatNo, session: ses });
            }}
          />
        </Card>

        {/* アクティブセッション一覧（テキスト） */}
        {selectedTable && selectedTable.sessions.length > 0 && (
          <Card>
            <h3 className="text-[13px] font-bold text-[#9CA3AF] mb-3">{t("seated_players")}</h3>
            <div className="space-y-2">
              {selectedTable.sessions
                .sort((a, b) => (a.currentSeatNo ?? 0) - (b.currentSeatNo ?? 0))
                .map((s) => {
                  const elapsed = now - new Date(s.startedAt).getTime();
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setPicked({ tableId: selectedTableId, seatNo: s.currentSeatNo ?? 0, session: s })}
                      className="w-full flex items-center gap-3 p-2.5 rounded-[3px] border border-[#2A2E36] hover:border-[#3B72E8] transition-colors text-left"
                    >
                      <div
                        className="flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-[12px] font-bold"
                        style={{
                          background: s.status === "active" ? "rgba(59,130,246,0.2)" : "rgba(255,255,255,0.05)",
                          color: s.status === "active" ? "#93B5FF" : "#6B7280",
                        }}
                      >
                        {s.currentSeatNo}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-[13px] font-bold truncate">{s.playerName}</div>
                        <div className="text-[11px] text-[#6B7280]">
                          {s.currentRateLabel} · {formatDuration(elapsed, t("hours"), t("minutes"))}
                        </div>
                      </div>
                      <div>
                        {s.seatConflictReportedAt ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#7C2D12] text-[#FDBA74]">
                            重複報告
                          </span>
                        ) : s.status === "active" ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#1E2A4A] text-[#93B5FF]">
                            {t("active_status")}
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#2A2010] text-[#FBBF24]">
                            {t("break_status")}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
            </div>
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
          <p className="font-bold text-[#E5E7EB]">
            {selectedTable?.name ?? "選択中のテーブル"}
          </p>
          <p>
            現在の{selectedTable?.seatCount ?? 0}席に、新しい席
            #{(selectedTable?.seatCount ?? 0) + 1}を追加します。
          </p>
          <p className="text-[11px] text-[#6B7280]">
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
                selectedTable.seatCount <= 1 ||
                isLastSeatOccupied
              }
            >
              {isPending ? "削減中..." : "1席減らす"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="font-bold text-[#E5E7EB]">
            {selectedTable?.name ?? "選択中のテーブル"}
          </p>
          <p>
            最後の席 #{selectedTable?.seatCount ?? 0} を削除し、
            席数を{Math.max(0, (selectedTable?.seatCount ?? 0) - 1)}席に変更します。
          </p>
          <p className="text-[11px] text-[#6B7280]">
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
            <div className="p-3 rounded-[2px] bg-[#22262E]">
              <div className="text-[12px] text-[#6B7280]">{t("player")}</div>
              <div className="font-bold">{picked.session.playerName}</div>
              <div className="text-[11px] text-[#9CA3AF] mt-0.5">{picked.session.playerRealName}</div>
              <div className="text-[12px] text-[#9CA3AF] mt-2">
                {picked.session.currentRateLabel} ／ {t("elapsed")}: {" "}
                {formatDuration(now - new Date(picked.session.startedAt).getTime(), t("hours"), t("minutes"))}
              </div>
              <div className="mt-1">
                {picked.session.status === "active" ? (
                  <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#1E2A4A] text-[#93B5FF]">
                    {t("active_status")}
                  </span>
                ) : (
                  <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#2A2010] text-[#FBBF24]">
                    {t("break_status")}
                  </span>
                )}
              </div>
            </div>

            {/* 操作ボタン */}
            {picked.session.seatConflictReportedAt && (
              <div className="rounded-[3px] border border-[#F97316] bg-[#7C2D1233] px-3 py-3">
                <p className="text-[12px] font-bold text-[#FDBA74]">
                  終了押し忘れ・席重複の報告があります
                </p>
                <p className="mt-1 text-[11px] text-[#D1D5DB]">
                  次のプレイヤーがこの席で開始できません。本人の退席を確認し、押し忘れの場合は「強制退出」で席を解放してください。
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
          <p className="text-[14px] text-[#9CA3AF]">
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
          rateOptions={rateOptions}
          defaultRateOptionId={selectedRateOptionId}
          isPending={isPending}
          onSubmit={(tableId, seatNo, rateLabel, rateAmountMinor, currencyCode) =>
            handleAction(() =>
              staffTransferSeat({
                sessionId: pickedSession.id,
                tableId,
                seatNo,
                rateLabel,
                rateAmountMinor,
                currencyCode,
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
