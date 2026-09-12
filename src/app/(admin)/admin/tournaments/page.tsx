"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useSession } from "next-auth/react";
import {
  getAdminTournaments,
  createTournament,
  updateTournament,
  setTournamentStatus,
  deleteTournament,
} from "@/lib/actions/tournaments";
import type { TournamentItem } from "@/lib/news";
import { formatTournamentPeriod, tournamentLocation } from "@/lib/news";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal, ConfirmModal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Input, Select, Textarea } from "@/components/ui/input";
import { ImagePicker } from "@/components/ui/image-picker";
import { toast } from "@/components/ui/toaster";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";

// 海外大会（トーナメント）の管理。
// 閲覧用の情報のみを扱い、エントリーや座席予約に関わる項目は持たない。

type FormValues = {
  name: string;
  countryName: string;
  cityName: string;
  venueName: string;
  startDate: string;
  endDate: string;
  mainEventBuyIn: string;
  guaranteeText: string;
  imageUrl: string;
  detailUrl: string;
  summary: string;
  body: string;
  sortOrder: number;
  status: "draft" | "active" | "archived";
};

const EMPTY_FORM: FormValues = {
  name: "",
  countryName: "",
  cityName: "",
  venueName: "",
  startDate: "",
  endDate: "",
  mainEventBuyIn: "",
  guaranteeText: "",
  imageUrl: "",
  detailUrl: "",
  summary: "",
  body: "",
  sortOrder: 0,
  status: "active",
};

function itemToForm(item: TournamentItem): FormValues {
  return {
    name: item.name,
    countryName: item.countryName,
    cityName: item.cityName ?? "",
    venueName: item.venueName ?? "",
    startDate: item.startDate ?? "",
    endDate: item.endDate ?? "",
    mainEventBuyIn: item.mainEventBuyIn ?? "",
    guaranteeText: item.guaranteeText ?? "",
    imageUrl: item.imageUrl ?? "",
    detailUrl: item.detailUrl ?? "",
    summary: item.summary ?? "",
    body: item.body ?? "",
    sortOrder: item.sortOrder,
    status: item.status,
  };
}

const STATUS_TONE: Record<FormValues["status"], "success" | "warning" | "neutral"> = {
  active: "success",
  draft: "warning",
  archived: "neutral",
};

const STATUS_LABEL: Record<FormValues["status"], string> = {
  active: "公開中",
  draft: "下書き",
  archived: "終了",
};

function TournamentForm({
  values,
  onChange,
  disabled,
}: {
  values: FormValues;
  onChange: (next: FormValues) => void;
  disabled: boolean;
}) {
  const set = <K extends keyof FormValues>(key: K, val: FormValues[K]) =>
    onChange({ ...values, [key]: val });

  return (
    <div className="space-y-4">
      <FormRow>
        <FieldLabel required>大会名</FieldLabel>
        <Input
          value={values.name}
          disabled={disabled}
          onChange={(e) => set("name", e.target.value)}
          placeholder="例: JOPT Manila 2026"
        />
      </FormRow>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <FormRow>
          <FieldLabel required>開催国</FieldLabel>
          <Input
            value={values.countryName}
            disabled={disabled}
            onChange={(e) => set("countryName", e.target.value)}
            placeholder="例: フィリピン"
          />
        </FormRow>
        <FormRow>
          <FieldLabel>開催都市</FieldLabel>
          <Input
            value={values.cityName}
            disabled={disabled}
            onChange={(e) => set("cityName", e.target.value)}
            placeholder="例: マニラ"
          />
        </FormRow>
        <FormRow>
          <FieldLabel>開催会場</FieldLabel>
          <Input
            value={values.venueName}
            disabled={disabled}
            onChange={(e) => set("venueName", e.target.value)}
            placeholder="例: Newport World Resorts"
          />
        </FormRow>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormRow>
          <FieldLabel>開催開始日</FieldLabel>
          <Input
            type="date"
            value={values.startDate}
            disabled={disabled}
            onChange={(e) => set("startDate", e.target.value)}
          />
        </FormRow>
        <FormRow>
          <FieldLabel>開催終了日</FieldLabel>
          <Input
            type="date"
            value={values.endDate}
            disabled={disabled}
            onChange={(e) => set("endDate", e.target.value)}
          />
        </FormRow>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormRow>
          <FieldLabel>Main Event の参加費</FieldLabel>
          <Input
            value={values.mainEventBuyIn}
            disabled={disabled}
            onChange={(e) => set("mainEventBuyIn", e.target.value)}
            placeholder="例: PHP 55,000"
          />
        </FormRow>
        <FormRow>
          <FieldLabel>保証賞金</FieldLabel>
          <Input
            value={values.guaranteeText}
            disabled={disabled}
            onChange={(e) => set("guaranteeText", e.target.value)}
            placeholder="例: PHP 50,000,000 GTD"
          />
        </FormRow>
      </div>

      <ImagePicker
        label="大会画像・ロゴ"
        value={values.imageUrl}
        disabled={disabled}
        height="h-40"
        onUploaded={(url) => set("imageUrl", url)}
        onRemove={() => set("imageUrl", "")}
      />

      <FormRow>
        <FieldLabel>公式サイトのURL（任意）</FieldLabel>
        <Input
          value={values.detailUrl}
          disabled={disabled}
          onChange={(e) => set("detailUrl", e.target.value)}
          placeholder="https://..."
        />
        <p className="mt-1 text-[11px] text-[color:var(--ink-4)]">
          大会情報は閲覧用です。サイト内でのエントリーや座席予約は行いません。
        </p>
      </FormRow>

      <FormRow>
        <FieldLabel>概要（カード表示用・200文字以内）</FieldLabel>
        <Textarea
          value={values.summary}
          disabled={disabled}
          onChange={(e) => set("summary", e.target.value)}
          placeholder="カードに表示する短い説明"
        />
      </FormRow>

      <FormRow>
        <FieldLabel>本文（詳細用）</FieldLabel>
        <Textarea
          value={values.body}
          disabled={disabled}
          onChange={(e) => set("body", e.target.value)}
          placeholder="スケジュール、会場情報など"
        />
      </FormRow>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormRow>
          <FieldLabel required>ステータス</FieldLabel>
          <Select
            value={values.status}
            disabled={disabled}
            onChange={(e) => set("status", e.target.value as FormValues["status"])}
          >
            <option value="draft">下書き</option>
            <option value="active">公開中</option>
            <option value="archived">終了</option>
          </Select>
        </FormRow>
        <FormRow>
          <FieldLabel>並び順（同じ開催日のときに使用）</FieldLabel>
          <Input
            type="number"
            value={String(values.sortOrder)}
            disabled={disabled}
            onChange={(e) => set("sortOrder", Number(e.target.value) || 0)}
          />
        </FormRow>
      </div>
    </div>
  );
}

export default function AdminTournamentsPage() {
  const { data: sessionData, status } = useSession();
  const [items, setItems] = useState<TournamentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  const [addOpen, setAddOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<TournamentItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TournamentItem | null>(null);
  const [formValues, setFormValues] = useState<FormValues>(EMPTY_FORM);

  const fetchItems = useCallback(async () => {
    try {
      setItems(await getAdminTournaments());
    } catch {
      toast("大会情報の取得に失敗しました", "danger");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (status === "loading") return;
    setLoading(true);
    fetchItems();
  }, [status, fetchItems]);

  if (status !== "authenticated" || sessionData?.user?.role !== "admin") {
    return (
      <PageContainer>
        <p className="py-8 text-center text-[13px] text-[color:var(--ink-4)]">管理者としてログインしてください。</p>
      </PageContainer>
    );
  }

  function handleCreate() {
    startTransition(async () => {
      const result = await createTournament(formValues);
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      toast("大会を登録しました", "success");
      setAddOpen(false);
      await fetchItems();
    });
  }

  function handleUpdate() {
    if (!editTarget) return;
    startTransition(async () => {
      const result = await updateTournament(editTarget.id, formValues);
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      toast("更新しました", "success");
      setEditTarget(null);
      await fetchItems();
    });
  }

  function handleStatus(item: TournamentItem, next: FormValues["status"]) {
    startTransition(async () => {
      const result = await setTournamentStatus(item.id, next);
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      toast(next === "active" ? "公開しました" : "非公開にしました", "success");
      await fetchItems();
    });
  }

  function handleDelete() {
    if (!deleteTarget) return;
    startTransition(async () => {
      const result = await deleteTournament(deleteTarget.id);
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      toast("削除しました", "success");
      setDeleteTarget(null);
      await fetchItems();
    });
  }

  return (
    <PageContainer>
      <PageHeader
        title="大会情報"
        description="トップページと大会情報一覧に表示する海外大会を管理します（閲覧用。サイト内での申込は行いません）"
        actions={
          <Button
            size="sm"
            onClick={() => {
              setFormValues(EMPTY_FORM);
              setAddOpen(true);
            }}
          >
            + 新規登録
          </Button>
        }
      />

      {loading ? (
        <p className="py-8 text-center text-[13px] text-[color:var(--ink-4)]">読み込み中...</p>
      ) : (
        <DataTable paginated stickyActions>
          <THead>
            <TR>
              {/* 大会名が最優先。default 扱いだと 128px で「【サンプル】J…」しか読めず、
                  一方 wide 扱いの会場に 228px 余っていた */}
              <TH column="identity">大会名</TH>
              <TH className="hidden md:table-cell">開催地</TH>
              <TH className="hidden lg:table-cell" column="default">会場</TH>
              <TH column="datetime">開催期間</TH>
              <TH className="hidden lg:table-cell">Main Event</TH>
              <TH className="hidden lg:table-cell">保証賞金</TH>
              <TH>状態</TH>
              <TH className="w-[120px] text-right">操作</TH>
            </TR>
          </THead>
          <TBody>
            {items.length === 0 && (
              <EmptyRow colSpan={8}>大会が登録されていません</EmptyRow>
            )}
            {items.map((item) => (
              <TR key={item.id}>
                <TD>
                  <div className="max-w-[220px] truncate font-bold text-[color:var(--ink-1)]">{item.name}</div>
                  {item.summary && (
                    <div className="max-w-[220px] truncate text-[11px] text-[color:var(--ink-4)]">{item.summary}</div>
                  )}
                </TD>
                <TD className="hidden text-[12px] md:table-cell">{tournamentLocation(item)}</TD>
                <TD className="hidden max-w-[180px] truncate text-[12px] lg:table-cell">
                  {item.venueName ?? "-"}
                </TD>
                <TD className="text-[12px]">{formatTournamentPeriod(item.startDate, item.endDate)}</TD>
                <TD className="hidden text-[12px] lg:table-cell">{item.mainEventBuyIn ?? "-"}</TD>
                <TD className="hidden text-[12px] lg:table-cell">{item.guaranteeText ?? "-"}</TD>
                <TD>
                  <StatusTag tone={STATUS_TONE[item.status]}>{STATUS_LABEL[item.status]}</StatusTag>
                </TD>
                <TD className="text-right">
                  <div className="flex justify-end gap-1">
                    <button
                      type="button"
                      className="rounded px-2 py-1 text-[11px] font-bold text-[color:var(--info-ink)] transition-colors hover:bg-[color:var(--surface-6)] disabled:opacity-40"
                      disabled={isPending}
                      onClick={() => {
                        setFormValues(itemToForm(item));
                        setEditTarget(item);
                      }}
                    >
                      編集
                    </button>
                    <button
                      type="button"
                      className="rounded px-2 py-1 text-[11px] font-bold text-[color:var(--ink-3)] transition-colors hover:bg-[color:var(--surface-6)] disabled:opacity-40"
                      disabled={isPending}
                      onClick={() => handleStatus(item, item.status === "active" ? "draft" : "active")}
                    >
                      {item.status === "active" ? "非公開" : "公開"}
                    </button>
                    <button
                      type="button"
                      className="rounded px-2 py-1 text-[11px] font-bold text-[color:var(--danger-ink)] transition-colors hover:bg-[color:var(--tone-danger-bg)] disabled:opacity-40"
                      disabled={isPending}
                      onClick={() => setDeleteTarget(item)}
                    >
                      削除
                    </button>
                  </div>
                </TD>
              </TR>
            ))}
          </TBody>
        </DataTable>
      )}

      <Modal
        open={addOpen}
        onClose={() => {
          if (!isPending) setAddOpen(false);
        }}
        title="大会を新規登録"
        maxWidth="max-w-2xl"
        footer={
          <>
            <Button variant="ghost" disabled={isPending} onClick={() => setAddOpen(false)}>
              キャンセル
            </Button>
            <Button disabled={isPending} onClick={handleCreate}>
              {isPending ? "登録中..." : "登録する"}
            </Button>
          </>
        }
      >
        <TournamentForm values={formValues} onChange={setFormValues} disabled={isPending} />
      </Modal>

      <Modal
        open={editTarget !== null}
        onClose={() => {
          if (!isPending) setEditTarget(null);
        }}
        title="大会を編集"
        maxWidth="max-w-2xl"
        footer={
          <>
            <Button variant="ghost" disabled={isPending} onClick={() => setEditTarget(null)}>
              キャンセル
            </Button>
            <Button disabled={isPending} onClick={handleUpdate}>
              {isPending ? "保存中..." : "保存する"}
            </Button>
          </>
        }
      >
        <TournamentForm values={formValues} onChange={setFormValues} disabled={isPending} />
      </Modal>

      <ConfirmModal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="大会を削除しますか？"
        description={`「${deleteTarget?.name ?? ""}」を完全に削除します。この操作は取り消せません。`}
        confirmLabel="削除する"
        confirmVariant="danger"
      />
    </PageContainer>
  );
}
