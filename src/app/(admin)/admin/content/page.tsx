"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useSession } from "next-auth/react";
import {
  getAdminContent,
  createContent,
  updateContent,
  setContentStatus,
  deleteContent,
  type ContentItem,
} from "@/lib/actions/content";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal, ConfirmModal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Input, Select, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";

// ─── 定数 ─────────────────────────────────────────────────────────────────────

type FilterKey = "all" | "draft" | "active" | "archived";

const FILTER_LABELS: Record<FilterKey, string> = {
  all: "全件",
  draft: "下書き",
  active: "公開中",
  archived: "終了",
};

const STATUS_TONES: Record<string, "warning" | "success" | "neutral"> = {
  draft: "warning",
  active: "success",
  archived: "neutral",
};

const STATUS_LABELS: Record<string, string> = {
  draft: "下書き",
  active: "公開中",
  archived: "終了",
};

const KIND_LABELS: Record<string, string> = {
  promo: "プロモーション",
  ad: "広告",
};

const PLACEMENT_LABELS: Record<string, string> = {
  top_hero: "ヒーロー（最上部）",
  inline: "インライン（一覧中）",
};

function formatDate(iso: string | null) {
  if (!iso) return "-";
  return iso.replace(/-/g, "/");
}

// ─── フォーム初期値 ────────────────────────────────────────────────────────────

type FormValues = {
  kind: "promo" | "ad";
  title: string;
  summary: string;
  body: string;
  imageUrl: string;
  linkUrl: string;
  sponsor: string;
  placement: "top_hero" | "inline";
  displayStart: string;
  displayEnd: string;
  sortOrder: number;
  status: "draft" | "active" | "archived";
};

const EMPTY_FORM: FormValues = {
  kind: "promo",
  title: "",
  summary: "",
  body: "",
  imageUrl: "",
  linkUrl: "",
  sponsor: "",
  placement: "inline",
  displayStart: "",
  displayEnd: "",
  sortOrder: 1,
  status: "active",
};

function itemToForm(item: ContentItem): FormValues {
  return {
    kind: item.kind,
    title: item.title,
    summary: item.summary ?? "",
    body: item.body ?? "",
    imageUrl: item.imageUrl ?? "",
    linkUrl: item.linkUrl ?? "",
    sponsor: item.sponsor ?? "",
    placement: item.placement,
    displayStart: item.displayStart ?? "",
    displayEnd: item.displayEnd ?? "",
    sortOrder: item.sortOrder,
    status: item.status,
  };
}

// ─── フォームコンポーネント ────────────────────────────────────────────────────

function ContentForm({
  values,
  onChange,
}: {
  values: FormValues;
  onChange: (next: FormValues) => void;
}) {
  const set = (key: keyof FormValues, val: string | number) =>
    onChange({ ...values, [key]: val });

  return (
    <div className="space-y-4">
      {/* 種別 + ステータス */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormRow>
          <FieldLabel required>種別</FieldLabel>
          <Select value={values.kind} onChange={(e) => set("kind", e.target.value as "promo" | "ad")}>
            <option value="promo">プロモーション</option>
            <option value="ad">広告</option>
          </Select>
        </FormRow>
        <FormRow>
          <FieldLabel required>ステータス</FieldLabel>
          <Select value={values.status} onChange={(e) => set("status", e.target.value as FormValues["status"])}>
            <option value="draft">下書き</option>
            <option value="active">公開中</option>
            <option value="archived">終了</option>
          </Select>
        </FormRow>
      </div>

      {/* タイトル */}
      <FormRow>
        <FieldLabel required>タイトル</FieldLabel>
        <Input
          value={values.title}
          onChange={(e) => set("title", e.target.value)}
          placeholder="記事タイトルを入力"
        />
      </FormRow>

      {/* 要約 */}
      <FormRow>
        <FieldLabel>要約（カード表示用・200文字以内）</FieldLabel>
        <Input
          value={values.summary}
          onChange={(e) => set("summary", e.target.value)}
          placeholder="トップページのカードに表示する短い説明"
        />
      </FormRow>

      {/* 本文 */}
      <FormRow>
        <FieldLabel>本文（詳細ページ用）</FieldLabel>
        <Textarea
          value={values.body}
          onChange={(e) => set("body", e.target.value)}
          placeholder="詳細ページの本文。改行も使えます。"
          rows={5}
        />
      </FormRow>

      {/* 画像URL + リンクURL */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormRow>
          <FieldLabel>画像URL</FieldLabel>
          <Input
            value={values.imageUrl}
            onChange={(e) => set("imageUrl", e.target.value)}
            placeholder="https://..."
            type="url"
          />
        </FormRow>
        <FormRow>
          <FieldLabel>リンク先URL</FieldLabel>
          <Input
            value={values.linkUrl}
            onChange={(e) => set("linkUrl", e.target.value)}
            placeholder="https://..."
            type="url"
          />
        </FormRow>
      </div>

      {/* スポンサー名 + 配置 */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormRow>
          <FieldLabel>スポンサー名</FieldLabel>
          <Input
            value={values.sponsor}
            onChange={(e) => set("sponsor", e.target.value)}
            placeholder="例: ACME Ltd."
          />
        </FormRow>
        <FormRow>
          <FieldLabel required>表示位置</FieldLabel>
          <Select value={values.placement} onChange={(e) => set("placement", e.target.value as FormValues["placement"])}>
            <option value="inline">インライン（一覧中）</option>
            <option value="top_hero">ヒーロー（最上部）</option>
          </Select>
        </FormRow>
      </div>

      {/* 表示期間 */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormRow>
          <FieldLabel>公開日</FieldLabel>
          <Input
            type="date"
            value={values.displayStart}
            onChange={(e) => set("displayStart", e.target.value)}
          />
        </FormRow>
        <FormRow>
          <FieldLabel>公開終了日</FieldLabel>
          <Input
            type="date"
            value={values.displayEnd}
            onChange={(e) => set("displayEnd", e.target.value)}
          />
        </FormRow>
      </div>

      {/* 並び順 */}
      <FormRow>
        <FieldLabel required>並び順（小さい数字が優先）</FieldLabel>
        <Input
          type="number"
          min={1}
          max={999}
          value={values.sortOrder}
          onChange={(e) => set("sortOrder", Number(e.target.value))}
        />
      </FormRow>

      {/* 画像プレビュー */}
      {values.imageUrl && (
        <div className="rounded-[3px] border border-[#2A2E36] overflow-hidden">
          <p className="text-[10px] font-black tracking-[0.12em] text-[#6B7280] px-3 py-1.5 bg-[#16191F]">
            IMAGE PREVIEW
          </p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={values.imageUrl}
            alt="preview"
            className="w-full max-h-48 object-cover"
            onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
          />
        </div>
      )}
    </div>
  );
}

// ─── メインページ ─────────────────────────────────────────────────────────────

export default function AdminContentPage() {
  const { data: sessionData, status } = useSession();
  const [filter, setFilter] = useState<FilterKey>("all");
  const [items, setItems] = useState<ContentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  // モーダル管理
  const [addOpen, setAddOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<ContentItem | null>(null);
  const [unpublishTarget, setUnpublishTarget] = useState<ContentItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ContentItem | null>(null);

  // フォーム
  const [formValues, setFormValues] = useState<FormValues>(EMPTY_FORM);

  const fetchItems = useCallback(async () => {
    try {
      const data = await getAdminContent(filter);
      setItems(data);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    if (status === "loading") return;
    setLoading(true);
    fetchItems();
  }, [status, filter]);

  if (status !== "authenticated" || sessionData?.user?.role !== "admin") {
    return (
      <PageContainer>
        <p className="text-[13px] text-[#6B7280] py-8 text-center">管理者としてログインしてください。</p>
      </PageContainer>
    );
  }

  // ─── 新規作成 ────────────────────────────────────────────────────────────────

  function openAdd() {
    setFormValues(EMPTY_FORM);
    setAddOpen(true);
  }

  function handleCreate() {
    startTransition(async () => {
      const result = await createContent(formValues);
      if (result.success) {
        toast("コンテンツを作成しました", "success");
        setAddOpen(false);
        await fetchItems();
      } else {
        toast(result.error ?? "作成に失敗しました", "danger");
      }
    });
  }

  // ─── 編集 ─────────────────────────────────────────────────────────────────────

  function openEdit(item: ContentItem) {
    setEditTarget(item);
    setFormValues(itemToForm(item));
  }

  function handleUpdate() {
    if (!editTarget) return;
    startTransition(async () => {
      const result = await updateContent(editTarget.id, formValues);
      if (result.success) {
        toast("更新しました", "success");
        setEditTarget(null);
        await fetchItems();
      } else {
        toast(result.error ?? "更新に失敗しました", "danger");
      }
    });
  }

  // ─── ステータス変更 ───────────────────────────────────────────────────────────

  function handleStatusChange(item: ContentItem, newStatus: "draft" | "active" | "archived") {
    startTransition(async () => {
      const result = await setContentStatus(item.id, newStatus);
      if (result.success) {
        toast(newStatus === "draft" ? "非公開にしました" : "ステータスを変更しました", "success");
        if (newStatus === "draft") setUnpublishTarget(null);
        await fetchItems();
      } else {
        toast(result.error ?? "変更に失敗しました", "danger");
      }
    });
  }

  // ─── 削除 ─────────────────────────────────────────────────────────────────────

  function handleDelete() {
    if (!deleteTarget) return;
    startTransition(async () => {
      const result = await deleteContent(deleteTarget.id);
      if (result.success) {
        toast("削除しました", "info");
        setDeleteTarget(null);
        await fetchItems();
      } else {
        toast(result.error ?? "削除に失敗しました", "danger");
      }
    });
  }

  return (
    <PageContainer>
      <PageHeader
        title="コンテンツ管理"
        description="トップページに表示するプロモーション・広告を管理します"
        actions={
          <div className="flex flex-wrap gap-2">
            {(["all", "draft", "active", "archived"] as FilterKey[]).map((k) => (
              <Button
                key={k}
                size="sm"
                variant={filter === k ? "primary" : "secondary"}
                onClick={() => setFilter(k)}
              >
                {FILTER_LABELS[k]}
              </Button>
            ))}
            <Button size="sm" onClick={openAdd}>
              + 新規作成
            </Button>
          </div>
        }
      />

      {loading ? (
        <p className="text-[13px] text-[#6B7280] py-8 text-center">読み込み中...</p>
      ) : (
        <DataTable paginated stickyActions>
          <THead>
            <TR>
              <TH>タイトル</TH>
              <TH>種別</TH>
              <TH className="hidden sm:table-cell">配置</TH>
              <TH className="hidden md:table-cell">表示期間</TH>
              <TH className="hidden sm:table-cell text-center">並び</TH>
              <TH>状態</TH>
              <TH className="text-right w-[120px]">操作</TH>
            </TR>
          </THead>
          <TBody>
            {items.length === 0 && (
              <EmptyRow colSpan={7}>コンテンツがありません</EmptyRow>
            )}
            {items.map((item) => (
              <TR key={item.id}>
                <TD>
                  <div className="font-bold text-[#E5E7EB] max-w-[200px] truncate">
                    {item.title}
                  </div>
                  {item.summary && (
                    <div className="text-[11px] text-[#6B7280] max-w-[200px] truncate">
                      {item.summary}
                    </div>
                  )}
                </TD>
                <TD>
                  <span
                    className="inline-block rounded-full px-2 py-0.5 text-[10px] font-black"
                    style={{
                      background: item.kind === "ad" ? "rgba(255,200,0,0.12)" : "rgba(59,130,246,0.12)",
                      color: item.kind === "ad" ? "#b8860b" : "#93B5FF",
                    }}
                  >
                    {KIND_LABELS[item.kind]}
                  </span>
                </TD>
                <TD className="hidden sm:table-cell text-[12px]">{PLACEMENT_LABELS[item.placement]}</TD>
                <TD className="hidden md:table-cell text-[12px] tabular-nums">
                  {formatDate(item.displayStart)} 〜 {formatDate(item.displayEnd)}
                </TD>
                <TD className="hidden sm:table-cell tabular-nums text-center">{item.sortOrder}</TD>
                <TD>
                  <StatusTag tone={STATUS_TONES[item.status] ?? "neutral"}>
                    {STATUS_LABELS[item.status] ?? item.status}
                  </StatusTag>
                </TD>
                <TD className="text-right">
                  <div className="flex justify-end items-center gap-1">
                    {item.status !== "active" && (
                      <button
                        className="rounded px-2 py-1 text-[11px] font-bold transition-colors hover:bg-[#1e8c4a] disabled:opacity-40"
                        style={{ background: "#166534", color: "#86efac" }}
                        disabled={isPending}
                        onClick={() => handleStatusChange(item, "active")}
                      >
                        公開
                      </button>
                    )}
                    {item.status === "active" && (
                      <button
                        className="rounded px-2 py-1 text-[11px] font-bold transition-colors hover:bg-[#374151] disabled:opacity-40"
                        style={{ background: "#1F2937", color: "#9CA3AF" }}
                        disabled={isPending}
                        onClick={() => setUnpublishTarget(item)}
                      >
                        非公開
                      </button>
                    )}
                    <button
                      className="rounded px-2 py-1 text-[11px] font-bold transition-colors hover:bg-[#374151] disabled:opacity-40"
                      style={{ background: "#1F2937", color: "#D1D5DB" }}
                      disabled={isPending}
                      onClick={() => openEdit(item)}
                    >
                      編集
                    </button>
                    <button
                      className="rounded px-2 py-1 text-[11px] font-bold transition-colors hover:bg-[#7f1d1d] disabled:opacity-40"
                      style={{ background: "transparent", color: "#EF4444" }}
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

      {/* ─── 新規作成モーダル ─────────────────────────────────────────── */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="コンテンツを新規作成"
        maxWidth="max-w-2xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddOpen(false)}>キャンセル</Button>
            <Button disabled={isPending} onClick={handleCreate}>
              {isPending ? "作成中..." : "登録する"}
            </Button>
          </>
        }
      >
        <ContentForm values={formValues} onChange={setFormValues} />
      </Modal>

      {/* ─── 編集モーダル ─────────────────────────────────────────────── */}
      <Modal
        open={editTarget !== null}
        onClose={() => setEditTarget(null)}
        title="コンテンツを編集"
        maxWidth="max-w-2xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditTarget(null)}>キャンセル</Button>
            <Button disabled={isPending} onClick={handleUpdate}>
              {isPending ? "保存中..." : "保存する"}
            </Button>
          </>
        }
      >
        <ContentForm values={formValues} onChange={setFormValues} />
      </Modal>

      {/* ─── 非公開確認モーダル ───────────────────────────────────────── */}
      <ConfirmModal
        open={unpublishTarget !== null}
        onClose={() => setUnpublishTarget(null)}
        onConfirm={() =>
          unpublishTarget && handleStatusChange(unpublishTarget, "draft")
        }
        title="コンテンツを非公開にしますか？"
        description={`「${unpublishTarget?.title ?? ""}」を非公開にします。プレイヤー画面には表示されなくなります。`}
        confirmLabel="非公開にする"
      />

      {/* ─── 削除確認モーダル ─────────────────────────────────────────── */}
      <ConfirmModal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="コンテンツを削除しますか？"
        description={`「${deleteTarget?.title ?? ""}」を完全に削除します。この操作は取り消せません。`}
        confirmLabel="削除する"
        confirmVariant="danger"
      />
    </PageContainer>
  );
}
