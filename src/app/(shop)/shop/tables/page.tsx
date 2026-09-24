"use client";

import { useEffect, useMemo, useState } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ConfirmModal, Modal } from "@/components/ui/modal";
import { FieldHelp, FieldLabel, FormRow, Input, Select } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { cn } from "@/lib/cn";
import type { RateOption } from "@/generated/prisma/client";
import {
  getRooms,
  getTables,
  updateTable,
  createTableWithRateLabel,
  updateTableWithRateLabel,
  archiveTable,
  deleteTable,
  getRateOptions,
  createRateOption,
  updateRateOption,
  archiveRateOption,
} from "@/lib/actions/master";
import {
  isRateCurrencyCode,
  RATE_CURRENCIES,
  type RateCurrencyCode,
} from "@/lib/constants/rate-currencies";

type Room = Awaited<ReturnType<typeof getRooms>>[number];
type PokerTable = Awaited<ReturnType<typeof getTables>>[number];

const SEAT_COUNT_MIN = 2;
const SEAT_COUNT_MAX = 20;
const SEAT_COUNT_ERROR = `席数は${SEAT_COUNT_MIN}〜${SEAT_COUNT_MAX}の整数で入力してください`;
const RATE_AMOUNT_ERROR = "金額は1以上の整数で入力してください";

// 数値入力は文字列のまま持つ。数値 state だと空欄が 0 に戻り、打ち直すと先頭に 0 が残る。
function parseWholeNumber(value: string): number | null {
  const trimmed = value.trim();
  return /^\d+$/.test(trimmed) ? Number(trimmed) : null;
}

function parseSeatCount(value: string): number | null {
  const seatCount = parseWholeNumber(value);
  return seatCount !== null && seatCount >= SEAT_COUNT_MIN && seatCount <= SEAT_COUNT_MAX ? seatCount : null;
}

function parseRateAmount(value: string): number | null {
  const amount = parseWholeNumber(value);
  return amount !== null && amount > 0 && Number.isSafeInteger(amount) ? amount : null;
}

export default function ShopTablesPage() {
  const { state } = useMockStore();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState("");
  const [tables, setTables] = useState<PokerTable[]>([]);
  const [rateOptions, setRateOptions] = useState<RateOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"tables" | "rates">("tables");

  // テーブル用ステート
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<PokerTable | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<PokerTable | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PokerTable | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<PokerTable | null>(null);
  const [form, setForm] = useState({ name: "", seatCount: "9", rateLabels: [] as string[], rateInput: "", rateAmountInput: "", rateAmounts: {} as Record<string, number> });

  // レート用ステート
  const [createRateOpen, setCreateRateOpen] = useState(false);
  const [editRateTarget, setEditRateTarget] = useState<RateOption | null>(null);
  const [archiveRateTarget, setArchiveRateTarget] = useState<RateOption | null>(null);
  const [rateForm, setRateForm] = useState({
    label: "",
    amountMinor: "200",
    currencyCode: "PHP" as RateCurrencyCode,
  });

  const isAdmin = state.auth.role === "admin";
  const isShopStaff = state.auth.role === "shop_staff";
  const roomId = isAdmin
    ? selectedRoomId
    : state.auth.role === "shop_staff"
      ? state.auth.roomId
      : "";
  const selectedRoomCurrency = isAdmin
    ? rooms.find((room) => room.id === roomId)?.country.currencyCode
    : state.countries.find(
        (country) =>
          country.id === state.rooms.find((room) => room.id === roomId)?.countryId,
      )?.currencyCode;
  const defaultRateCurrency =
    selectedRoomCurrency && isRateCurrencyCode(selectedRoomCurrency)
      ? selectedRoomCurrency
      : "PHP";

  useEffect(() => {
    if (!isAdmin) return;

    let cancelled = false;
    getRooms()
      .then((data) => {
        if (cancelled) return;
        setRooms(data);
        setSelectedRoomId((current) => current || data[0]?.id || "");
      })
      .catch(() => {
        if (!cancelled) toast("店舗情報の取得に失敗しました", "danger");
      });

    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  async function loadData() {
    if (!roomId) {
      setTables([]);
      setRateOptions([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const [tData, rData] = await Promise.all([
        getTables(roomId),
        getRateOptions(roomId),
      ]);
      setTables(tData);
      setRateOptions(rData);
    } catch (error) {
      toast("情報の取得に失敗しました", "danger");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    if (roomId) {
      loadData();
    } else {
      setTables([]);
      setRateOptions([]);
      setIsLoading(false);
    }
  }, [roomId]);

  const sortedTables = useMemo(() => {
    // 自然順ソート: 名前から数字を抽出して番号順、同じなら名前順
    const extractNum = (name: string) => {
      const m = name.match(/(\d+)/);
      return m ? parseInt(m[1], 10) : Infinity;
    };
    return [...tables].sort((a, b) => {
      const diff = a.sortOrder - b.sortOrder;
      if (diff !== 0) return diff;
      const numDiff = extractNum(a.name) - extractNum(b.name);
      if (numDiff !== 0) return numDiff;
      return a.name.localeCompare(b.name, "ja");
    });
  }, [tables]);

  const sortedRates = useMemo(() => {
    return [...rateOptions].sort((a, b) => a.sortOrder - b.sortOrder);
  }, [rateOptions]);

  // 登録済みのレート名。これ以外の名前は新しいレートとして金額も入れてもらう（金額0のレートを作らない）。
  const knownRateLabels = useMemo(() => new Set(rateOptions.map((rate) => rate.label)), [rateOptions]);

  if (!isShopStaff && !isAdmin) return null;

  // テーブル操作関数
  function openCreate() {
    setForm({ name: "", seatCount: "9", rateLabels: [], rateInput: "", rateAmountInput: "", rateAmounts: {} });
    setCreateOpen(true);
  }

  function openCreateRate() {
    setRateForm({ label: "", amountMinor: "200", currencyCode: defaultRateCurrency });
    setCreateRateOpen(true);
  }

  function addRateLabel() {
    const label = form.rateInput.trim();
    if (!label) return;
    if (form.rateLabels.includes(label)) {
      toast("同じレートが既に追加されています", "warning");
      return;
    }
    if (!knownRateLabels.has(label)) {
      const amount = parseRateAmount(form.rateAmountInput);
      if (amount === null) {
        toast(`新しいレート「${label}」の金額を入力してください`, "warning");
        return;
      }
      setForm(f => ({
        ...f,
        rateLabels: [...f.rateLabels, label],
        rateAmounts: { ...f.rateAmounts, [label]: amount },
        rateInput: "",
        rateAmountInput: "",
      }));
      return;
    }
    setForm(f => ({ ...f, rateLabels: [...f.rateLabels, label], rateInput: "", rateAmountInput: "" }));
  }

  // 「確定」を押し忘れた入力中のレートも、保存時に確定済みとして扱う。
  // 新しいレートで金額が無ければ、保存せずに知らせる。
  function collectRates(): { labels: string[]; amounts: Record<string, number> } | null {
    const pending = form.rateInput.trim();
    if (!pending || form.rateLabels.includes(pending)) {
      return { labels: form.rateLabels, amounts: form.rateAmounts };
    }
    if (knownRateLabels.has(pending)) {
      return { labels: [...form.rateLabels, pending], amounts: form.rateAmounts };
    }
    const amount = parseRateAmount(form.rateAmountInput);
    if (amount === null) {
      toast(`新しいレート「${pending}」の金額を入力してください`, "warning");
      return null;
    }
    return { labels: [...form.rateLabels, pending], amounts: { ...form.rateAmounts, [pending]: amount } };
  }

  function removeRateLabel(index: number) {
    setForm(f => {
      const removed = f.rateLabels[index];
      const rateAmounts = { ...f.rateAmounts };
      delete rateAmounts[removed];
      return { ...f, rateLabels: f.rateLabels.filter((_, i) => i !== index), rateAmounts };
    });
  }

  const pendingRateLabel = form.rateInput.trim();
  const isNewPendingRate = pendingRateLabel !== "" && !knownRateLabels.has(pendingRateLabel);

  function renderRateField() {
    return (
      <FormRow>
        <FieldLabel required>レート（複数追加可）</FieldLabel>
        <div className="flex flex-wrap gap-2">
          <Input
            value={form.rateInput}
            onChange={(e) => setForm((f) => ({ ...f, rateInput: e.target.value }))}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addRateLabel(); } }}
            placeholder="例: 1/2 NL"
            aria-label="レート名"
            className="min-w-0 flex-1"
          />
          {isNewPendingRate && (
            <Input
              type="number"
              min={1}
              step={1}
              inputMode="numeric"
              value={form.rateAmountInput}
              onChange={(e) => setForm((f) => ({ ...f, rateAmountInput: e.target.value }))}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addRateLabel(); } }}
              placeholder={`金額（${defaultRateCurrency}）`}
              aria-label="新しいレートの金額（最小通貨単位）"
              className="w-36"
            />
          )}
          <Button type="button" variant="ghost" onClick={addRateLabel}>レートを確定</Button>
        </div>
        <FieldHelp>
          登録済みのレート名はそのまま使えます。新しいレートは金額（最小通貨単位）も入れてください。入力中のレートは保存時にも自動で確定します
        </FieldHelp>
        {form.rateLabels.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-2">
            {form.rateLabels.map((label, i) => (
              <span key={label} className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-bold" style={{ borderColor: "rgba(var(--overlay-rgb),0.15)", background: "rgba(var(--overlay-rgb),0.06)" }}>
                {label}
                {form.rateAmounts[label] !== undefined && (
                  // 訳の置き換えが1つの文として当たるよう、1つの文字列で描く。
                  <span className="font-normal opacity-70">
                    {`（新規 ${form.rateAmounts[label].toLocaleString()} ${defaultRateCurrency}）`}
                  </span>
                )}
                <button type="button" onClick={() => removeRateLabel(i)} aria-label={`${label} を外す`} className="ml-0.5 text-[14px] opacity-50 hover:opacity-100">×</button>
              </span>
            ))}
          </div>
        )}
      </FormRow>
    );
  }

  async function submitCreate() {
    const name = form.name.trim();
    if (!name) {
      toast("テーブル名を入力してください", "warning");
      return;
    }
    const seatCount = parseSeatCount(form.seatCount);
    if (seatCount === null) {
      toast(SEAT_COUNT_ERROR, "warning");
      return;
    }
    const rates = collectRates();
    if (!rates) return;
    if (rates.labels.length === 0) {
      toast("レートを入力してください", "warning");
      return;
    }
    const maxOrder = tables.reduce((m, t) => Math.max(m, t.sortOrder), 0);
    const result = await createTableWithRateLabel({
      roomId,
      name,
      seatCount,
      sortOrder: maxOrder + 1,
      rateLabels: rates.labels,
      rateAmounts: rates.amounts,
      currencyCode: defaultRateCurrency,
    });
    if (result.success) {
      toast("テーブルを追加しました", "success");
      setCreateOpen(false);
      await loadData();
    } else {
      toast(result.error || "テーブル追加に失敗しました", "danger");
    }
  }

  function openEdit(t: PokerTable) {
    setEditTarget(t);
    const existingLabels = (t as any).rateOptions?.map((r: RateOption) => r.label) ?? (t.rateOption ? [t.rateOption.label] : []);
    setForm({ name: t.name, seatCount: String(t.seatCount), rateLabels: existingLabels, rateInput: "", rateAmountInput: "", rateAmounts: {} });
  }

  async function submitEdit() {
    if (!editTarget) return;
    const name = form.name.trim();
    if (!name) {
      toast("テーブル名を入力してください", "warning");
      return;
    }
    const seatCount = parseSeatCount(form.seatCount);
    if (seatCount === null) {
      toast(SEAT_COUNT_ERROR, "warning");
      return;
    }
    const rates = collectRates();
    if (!rates) return;
    if (rates.labels.length === 0) {
      toast("レートを入力してください", "warning");
      return;
    }
    const result = await updateTableWithRateLabel(editTarget.id, roomId, {
      name,
      seatCount,
      rateLabels: rates.labels,
      rateAmounts: rates.amounts,
      currencyCode: defaultRateCurrency,
    });
    if (result.success) {
      toast("テーブル情報を更新しました", "success");
      setEditTarget(null);
      await loadData();
    } else {
      toast(result.error || "テーブル更新に失敗しました", "danger");
    }
  }

  async function submitArchive() {
    if (!archiveTarget) return;
    const result = await archiveTable(archiveTarget.id, roomId);
    if (result.success) {
      toast("テーブルをアーカイブしました", "info");
      setArchiveTarget(null);
      await loadData();
    } else {
      toast(result.error || "アーカイブに失敗しました", "danger");
    }
  }

  async function submitDelete() {
    if (!deleteTarget) return;
    const result = await deleteTable(deleteTarget.id, roomId);
    if (result.success) {
      toast("テーブルを完全に削除しました", "info");
      setDeleteTarget(null);
      await loadData();
    } else {
      toast(result.error || "削除に失敗しました", "danger");
    }
  }

  async function submitRestore() {
    if (!restoreTarget) return;
    const result = await updateTable(restoreTarget.id, roomId, {
      status: "active",
    });
    if (result.success) {
      toast("テーブルを復帰しました", "success");
      setRestoreTarget(null);
      await loadData();
    } else {
      toast(result.error || "復帰に失敗しました", "danger");
    }
  }

  // レート操作関数
  async function submitCreateRate() {
    const label = rateForm.label.trim();
    if (!label) {
      toast("レート名を入力してください", "warning");
      return;
    }
    const amountMinor = parseRateAmount(rateForm.amountMinor);
    if (amountMinor === null) {
      toast(RATE_AMOUNT_ERROR, "warning");
      return;
    }
    const maxOrder = rateOptions.reduce((m, r) => Math.max(m, r.sortOrder), 0);
    const result = await createRateOption({
      roomId,
      label,
      amountMinor,
      currencyCode: rateForm.currencyCode,
      sortOrder: maxOrder + 1,
    });
    if (result.success) {
      toast("レートを追加しました", "success");
      setCreateRateOpen(false);
      await loadData();
    } else {
      toast(result.error || "レート追加に失敗しました", "danger");
    }
  }

  async function submitArchiveRate() {
    if (!archiveRateTarget) return;
    const result = await archiveRateOption(archiveRateTarget.id, roomId);
    if (result.success) {
      toast("レートをアーカイブしました", "info");
      setArchiveRateTarget(null);
      await loadData();
    } else {
      toast(result.error || "アーカイブに失敗しました", "danger");
    }
  }

  function openEditRate(rate: RateOption) {
    setRateForm({
      label: rate.label,
      amountMinor: String(rate.amountMinor),
      currencyCode: isRateCurrencyCode(rate.currencyCode) ? rate.currencyCode : defaultRateCurrency,
    });
    setEditRateTarget(rate);
  }

  async function submitEditRate() {
    if (!editRateTarget) return;
    const label = rateForm.label.trim();
    if (!label) {
      toast("レート表示名を入力してください", "warning");
      return;
    }
    const amountMinor = parseRateAmount(rateForm.amountMinor);
    if (amountMinor === null) {
      toast(RATE_AMOUNT_ERROR, "warning");
      return;
    }
    const result = await updateRateOption(editRateTarget.id, roomId, {
      label,
      amountMinor,
      currencyCode: rateForm.currencyCode,
    });
    if (result.success) {
      toast("レートを更新しました", "success");
      setEditRateTarget(null);
      await loadData();
    } else {
      toast(result.error || "レート更新に失敗しました", "danger");
    }
  }

  return (
    <PageContainer>
      <PageHeader
        title="テーブル・レートマスタ"
        description={isAdmin ? "店舗を選択してテーブルとレート情報を管理します" : "自店舗のテーブルとレート情報を管理します"}
        actions={
          activeTab === "tables" ? (
            <Button size="sm" onClick={openCreate} disabled={!roomId}>
              ＋ テーブル追加
            </Button>
          ) : (
            <Button size="sm" onClick={openCreateRate} disabled={!roomId}>
              ＋ レート追加
            </Button>
          )
        }
      />

      <div className="mb-4 flex gap-2">
        <Button
          size="sm"
          variant={activeTab === "tables" ? "primary" : "secondary"}
          onClick={() => setActiveTab("tables")}
        >
          テーブル
        </Button>
        <Button
          size="sm"
          variant={activeTab === "rates" ? "primary" : "secondary"}
          onClick={() => setActiveTab("rates")}
        >
          レート
        </Button>
      </div>

      {isAdmin && (
        <Card className="mb-4 !p-4">
          <div className="max-w-md">
            <FieldLabel required>対象店舗</FieldLabel>
            <Select
              aria-label="対象店舗"
              value={selectedRoomId}
              onChange={(event) => {
                setSelectedRoomId(event.target.value);
                setCreateOpen(false);
                setEditTarget(null);
                setArchiveTarget(null);
                setRestoreTarget(null);
                setCreateRateOpen(false);
                setEditRateTarget(null);
                setArchiveRateTarget(null);
              }}
              disabled={rooms.length === 0}
            >
              {rooms.length === 0 ? (
                <option value="">利用可能な店舗がありません</option>
              ) : (
                rooms.map((room) => (
                  <option key={room.id} value={room.id}>
                    {room.name}（{room.country.name}）
                  </option>
                ))
              )}
            </Select>
          </div>
        </Card>
      )}

      {activeTab === "tables" ? (
        isLoading ? (
          <Card>
            <p className="text-[14px] text-[color:var(--ink-4)]">読み込み中...</p>
          </Card>
        ) : sortedTables.length === 0 ? (
          <Card>
            <p className="text-[14px] text-[color:var(--ink-4)]">テーブルがまだありません。右上から追加してください。</p>
          </Card>
        ) : (
          <DataTable paginated stickyActions>
            <THead>
              <TR>
                <TH>表示順</TH>
                <TH>名称</TH>
                <TH>席数</TH>
                <TH>レート</TH>
                <TH>状態</TH>
                <TH className="text-right">操作</TH>
              </TR>
            </THead>
            <TBody>
              {sortedTables.map((t) => {
                const ratesList = (t as any).rateOptions?.length > 0
                  ? (t as any).rateOptions.map((r: any) => r.label).join(", ")
                  : t.rateOption ? `${t.rateOption.label}` : "未設定";

                return (
                  <TR key={t.id}>
                    <TD className="tabular-nums">{t.sortOrder}</TD>
                    <TD className="font-bold text-[color:var(--ink-1)]">{t.name}</TD>
                    <TD className="tabular-nums">{t.seatCount}</TD>
                    <TD className="font-semibold text-[color:var(--info-ink)]">{ratesList}</TD>
                    <TD>
                      {t.status === "active" ? (
                        <StatusTag tone="success">稼働中</StatusTag>
                      ) : (
                        <StatusTag tone="neutral">アーカイブ</StatusTag>
                      )}
                    </TD>
                    <TD className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="ghost" onClick={() => openEdit(t)}>
                          編集
                        </Button>
                        {t.status === "active" ? (
                          <Button size="sm" variant="secondary" onClick={() => setArchiveTarget(t)} title="無効化">
                            無効化
                          </Button>
                        ) : (
                          <>
                            <Button size="sm" variant="secondary" onClick={() => setRestoreTarget(t)}>
                              復帰
                            </Button>
                            <Button size="sm" variant="danger" onClick={() => setDeleteTarget(t)}>
                              削除
                            </Button>
                          </>
                        )}
                      </div>
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </DataTable>
        )
      ) : isLoading ? (
        <Card>
          <p className="text-[14px] text-[color:var(--ink-4)]">読み込み中...</p>
        </Card>
      ) : sortedRates.length === 0 ? (
        <Card>
          <p className="text-[14px] text-[color:var(--ink-4)]">レートがまだありません。右上から追加してください。</p>
        </Card>
      ) : (
        <DataTable paginated stickyActions>
          <THead>
            <TR>
              <TH>表示順</TH>
              <TH>レート名</TH>
              <TH>金額</TH>
              <TH>通貨</TH>
              <TH>状態</TH>
              <TH className="text-right">操作</TH>
            </TR>
          </THead>
          <TBody>
            {sortedRates.map((r) => (
              <TR key={r.id}>
                <TD className="tabular-nums">{r.sortOrder}</TD>
                <TD className="font-bold text-[color:var(--ink-1)]">{r.label}</TD>
                <TD className="tabular-nums">{r.amountMinor}</TD>
                <TD>{r.currencyCode}</TD>
                <TD>
                  {r.status === "active" ? (
                    <StatusTag tone="success">有効</StatusTag>
                  ) : (
                    <StatusTag tone="neutral">アーカイブ</StatusTag>
                  )}
                </TD>
                <TD className="text-right">
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="ghost" onClick={() => openEditRate(r)}>
                      編集
                    </Button>
                    {r.status === "active" && (
                      <Button size="sm" variant="secondary" onClick={() => setArchiveRateTarget(r)} title="無効化">
                        無効化
                      </Button>
                    )}
                  </div>
                </TD>
              </TR>
            ))}
          </TBody>
        </DataTable>
      )}
      {/* テーブル追加モーダル */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="テーブル追加"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>キャンセル</Button>
            <Button onClick={submitCreate}>追加</Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel required>テーブル名</FieldLabel>
          <Input
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            placeholder="例: Table 4"
          />
        </FormRow>
        <FormRow>
          <FieldLabel required>席数</FieldLabel>
          <Input
            type="number"
            min={SEAT_COUNT_MIN}
            max={SEAT_COUNT_MAX}
            step={1}
            inputMode="numeric"
            value={form.seatCount}
            onChange={(e) => setForm((f) => ({ ...f, seatCount: e.target.value }))}
          />
        </FormRow>
        {renderRateField()}
      </Modal>

      {/* テーブル編集モーダル */}
      <Modal
        open={editTarget !== null}
        onClose={() => setEditTarget(null)}
        title="テーブル編集"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditTarget(null)}>キャンセル</Button>
            <Button onClick={submitEdit}>保存</Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel required>テーブル名</FieldLabel>
          <Input
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />
        </FormRow>
        <FormRow>
          <FieldLabel required>席数</FieldLabel>
          <Input
            type="number"
            min={SEAT_COUNT_MIN}
            max={SEAT_COUNT_MAX}
            step={1}
            inputMode="numeric"
            value={form.seatCount}
            onChange={(e) => setForm((f) => ({ ...f, seatCount: e.target.value }))}
          />
        </FormRow>
        {renderRateField()}
      </Modal>

      {/* レート追加モーダル */}
      <Modal
        open={createRateOpen}
        onClose={() => setCreateRateOpen(false)}
        title="レート追加"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateRateOpen(false)}>キャンセル</Button>
            <Button onClick={submitCreateRate}>追加</Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel required>レート表示名</FieldLabel>
          <Input
            value={rateForm.label}
            onChange={(e) => setRateForm((rf) => ({ ...rf, label: e.target.value }))}
            placeholder="例: 1/2 PHP, 2/5 PHP"
          />
        </FormRow>
        <FormRow>
          <FieldLabel required>最小通貨単位（金額）</FieldLabel>
          <Input
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            value={rateForm.amountMinor}
            onChange={(e) => setRateForm((rf) => ({ ...rf, amountMinor: e.target.value }))}
          />
        </FormRow>
        <FormRow>
          <FieldLabel required>通貨コード</FieldLabel>
          <Select
            aria-label="通貨コード"
            value={rateForm.currencyCode}
            onChange={(e) => {
              const currencyCode = e.target.value;
              if (isRateCurrencyCode(currencyCode)) {
                setRateForm((current) => ({ ...current, currencyCode }));
              }
            }}
          >
            {RATE_CURRENCIES.map((currency) => (
              <option key={currency.code} value={currency.code}>
                {currency.countryName}（{currency.code}）
              </option>
            ))}
          </Select>
        </FormRow>
      </Modal>

      {/* レート編集モーダル */}
      <Modal
        open={editRateTarget !== null}
        onClose={() => setEditRateTarget(null)}
        title="レート編集"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditRateTarget(null)}>キャンセル</Button>
            <Button onClick={submitEditRate}>保存</Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel required>レート表示名</FieldLabel>
          <Input
            value={rateForm.label}
            onChange={(e) => setRateForm((rf) => ({ ...rf, label: e.target.value }))}
            placeholder="例: 1/2 PHP, 2/5 PHP"
          />
        </FormRow>
        <FormRow>
          <FieldLabel required>最小通貨単位（金額）</FieldLabel>
          <Input
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            value={rateForm.amountMinor}
            onChange={(e) => setRateForm((rf) => ({ ...rf, amountMinor: e.target.value }))}
          />
        </FormRow>
        <FormRow>
          <FieldLabel required>通貨コード</FieldLabel>
          <Select
            aria-label="通貨コード"
            value={rateForm.currencyCode}
            onChange={(e) => {
              const currencyCode = e.target.value;
              if (isRateCurrencyCode(currencyCode)) {
                setRateForm((current) => ({ ...current, currencyCode }));
              }
            }}
          >
            {RATE_CURRENCIES.map((currency) => (
              <option key={currency.code} value={currency.code}>
                {currency.countryName}（{currency.code}）
              </option>
            ))}
          </Select>
        </FormRow>
      </Modal>

      {/* アーカイブ確認モーダル */}
      <ConfirmModal
        open={archiveTarget !== null}
        onClose={() => setArchiveTarget(null)}
        onConfirm={submitArchive}
        title="テーブルをアーカイブしますか？"
        description={`「${archiveTarget?.name ?? ""}」をアーカイブ状態にします。ダッシュボードから非表示になります。`}
        confirmLabel="アーカイブ"
        confirmVariant="danger"
      />
      <ConfirmModal
        open={restoreTarget !== null}
        onClose={() => setRestoreTarget(null)}
        onConfirm={submitRestore}
        title="テーブルを復帰しますか？"
        description={`「${restoreTarget?.name ?? ""}」を再び稼働中にします。`}
        confirmLabel="復帰"
        confirmVariant="primary"
      />
      <ConfirmModal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={submitDelete}
        title="テーブルを完全に削除しますか？"
        description={`「${deleteTarget?.name ?? ""}」を完全に削除します。この操作は取り消せません。関連するセッションデータがある場合は削除できません。`}
        confirmLabel="完全に削除"
        confirmVariant="danger"
      />

      {/* レートアーカイブ確認モーダル */}
      <ConfirmModal
        open={archiveRateTarget !== null}
        onClose={() => setArchiveRateTarget(null)}
        onConfirm={submitArchiveRate}
        title="レートをアーカイブしますか？"
        description={`「${archiveRateTarget?.label ?? ""}」をアーカイブ状態にします。新規セッション等の選択肢から除外されます。`}
        confirmLabel="アーカイブ"
        confirmVariant="danger"
      />
    </PageContainer>
  );
}
