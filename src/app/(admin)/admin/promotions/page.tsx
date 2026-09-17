"use client";

import { useState } from "react";
import { nanoid } from "nanoid";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal, ConfirmModal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Input, Select, Textarea } from "@/components/ui/input";
import { ImagePicker } from "@/components/ui/image-picker";
import { toast } from "@/components/ui/toaster";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import type { Promotion } from "@/lib/mock-store/types";

type Kind = Promotion["kind"];
type Placement = Promotion["placement"];
type PromoStatus = Promotion["status"];

// 配置は enum キーのまま表示すると日本語画面に top_hero / inline が出てしまうため、日本語ラベルを持たせる。
// ラベル文言は表示枠定義（@/lib/content-sections）に合わせる。
const PLACEMENT_LABELS: Record<Placement, string> = {
  top_hero: "最上部（ヒーロー）",
  sponsor: "スポンサー広告枠",
  topics: "トピックス",
  event: "イベント",
  other: "その他",
  inline: "本文内",
  sidebar: "サイドバー",
};

export default function AdminPromotionsPage() {
  const { state, setState } = useMockStore();
  const isAdmin = state.auth.role === "admin";

  const [editing, setEditing] = useState<Promotion | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<Promotion | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Promotion | null>(null);
  const [filter, setFilter] = useState<"all" | Kind>("all");

  const [kind, setKind] = useState<Kind>("promo");
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [body, setBody] = useState("");
  const [imageKey, setImageKey] = useState("");
  const [sponsorName, setSponsorName] = useState("");
  const [placement, setPlacement] = useState<Placement>("top_hero");
  const [displayStart, setDisplayStart] = useState("");
  const [displayEnd, setDisplayEnd] = useState("");
  const [period, setPeriod] = useState("");
  const [rooms, setRooms] = useState("");
  const [termsText, setTermsText] = useState("");
  const [sortOrder, setSortOrder] = useState<number>(1);
  const [status, setStatus] = useState<PromoStatus>("active");

  if (!isAdmin) return null;

  function resetForm() {
    setKind("promo");
    setTitle("");
    setSummary("");
    setBody("");
    setImageKey("");
    setSponsorName("");
    setPlacement("top_hero");
    setDisplayStart("");
    setDisplayEnd("");
    setPeriod("");
    setRooms("");
    setTermsText("");
    setSortOrder(state.promotions.length + 1);
    setStatus("active");
  }

  function openAdd() {
    resetForm();
    setAddOpen(true);
  }

  function openEdit(p: Promotion) {
    setEditing(p);
    setKind(p.kind);
    setTitle(p.title);
    setSummary(p.summary ?? "");
    setBody(p.body ?? "");
    setImageKey(p.imageKey ?? "");
    setSponsorName(p.sponsorName ?? "");
    setPlacement(p.placement);
    setDisplayStart(p.displayStart);
    setDisplayEnd(p.displayEnd);
    setPeriod(p.period ?? "");
    setRooms(p.rooms ?? "");
    setTermsText((p.terms ?? []).join("\n"));
    setSortOrder(p.sortOrder);
    setStatus(p.status);
  }

  function validate(): string | null {
    if (!title.trim()) return "タイトルを入力してください";
    if (!displayStart || !displayEnd) return "表示期間を入力してください";
    if (kind === "ad" && !sponsorName.trim()) return "広告枠はスポンサー名が必須です";
    return null;
  }

  function addPromo() {
    const err = validate();
    if (err) {
      toast(err, "warning");
      return;
    }
    const now = new Date().toISOString();
    const termsList = termsText
      .split("\n")
      .map((t) => t.trim())
      .filter(Boolean);
    const promo: Promotion = {
      id: `pr-${nanoid(8)}`,
      kind,
      title: title.trim(),
      summary: summary.trim() || undefined,
      body: body.trim() || undefined,
      imageKey: imageKey.trim() || undefined,
      sponsorName: sponsorName.trim() || undefined,
      placement,
      displayStart,
      displayEnd,
      period: period.trim() || undefined,
      rooms: rooms.trim() || undefined,
      terms: termsList.length > 0 ? termsList : undefined,
      sortOrder,
      status,
      createdAt: now,
    };
    setState((prev) => ({ ...prev, promotions: [...prev.promotions, promo] }));
    toast("登録しました", "success");
    setAddOpen(false);
    resetForm();
  }

  function saveEdit() {
    if (!editing) return;
    const err = validate();
    if (err) {
      toast(err, "warning");
      return;
    }
    const id = editing.id;
    const termsList = termsText
      .split("\n")
      .map((t) => t.trim())
      .filter(Boolean);
    setState((prev) => ({
      ...prev,
      promotions: prev.promotions.map((p) =>
        p.id === id
          ? {
              ...p,
              kind,
              title: title.trim(),
              summary: summary.trim() || undefined,
              body: body.trim() || undefined,
              imageKey: imageKey.trim() || undefined,
              sponsorName: sponsorName.trim() || undefined,
              placement,
              displayStart,
              displayEnd,
              period: period.trim() || undefined,
              rooms: rooms.trim() || undefined,
              terms: termsList.length > 0 ? termsList : undefined,
              sortOrder,
              status,
            }
          : p
      ),
    }));
    toast("保存しました", "success");
    setEditing(null);
    resetForm();
  }

  // アーカイブから戻す
  function activate(p: Promotion) {
    setState((prev) => ({
      ...prev,
      promotions: prev.promotions.map((x) =>
        x.id === p.id ? { ...x, status: "active" } : x
      ),
    }));
    toast(`${p.title} を公開しました`, "success");
  }

  // 一覧から完全に取り除く（アーカイブと違い復帰できない）
  function remove(p: Promotion) {
    setState((prev) => ({
      ...prev,
      promotions: prev.promotions.filter((x) => x.id !== p.id),
    }));
    toast(`${p.title} を削除しました`, "success");
    setDeleteTarget(null);
  }

  function archive(p: Promotion) {
    setState((prev) => ({
      ...prev,
      promotions: prev.promotions.map((x) =>
        x.id === p.id ? { ...x, status: "archived" } : x
      ),
    }));
    toast(`${p.title} をアーカイブしました`, "info");
    setArchiveTarget(null);
  }

  const items = state.promotions
    .filter((p) => (filter === "all" ? true : p.kind === filter))
    .sort((a, b) => a.sortOrder - b.sortOrder);

  return (
    <PageContainer>
      <PageHeader
        title="プロモ・広告コンテンツ"
        description="自社プロモーションと広告枠を1画面で管理します（種別で区別）"
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={filter === "all" ? "primary" : "secondary"}
              onClick={() => setFilter("all")}
            >
              全件
            </Button>
            <Button
              size="sm"
              variant={filter === "promo" ? "primary" : "secondary"}
              onClick={() => setFilter("promo")}
            >
              PROMO
            </Button>
            <Button
              size="sm"
              variant={filter === "ad" ? "primary" : "secondary"}
              onClick={() => setFilter("ad")}
            >
              AD
            </Button>
            <Button onClick={openAdd}>＋ 追加</Button>
          </div>
        }
      />

      <div
        className="mb-4 rounded-[3px] border border-[#F59E0B] bg-[#2A2415] px-4 py-3"
      >
        <p className="text-phrase text-[13px] font-bold text-[#FDE68A]">
          ここでの追加・編集・アーカイブは、あなたのブラウザにのみ保存され、サイトには公開されません。
        </p>
        <p className="mt-1 text-[12px] text-[#D1D5DB]">
          実際にプレイヤー画面へ公開するプロモ・広告は「コンテンツ管理」（/admin/content）で作成・編集してください。
        </p>
      </div>

      <DataTable paginated stickyActions>
        <THead>
          <TR>
            <TH className="w-12 text-right" style={{ whiteSpace: "nowrap", overflowWrap: "normal" }}>順</TH>
            <TH>種別</TH>
            <TH>タイトル</TH>
            <TH>配置</TH>
            <TH>スポンサー</TH>
            <TH>表示期間</TH>
            <TH>ステータス</TH>
            <TH className="text-right">操作</TH>
          </TR>
        </THead>
        <TBody>
          {items.length === 0 && <EmptyRow colSpan={8} />}
          {items.map((p) => (
            <TR key={p.id}>
              <TD className="text-right text-[12px] text-[color:var(--ink-3)]">{p.sortOrder}</TD>
              <TD>
                {p.kind === "promo" ? (
                  <StatusTag tone="success">PROMO</StatusTag>
                ) : (
                  <StatusTag tone="warning">AD</StatusTag>
                )}
              </TD>
              <TD>
                <div className="font-bold text-[color:var(--ink-1)]">{p.title}</div>
                <div className="text-[12px] text-[color:var(--ink-3)]">{p.body ?? ""}</div>
              </TD>
              <TD className="text-[12px]">{PLACEMENT_LABELS[p.placement]}</TD>
              <TD className="text-[12px]">{p.sponsorName ?? "-"}</TD>
              <TD className="text-[12px]">
                {p.displayStart}
                <br />〜 {p.displayEnd}
              </TD>
              <TD>
                {p.status === "active" && <StatusTag tone="success">公開中</StatusTag>}
                {p.status === "draft" && <StatusTag tone="warning">下書き</StatusTag>}
                {p.status === "archived" && <StatusTag tone="neutral">アーカイブ</StatusTag>}
              </TD>
              <TD className="text-right">
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="ghost" onClick={() => openEdit(p)}>
                    編集
                  </Button>
                  {p.status !== "archived" ? (
                    <Button size="sm" variant="secondary" onClick={() => setArchiveTarget(p)} title="無効化">
                      無効化
                    </Button>
                  ) : (
                    <Button size="sm" variant="secondary" onClick={() => activate(p)} title="有効化">
                      有効化
                    </Button>
                  )}
                  <button
                    type="button"
                    className="rounded px-2 py-1 text-[11px] font-bold text-[color:var(--danger-ink)] transition-colors hover:bg-[color:var(--tone-danger-bg)]"
                    onClick={() => setDeleteTarget(p)}
                  >
                    削除
                  </button>
                </div>
              </TD>
            </TR>
          ))}
        </TBody>
      </DataTable>

      <Modal
        open={addOpen || editing !== null}
        onClose={() => {
          setAddOpen(false);
          setEditing(null);
          resetForm();
        }}
        title={editing ? "プロモ/広告を編集" : "プロモ/広告を追加"}
        maxWidth="max-w-xl"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setAddOpen(false);
                setEditing(null);
                resetForm();
              }}
            >
              キャンセル
            </Button>
            <Button onClick={editing ? saveEdit : addPromo}>
              {editing ? "保存" : "追加"}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormRow>
            <FieldLabel required>種別</FieldLabel>
            <Select value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
              <option value="promo">PROMO（自社プロモ）</option>
              <option value="ad">AD（広告枠）</option>
            </Select>
          </FormRow>
          <FormRow>
            <FieldLabel required>ステータス</FieldLabel>
            <Select value={status} onChange={(e) => setStatus(e.target.value as PromoStatus)}>
              <option value="draft">下書き</option>
              <option value="active">公開</option>
              <option value="archived">アーカイブ</option>
            </Select>
          </FormRow>
        </div>
        <FormRow>
          <FieldLabel required>タイトル</FieldLabel>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} />
        </FormRow>
        <FormRow>
          <FieldLabel>要約（カード用 1-2行）</FieldLabel>
          <Textarea
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="カード表示で使う短い紹介文"
          />
        </FormRow>
        <FormRow>
          <FieldLabel>本文（詳細ページ）</FieldLabel>
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} />
        </FormRow>
        <FormRow>
          <FieldLabel>開催期間（表示用）</FieldLabel>
          <Input
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            placeholder="例: 2026.04.20 〜 2026.06.15"
          />
        </FormRow>
        {kind === "promo" && (
          <FormRow>
            <FieldLabel>対象店舗（任意）</FieldLabel>
            <Input
              value={rooms}
              onChange={(e) => setRooms(e.target.value)}
              placeholder="例: Solaire Poker Room / Metro Card Club"
            />
          </FormRow>
        )}
        <FormRow>
          <FieldLabel>注意事項（1行1項目）</FieldLabel>
          <Textarea
            value={termsText}
            onChange={(e) => setTermsText(e.target.value)}
            placeholder="プロモ申込（管理者承認）が完了していること&#10;必要に応じて対象店舗のプレイヤーズカード番号を登録"
          />
        </FormRow>
        <ImagePicker
          label="画像"
          value={imageKey}
          onUploaded={setImageKey}
          onRemove={() => setImageKey("")}
        />
        <FormRow>
          <FieldLabel required={kind === "ad"}>スポンサー名（広告枠は必須）</FieldLabel>
          <Input
            value={sponsorName}
            onChange={(e) => setSponsorName(e.target.value)}
            placeholder={kind === "ad" ? "例: JOPT" : "任意"}
          />
        </FormRow>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <FormRow>
            <FieldLabel required>配置</FieldLabel>
            <Select
              value={placement}
              onChange={(e) => setPlacement(e.target.value as Placement)}
            >
              {(Object.keys(PLACEMENT_LABELS) as Placement[]).map((key) => (
                <option key={key} value={key}>{PLACEMENT_LABELS[key]}</option>
              ))}
            </Select>
          </FormRow>
          <FormRow>
            <FieldLabel required>表示順</FieldLabel>
            <Input
              type="number"
              min={1}
              value={sortOrder}
              onChange={(e) => setSortOrder(Number(e.target.value))}
            />
          </FormRow>
          <FormRow>
            <FieldLabel>-</FieldLabel>
            <div className="text-[11px] text-[color:var(--ink-4)] h-11 flex items-center">
              kind={kind}
            </div>
          </FormRow>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormRow>
            <FieldLabel required>表示開始</FieldLabel>
            <Input
              type="date"
              value={displayStart}
              onChange={(e) => setDisplayStart(e.target.value)}
            />
          </FormRow>
          <FormRow>
            <FieldLabel required>表示終了</FieldLabel>
            <Input
              type="date"
              value={displayEnd}
              onChange={(e) => setDisplayEnd(e.target.value)}
            />
          </FormRow>
        </div>
      </Modal>

      <ConfirmModal
        open={archiveTarget !== null}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => archiveTarget && archive(archiveTarget)}
        title="アーカイブしますか？"
        description={`${archiveTarget?.title ?? ""} を非公開にします。`}
        confirmLabel="アーカイブ"
        confirmVariant="danger"
      />

      <ConfirmModal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && remove(deleteTarget)}
        title="完全に削除しますか？"
        description={`${deleteTarget?.title ?? ""} を一覧から削除します。この操作は取り消せません。`}
        confirmLabel="削除する"
        confirmVariant="danger"
      />
    </PageContainer>
  );
}
