"use client";

import {
  useCallback,
  useEffect,
  useId,
  useState,
  useTransition,
  type DragEvent,
} from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import {
  getAdminContent,
  createContent,
  updateContent,
  setContentStatus,
  deleteContent,
  purgeContent,
  type ContentItem,
  type PromotionPointGrant,
  type ContinuousTier,
} from "@/lib/actions/content";
import {
  getAdminContentSections,
  createContentSection,
  updateContentSection,
  deleteContentSection,
  reorderContentSections,
} from "@/lib/actions/content-sections";
import type { ContentSection } from "@/lib/content-sections";
import {
  getAdminNewsCategories,
  createNewsCategory,
  updateNewsCategory,
  deleteNewsCategory,
  reorderNewsCategories,
} from "@/lib/actions/news";
import type { NewsCategory } from "@/lib/news";
import { getRooms } from "@/lib/actions/master";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal, ConfirmModal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Input, Select, Textarea } from "@/components/ui/input";
import { ImagePicker, uploadImageFile } from "@/components/ui/image-picker";
import { toast } from "@/components/ui/toaster";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { DateRange } from "@/components/ui/date-range";
import { articlePlacement } from "@/lib/news";

// 数値入力。編集中は入力文字列をそのまま保持し、空にもできる（type="number"＋数値stateだと
// 「0が残って直接入力できない/50に上げるのにボタン連打」になる問題を解消）。
function NumberField({
  value,
  onChange,
  className,
  ariaLabel,
  placeholder,
}: {
  value: number;
  onChange: (n: number) => void;
  className?: string;
  ariaLabel?: string;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Input
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      placeholder={placeholder}
      className={className}
      value={draft ?? String(value ?? "")}
      onChange={(e) => {
        const raw = e.target.value;
        // 数字と小数点のみ許可（空文字・"." も編集途中として許容）
        if (raw !== "" && !/^\d*\.?\d*$/.test(raw)) return;
        setDraft(raw);
        const n = raw === "" || raw === "." ? 0 : Number(raw);
        if (!Number.isNaN(n)) onChange(n);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

// ─── 定数 ─────────────────────────────────────────────────────────────────────

type FilterKey = "all" | "draft" | "active" | "archived";
type KindFilter = "all" | "promo" | "ad" | "news" | "feature";
type Room = Awaited<ReturnType<typeof getRooms>>[number];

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
  promo: "会員限定特典",
  ad: "広告",
  news: "ニュース",
  feature: "特集",
};

// 分類（カテゴリー）を持つ種別。プロモ/広告は表示枠で分けるため対象外。
const CATEGORIZED_KINDS = ["news", "feature"] as const;

// トップページ用の表示枠。プレイヤーホーム用の枠とは選択肢を分ける。
const TOP_PAGE_SECTION_KEYS = ["featured_news", "latest_news", "features_guides"];
const FEATURED_NEWS_KEY = "featured_news";

function isCategorized(kind: string) {
  return (CATEGORIZED_KINDS as readonly string[]).includes(kind);
}

// ステータス=公開中でも、公開期間の外にあるコンテンツはプレイヤー画面に出ない。
// その状態を一覧で一目で分かるようにするバッジ判定。
// displayStart/displayEnd は "YYYY-MM-DD" 文字列（タイムゾーン差を避けるため文字列比較）。
function scheduleBadge(item: {
  status: string;
  displayStart?: string | null;
  displayEnd?: string | null;
}): { label: string; tone: "danger" | "warning" } | null {
  if (item.status !== "active") return null;
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  if (item.displayEnd && item.displayEnd < todayStr) return { label: "期間切れ", tone: "danger" };
  if (item.displayStart && item.displayStart > todayStr) return { label: "予約中", tone: "warning" };
  return null;
}

// 表示枠は管理者が編集・追加できるマスタ（ContentSection）。
// 旧値 inline や削除済みキーは受け皿の「その他(other)」として扱う。
const FALLBACK_PLACEMENT = "other";

function placementLabel(sections: ContentSection[], placement: string) {
  const hit = sections.find((section) => section.key === placement);
  if (hit) return hit.label;
  const fallback = sections.find((section) => section.key === FALLBACK_PLACEMENT);
  return fallback?.label ?? "その他";
}

function formatDate(iso: string | null) {
  if (!iso) return "-";
  return iso.replace(/-/g, "/");
}

// ─── フォーム初期値 ────────────────────────────────────────────────────────────

type FormValues = {
  kind: "promo" | "ad" | "news" | "feature";
  category: string; // NewsCategory.key（ニュース/特集のみ）
  title: string;
  summary: string;
  body: string;
  imageUrl: string;
  sponsor: string;
  placement: string; // ContentSection.key
  displayStart: string;
  displayEnd: string;
  sortOrder: number;
  status: "draft" | "active" | "archived";
  targetAllRooms: boolean;
  requiresPassport: boolean;
  requiresFlightTicket: boolean;
  targetRoomIds: string[];
  // 選択済み店舗の表示名(id→名前)。アーカイブ済みで店舗一覧に出ない店舗も
  // 編集画面に表示して外せるようにするために持つ。保存時はzodが無視する。
  targetRoomNames: Record<string, string>;
  // null = ポイント付与なし
  pointGrant: PromotionPointGrant | null;
};

// 全レート共通の累進条件。未設定（レート別の条件だけ）の時は空配列。
function commonContinuousTiers(grant: Extract<PromotionPointGrant, { type: "continuous" }>): ContinuousTier[] {
  return grant.tiers ?? (grant.pointsPerHour > 0 ? [{ minHours: 0, intervalMinutes: 60, points: grant.pointsPerHour }] : []);
}

const EMPTY_FORM: FormValues = {
  kind: "promo",
  category: "",
  title: "",
  summary: "",
  body: "",
  imageUrl: "",
  sponsor: "",
  placement: "other",
  displayStart: "",
  displayEnd: "",
  sortOrder: 1,
  status: "active",
  targetAllRooms: true,
  requiresPassport: true,
  requiresFlightTicket: true,
  targetRoomIds: [],
  targetRoomNames: {},
  pointGrant: { type: "continuous", pointsPerHour: 10, tiers: [{ minHours: 0, intervalMinutes: 60, points: 10 }] },
};

function itemToForm(item: ContentItem): FormValues {
  return {
    kind: item.kind,
    category: item.category ?? "",
    title: item.title,
    summary: item.summary ?? "",
    body: item.body ?? "",
    imageUrl: item.imageUrl ?? "",
    sponsor: item.sponsor ?? "",
    // 旧値 inline や削除済みキーは「その他(other)」に寄せて表示する
    placement: item.placement === "inline" ? FALLBACK_PLACEMENT : item.placement,
    displayStart: item.displayStart ?? "",
    displayEnd: item.displayEnd ?? "",
    sortOrder: item.sortOrder,
    status: item.status,
    targetAllRooms: item.targetAllRooms,
    requiresPassport: item.requiresPassport ?? true,
    requiresFlightTicket: item.requiresFlightTicket ?? true,
    targetRoomIds: item.targetRoomIds,
    targetRoomNames: Object.fromEntries(
      item.targetRoomIds.map((id, index) => [id, item.targetRoomNames[index] ?? id]),
    ),
    // 既存の付与なしプロモは付与なしのまま編集できるようにする。
    // ad→promo の種類変更で開いた時のため、プロモ以外は従来の初期値を入れておく。
    pointGrant: item.kind === "promo"
      ? item.pointGrant
      : { type: "continuous", pointsPerHour: 10, tiers: [{ minHours: 0, intervalMinutes: 60, points: 10 }] },
  };
}

// ─── フォームコンポーネント ────────────────────────────────────────────────────

function ContentForm({
  values,
  onChange,
  imageFile,
  onImageFileChange,
  rooms,
  sections,
  onManageSections,
  categories,
  onManageCategories,
  disabled,
}: {
  values: FormValues;
  onChange: (next: FormValues) => void;
  imageFile: File | null;
  onImageFileChange: (file: File | null) => void;
  rooms: Room[];
  sections: ContentSection[];
  onManageSections: () => void;
  categories: NewsCategory[];
  onManageCategories: () => void;
  disabled: boolean;
}) {
  const placementId = useId();
  const set = <Key extends keyof FormValues>(key: Key, val: FormValues[Key]) =>
    onChange({ ...values, [key]: val });

  const activeSections = sections.filter((section) => section.status === "active");
  // トップページ枠か（＝記事として入稿する枠か）。入力項目の出し分けに使う。
  const isTopSlot = TOP_PAGE_SECTION_KEYS.includes(values.placement);

  function toggleRoom(roomId: string) {
    const nextRoomIds = values.targetRoomIds.includes(roomId)
      ? values.targetRoomIds.filter((id) => id !== roomId)
      : [...values.targetRoomIds, roomId];
    set("targetRoomIds", nextRoomIds);
  }

  return (
    <div className="space-y-4">
      {/* 表示枠。ここで選んだ位置によって、以降の入力項目が変わる */}
        <FormRow>
          <div className="flex items-center justify-between gap-2">
            <FieldLabel required htmlFor={placementId}>表示枠（掲載する位置）</FieldLabel>
            <button
              type="button"
              data-allow-wrap="true"
              className="shrink text-right text-[11px] font-bold text-[color:var(--ink-3)] underline underline-offset-2 hover:text-[color:var(--ink-1)]"
              onClick={onManageSections}
            >
              枠を編集・追加
            </button>
          </div>
          {/* トップページ用とマイページ用をひとつのリストにまとめ、どちらの枠かが
              分かるようにグループ分けして表示する */}
          <Select
            id={placementId}
            value={values.placement}
            onChange={(e) => {
              const placement = e.target.value;
              const top = TOP_PAGE_SECTION_KEYS.includes(placement);
              // 枠に合わない種別が残らないよう寄せる。
              // トップページ枠は記事(ニュース/特集)、マイページ枠は特典/広告。
              const kind: FormValues["kind"] = top
                ? (isCategorized(values.kind) ? values.kind : "news")
                : (isCategorized(values.kind) ? "promo" : values.kind);
              onChange({
                ...values,
                // トップページ記事の枠は種別と注目チェックから決める
                placement: top ? articlePlacement(kind as "news" | "feature", false) : placement,
                kind,
                category: top ? values.category : "",
              });
            }}
          >
            <optgroup label="トップページ">
              {/* 掲載先（海外ポーカーニュース/特集）は種別、注目ニュースはチェックで選ぶ */}
              <option value={isTopSlot ? values.placement : "latest_news"}>記事（ニュース・特集）</option>
            </optgroup>
            <optgroup label="マイページ">
              {activeSections
                .filter((section) => !TOP_PAGE_SECTION_KEYS.includes(section.key))
                .map((section) => (
                  <option key={section.key} value={section.key}>
                    {section.label}
                  </option>
                ))}
            </optgroup>
            {!sections.some((section) => section.key === values.placement) && (
              <option value={values.placement}>{placementLabel(sections, values.placement)}</option>
            )}
          </Select>
          {isTopSlot && (
            <p className="mt-1 text-[11px] text-[color:var(--ink-3)]">
              種別「ニュース」は海外ポーカー最新ニュース、「特集」は特集欄に載ります。自社サービスの案内は「特集」にしてください。
            </p>
          )}
        </FormRow>

      {/* 種別 + ステータス（トップページ記事は種別の下に注目ニュースのチェック） */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormRow>
          <FieldLabel required>種別</FieldLabel>
          <Select
            value={values.kind}
            onChange={(e) => {
              const kind = e.target.value as FormValues["kind"];
              onChange({
                ...values,
                kind,
                // トップページ記事は種別に合わせて掲載先の枠を切り替える（注目チェックは保つ）
                placement: isTopSlot
                  ? articlePlacement(kind as "news" | "feature", values.placement === FEATURED_NEWS_KEY)
                  : values.placement,
                // 分類を持たない種別に切り替えたらカテゴリーは外す
                category: isCategorized(kind) ? values.category : "",
              });
            }}
          >
            {isTopSlot ? (
              <>
                <option value="news">ニュース</option>
                <option value="feature">特集</option>
              </>
            ) : (
              <>
                <option value="promo">会員限定特典</option>
                <option value="ad">広告</option>
              </>
            )}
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

      {isTopSlot && (
        <label className="flex items-start gap-2 text-[13px]">
          <input
            type="checkbox"
            className="mt-1"
            checked={values.placement === FEATURED_NEWS_KEY}
            onChange={(e) =>
              set("placement", articlePlacement(values.kind as "news" | "feature", e.target.checked))
            }
          />
          <span>
            <span className="font-bold">注目ニュースにも表示する</span>
            <span className="block text-[11px] text-[color:var(--ink-3)]">
              トップ上部の大きい枠に表示されます（{values.kind === "feature" ? "特集欄" : "海外ポーカー最新ニュース"}にも載ったまま）。複数ある場合は公開日が新しいものが使われます。
            </span>
          </span>
        </label>
      )}

      {/* タイトル */}
      <FormRow>
        <FieldLabel required>タイトル</FieldLabel>
        <Input
          value={values.title}
          onChange={(e) => set("title", e.target.value)}
          placeholder="記事タイトルを入力"
        />
      </FormRow>

      {!isTopSlot && values.kind === "promo" && (
        <div className="space-y-4">
          <FormRow>
            <FieldLabel required>対象店舗（開催会場）</FieldLabel>
            <div className="overflow-hidden rounded-[3px] border border-[color:var(--surface-5)] bg-[color:var(--surface-1)]">
            <div className="grid gap-2 border-b border-[color:var(--line)] p-3 sm:grid-cols-2">
              <label className="flex cursor-pointer items-center gap-3 rounded-[3px] bg-[color:var(--surface-4)] px-3 py-3">
                <input
                  type="radio"
                  name="content-room-scope"
                  checked={values.targetAllRooms}
                  onChange={() =>
                    onChange({ ...values, targetAllRooms: true, targetRoomIds: [] })
                  }
                  disabled={disabled}
                  className="h-4 w-4 accent-[color:var(--accent)]"
                />
                <span className="text-[13px] font-bold text-[color:var(--ink-1)]">全店舗</span>
              </label>
              <label className="flex cursor-pointer items-center gap-3 rounded-[3px] bg-[color:var(--surface-4)] px-3 py-3">
                <input
                  type="radio"
                  name="content-room-scope"
                  checked={!values.targetAllRooms}
                  onChange={() => set("targetAllRooms", false)}
                  disabled={disabled}
                  className="h-4 w-4 accent-[color:var(--accent)]"
                />
                <span className="text-[13px] font-bold text-[color:var(--ink-1)]">特定の店舗</span>
              </label>
            </div>

            {!values.targetAllRooms && (
              <div className="max-h-56 overflow-y-auto p-2">
                {rooms.length === 0 ? (
                  <p className="px-2 py-3 text-[12px] text-[color:var(--ink-4)]">
                    選択できる店舗がありません
                  </p>
                ) : (
                  rooms.map((room) => (
                    <label
                      key={room.id}
                      className="flex cursor-pointer items-center gap-3 rounded-[2px] px-2 py-2.5 hover:bg-[color:var(--surface-4)]"
                    >
                      <input
                        type="checkbox"
                        checked={values.targetRoomIds.includes(room.id)}
                        onChange={() => toggleRoom(room.id)}
                        disabled={disabled}
                        className="h-4 w-4 accent-[color:var(--accent)]"
                      />
                      <span className="text-[13px] text-[color:var(--ink-1)]">
                        {room.name}
                        <span className="ml-2 text-[11px] text-[color:var(--ink-4)]">
                          {room.country.name}
                        </span>
                      </span>
                    </label>
                  ))
                )}

                {/* 一覧に出ない選択済み店舗（アーカイブ済み・削除済み）。
                    見えないまま保存だけ弾かれるのを防ぐため、ここに出して外せるようにする。 */}
                {values.targetRoomIds
                  .filter((id) => !rooms.some((room) => room.id === id))
                  .map((id) => (
                    <label
                      key={id}
                      className="flex cursor-pointer items-center gap-3 rounded-[2px] px-2 py-2.5 hover:bg-[color:var(--surface-4)]"
                    >
                      <input
                        type="checkbox"
                        checked
                        onChange={() => toggleRoom(id)}
                        disabled={disabled}
                        className="h-4 w-4 accent-[color:var(--accent)]"
                      />
                      <span className="text-[13px] text-[color:var(--ink-3)]">
                        {values.targetRoomNames[id] ?? id}
                        <span className="ml-2 rounded-[2px] bg-[color:var(--tone-danger-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[color:var(--tone-danger-ink)]">
                          アーカイブ済み
                        </span>
                      </span>
                    </label>
                  ))}
              </div>
            )}
            </div>
            <p className="mt-1 text-[11px] text-[color:var(--ink-4)]">
              {values.targetAllRooms
                ? "会場：全店舗"
                : values.targetRoomIds.length === 0
                  ? "開催する店舗を1店舗以上選択してください"
                  : values.targetRoomIds.some((id) => rooms.some((room) => room.id === id))
                    ? `会場：${values.targetRoomIds.length}店舗を選択中`
                    : "選択中の店舗はすべてアーカイブ済みです。有効な店舗を選び直してください"}
            </p>
          </FormRow>

          <div className="rounded-[3px] border border-[#ff007f66] bg-[#ff007f0d] p-4">
            <div className="mb-3">
              <div className="text-[13px] font-black text-[color:var(--pink-ink)]">
                このプロモーションのポイント付与
              </div>
              <p className="mt-1 text-[11px] leading-5 text-[color:var(--ink-3)]">
                店舗共通ではなく、このプロモに申し込み、承認されたプレイヤーの稼働だけに適用します。
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormRow>
                <FieldLabel required>付与方式</FieldLabel>
                <Select
                  value={values.pointGrant?.type ?? "none"}
                  onChange={(event) => {
                    const type = event.target.value as PromotionPointGrant["type"] | "none";
                    set(
                      "pointGrant",
                      type === "none"
                        ? null
                        : type === "per_buyin"
                        ? { type: "per_buyin", rates: [{ rateLabel: "", pointsPerBuyin: 50 }] }
                        : type === "continuous"
                        ? { type: "continuous", pointsPerHour: 10, tiers: [{ minHours: 0, intervalMinutes: 60, points: 10 }] }
                        : { type: "achievement", requiredHours: 10, bonusPoints: 500, tiers: [{ requiredHours: 10, bonusPoints: 500 }] },
                    );
                  }}
                >
                  <option value="none">付与しない</option>
                  <option value="per_buyin">時限式（バイインごとに付与）</option>
                  <option value="continuous">稼働時間に応じて付与</option>
                  <option value="achievement">必要時間の達成時に一括付与</option>
                </Select>
              </FormRow>

              {values.pointGrant === null ? null : values.pointGrant.type === "per_buyin" ? (
                (() => {
                  const rates = values.pointGrant.rates;
                  const commit = (next: typeof rates) => set("pointGrant", { type: "per_buyin", rates: next });
                  return (
                    <div className="sm:col-span-2 space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <FieldLabel required>レートごとの付与ポイント</FieldLabel>
                        <Button type="button" size="sm" variant="secondary" onClick={() => commit([...rates, { rateLabel: "", pointsPerBuyin: rates[rates.length - 1]?.pointsPerBuyin ?? 50 }])}>＋ レートを追加</Button>
                      </div>
                      {rates.map((rate, index) => (
                        <div key={index} className="grid grid-cols-[1fr_1fr_auto] gap-2 rounded-[2px] border border-[#ffffff1a] p-2">
                          <Input
                            aria-label="レート"
                            placeholder="例: 33000 / 2-5（空欄はその他のレート）"
                            maxLength={40}
                            value={rate.rateLabel}
                            onChange={(event) => commit(rates.map((item, i) => i === index ? { ...item, rateLabel: event.target.value } : item))}
                          />
                          <NumberField value={rate.pointsPerBuyin} ariaLabel="1バイインにつきpt" onChange={(n) => commit(rates.map((item, i) => i === index ? { ...item, pointsPerBuyin: n } : item))} />
                          <Button type="button" size="sm" variant="ghost" disabled={rates.length === 1} onClick={() => commit(rates.filter((_, i) => i !== index))}>×</Button>
                        </div>
                      ))}
                      <div className="grid grid-cols-2 text-[10px] text-[color:var(--ink-3)]"><span>レート（テーブルのレートと同じ表記で入力。空欄はその他のレート）</span><span>1バイインにつき pt</span></div>
                    </div>
                  );
                })()
              ) : values.pointGrant.type === "continuous" ? (
                (() => {
                  const grant = values.pointGrant;
                  const commonTiers = commonContinuousTiers(grant);
                  const rateTiers = grant.rateTiers ?? [];
                  // 全レート共通の条件は任意。空の時は tiers を送らず、レート別の条件だけを保存する。
                  const commit = (tiers: ContinuousTier[], nextRateTiers: typeof rateTiers) =>
                    set("pointGrant", {
                      type: "continuous",
                      pointsPerHour: tiers[0] ? Math.round((60 / Math.max(1, tiers[0].intervalMinutes)) * tiers[0].points) : 0,
                      tiers: tiers.length > 0 ? tiers : undefined,
                      rateTiers: nextRateTiers,
                    });
                  const tierEditor = (tiers: ContinuousTier[], onChange: (next: ContinuousTier[]) => void, allowEmpty = false) => (
                    <>
                      {tiers.map((tier, index) => (
                        <div key={index} className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2 rounded-[2px] border border-[#ffffff1a] p-2">
                          <NumberField value={tier.minHours} ariaLabel="到達時間" onChange={(n) => onChange(tiers.map((item, i) => i === index ? { ...item, minHours: n } : item))} />
                          <NumberField value={tier.intervalMinutes} ariaLabel="付与間隔（分）" onChange={(n) => onChange(tiers.map((item, i) => i === index ? { ...item, intervalMinutes: n } : item))} />
                          <NumberField value={tier.points} ariaLabel="付与ポイント" onChange={(n) => onChange(tiers.map((item, i) => i === index ? { ...item, points: n } : item))} />
                          <Button type="button" size="sm" variant="ghost" disabled={!allowEmpty && tiers.length === 1} onClick={() => onChange(tiers.filter((_, i) => i !== index))}>×</Button>
                        </div>
                      ))}
                      <Button type="button" size="sm" variant="secondary" onClick={() => {
                        const last = tiers[tiers.length - 1];
                        onChange([...tiers, last
                          ? { minHours: last.minHours + 1, intervalMinutes: 10, points: last.points }
                          : { minHours: 0, intervalMinutes: 60, points: 10 }]);
                      }}>＋ 条件を追加</Button>
                      <div className="grid grid-cols-3 text-[10px] text-[color:var(--ink-3)]"><span>時間到達後</span><span>分ごとに</span><span>pt付与</span></div>
                    </>
                  );
                  return (
                    <div className="sm:col-span-2 space-y-3">
                      <FieldLabel>累進付与条件（全レート共通・任意）</FieldLabel>
                      {tierEditor(commonTiers, (next) => commit(next, rateTiers), true)}
                      {rateTiers.map((group, groupIndex) => (
                        <div key={groupIndex} className="space-y-2 rounded-[2px] border border-[#F9A8D466] p-2">
                          <div className="flex items-center gap-2">
                            <Input
                              aria-label="レート"
                              placeholder="例: 2-5 / 33000"
                              maxLength={40}
                              value={group.rateLabel}
                              onChange={(event) => commit(commonTiers, rateTiers.map((item, i) => i === groupIndex ? { ...item, rateLabel: event.target.value } : item))}
                            />
                            <span className="shrink-0 text-[11px] text-[color:var(--ink-3)]">のレートだけ</span>
                            <Button type="button" size="sm" variant="ghost" onClick={() => commit(commonTiers, rateTiers.filter((_, i) => i !== groupIndex))}>×</Button>
                          </div>
                          {tierEditor(group.tiers, (next) => commit(commonTiers, rateTiers.map((item, i) => i === groupIndex ? { ...item, tiers: next } : item)))}
                        </div>
                      ))}
                      <Button type="button" size="sm" variant="secondary" onClick={() => commit(commonTiers, [...rateTiers, { rateLabel: "", tiers: [{ minHours: 0, intervalMinutes: 60, points: 10 }] }])}>＋ レート別の条件を追加</Button>
                    </div>
                  );
                })()
              ) : (
                (() => {
                  const grant = values.pointGrant as Extract<PromotionPointGrant, { type: "achievement" }>;
                  const tiers = grant.tiers?.length
                    ? grant.tiers
                    : [{ requiredHours: grant.requiredHours, bonusPoints: grant.bonusPoints }];
                  const commit = (next: { requiredHours: number; bonusPoints: number }[]) =>
                    set("pointGrant", {
                      type: "achievement",
                      requiredHours: next[0]?.requiredHours ?? 0,
                      bonusPoints: next[0]?.bonusPoints ?? 0,
                      tiers: next,
                    });
                  return (
                    <div className="sm:col-span-2 space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <FieldLabel required>達成条件（複数設定可）</FieldLabel>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            const last = tiers[tiers.length - 1];
                            commit([...tiers, { requiredHours: (last?.requiredHours ?? 0) + 10, bonusPoints: last?.bonusPoints ?? 500 }]);
                          }}
                        >
                          ＋ 条件を追加
                        </Button>
                      </div>
                      {tiers.map((tier, index) => (
                        <div key={index} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2 rounded-[2px] border border-[#ffffff1a] p-2">
                          <NumberField
                            value={tier.requiredHours}
                            ariaLabel="達成に必要な稼働時間"
                            onChange={(n) => commit(tiers.map((t, i) => (i === index ? { ...t, requiredHours: n } : t)))}
                          />
                          <NumberField
                            value={tier.bonusPoints}
                            ariaLabel="達成時の付与ポイント"
                            onChange={(n) => commit(tiers.map((t, i) => (i === index ? { ...t, bonusPoints: n } : t)))}
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={tiers.length === 1}
                            onClick={() => commit(tiers.filter((_, i) => i !== index))}
                          >
                            ×
                          </Button>
                        </div>
                      ))}
                      <div className="grid grid-cols-[1fr_1fr_auto] text-[10px] text-[color:var(--ink-3)]">
                        <span>達成に必要な稼働時間</span>
                        <span>達成時の付与ポイント</span>
                        <span />
                      </div>
                    </div>
                  );
                })()
              )}
            </div>

            <div className="mt-3 rounded-[2px] bg-[#00000066] px-3 py-2 text-[12px] font-bold text-[#F9A8D4]">
              付与内容：
              {values.pointGrant === null
                ? "なし（申込・承認はできますが、ポイントは付与されません）"
                : values.pointGrant.type === "per_buyin"
                ? values.pointGrant.rates.map((rate, i) => <span key={i}>{i > 0 ? " / " : ""}{`${rate.rateLabel.trim() || "その他のレート"}: 1バイインにつき${rate.pointsPerBuyin}pt`}</span>)
                : values.pointGrant.type === "continuous"
                ? [
                    ...commonContinuousTiers(values.pointGrant).map((tier) => `${tier.minHours}時間達成後、${tier.intervalMinutes}分ごとに${tier.points}pt`),
                    ...(values.pointGrant.rateTiers ?? []).map((group) => `${group.rateLabel.trim() || "（レート未入力）"}: ${group.tiers.map((tier) => `${tier.minHours}時間達成後、${tier.intervalMinutes}分ごとに${tier.points}pt`).join("・")}`),
                  ].map((text, i) => <span key={i}>{i > 0 ? " / " : ""}{text}</span>)
                : (values.pointGrant.tiers ?? [{ requiredHours: values.pointGrant.requiredHours, bonusPoints: values.pointGrant.bonusPoints }]).map((t, i) => <span key={i}>{i > 0 ? " / " : ""}{`累計${t.requiredHours || 0}時間で${t.bonusPoints || 0}pt`}</span>)}
            </div>
          </div>
        </div>
      )}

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
          rows={14}
          // 入力量に合わせて欄が伸びる。長文は画面の7割で止めて欄内スクロール、右下で手動の伸縮もできる。
          className="min-h-[320px] max-h-[70vh] resize-y p-4 leading-7 [field-sizing:content]"
        />
      </FormRow>

      <ImagePicker
        value={values.imageUrl}
        file={imageFile}
        disabled={disabled}
        onFileSelect={onImageFileChange}
        onRemove={() => {
          onImageFileChange(null);
          set("imageUrl", "");
        }}
      />

      {/* スポンサー名（マイページ枠のみ）+ カテゴリー（トップページ枠のみ） */}
      {values.kind === "promo" && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormRow>
            <FieldLabel htmlFor="requires-passport">パスポートの提出</FieldLabel>
            <Select id="requires-passport" value={String(values.requiresPassport)} onChange={(e) => set("requiresPassport", e.target.value === "true")}>
              <option value="true">必須</option><option value="false">任意</option>
            </Select>
          </FormRow>
          <FormRow>
            <FieldLabel htmlFor="requires-flight">航空券の提出</FieldLabel>
            <Select id="requires-flight" value={String(values.requiresFlightTicket)} onChange={(e) => set("requiresFlightTicket", e.target.value === "true")}>
              <option value="true">必須</option><option value="false">任意</option>
            </Select>
          </FormRow>
        </div>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {!isTopSlot && (
        <FormRow>
          <FieldLabel>スポンサー名</FieldLabel>
          <Input
            value={values.sponsor}
            onChange={(e) => set("sponsor", e.target.value)}
            placeholder="例: ACME Ltd."
          />
        </FormRow>
        )}
        {isTopSlot && (
          <FormRow>
            <div className="flex items-center justify-between gap-2">
              <FieldLabel>カテゴリー</FieldLabel>
              <button
                type="button"
                data-allow-wrap="true"
                className="shrink text-right text-[11px] font-bold text-[color:var(--ink-3)] underline underline-offset-2 hover:text-[color:var(--ink-1)]"
                onClick={onManageCategories}
              >
                カテゴリーを編集・追加
              </button>
            </div>
            <Select value={values.category} onChange={(e) => set("category", e.target.value)}>
              <option value="">未分類</option>
              {categories
                .filter((category) => category.status === "active")
                .map((category) => (
                  <option key={category.key} value={category.key}>
                    {category.label}
                  </option>
                ))}
              {values.category && !categories.some((c) => c.key === values.category) && (
                <option value={values.category}>{values.category}（削除済み）</option>
              )}
            </Select>
          </FormRow>
        )}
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
    </div>
  );
}

// ─── 表示枠（セクション）管理モーダル ────────────────────────────────────────
//
// 「トピックス」「イベント」「その他」などの枠名を管理者が編集でき、枠の追加・
// 削除もできる。並び順はプレイヤーホームでのセクションの並びに反映される。
// 削除した枠のコンテンツは失わず「その他」へ移す。

type SectionDraft = { id: string; key: string; label: string; eyebrow: string; isSystem: boolean };

function SectionManagerModal({
  open,
  sections,
  onClose,
  onChanged,
}: {
  open: boolean;
  sections: ContentSection[];
  onClose: () => void;
  onChanged: () => Promise<void> | void;
}) {
  const [drafts, setDrafts] = useState<SectionDraft[]>([]);
  const [newLabel, setNewLabel] = useState("");
  const [newEyebrow, setNewEyebrow] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // モーダルを開くたびにサーバーの内容から編集用の下書きを作り直す
  useEffect(() => {
    if (!open) return;
    setDrafts(
      sections.map((section) => ({
        id: section.id,
        key: section.key,
        label: section.label,
        eyebrow: section.eyebrow ?? "",
        isSystem: section.isSystem,
      })),
    );
    setNewLabel("");
    setNewEyebrow("");
    setConfirmDeleteId(null);
  }, [open, sections]);

  function move(index: number, delta: number) {
    const next = [...drafts];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setDrafts(next);
  }

  function setDraft(id: string, patch: Partial<SectionDraft>) {
    setDrafts((current) => current.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  }

  // 追加/削除の直後は一覧を取り直して下書きを作り直すため、その前に編集内容を確定させる。
  // （そうしないと入力途中の名称変更が黙って消える）
  async function persistEdits() {
    if (drafts.some((d) => !d.label.trim())) {
      toast("枠の名称を入力してください", "warning");
      return false;
    }
    const original = new Map(sections.map((section) => [section.id, section]));
    for (const draft of drafts) {
      const before = original.get(draft.id);
      if (before && before.label === draft.label.trim() && (before.eyebrow ?? "") === draft.eyebrow.trim()) {
        continue;
      }
      const result = await updateContentSection(draft.id, {
        label: draft.label.trim(),
        eyebrow: draft.eyebrow.trim(),
      });
      if (!result.success) {
        toast(result.error, "danger");
        return false;
      }
    }
    const orderChanged = drafts.some((draft, index) => sections[index]?.id !== draft.id);
    if (orderChanged) {
      const result = await reorderContentSections(drafts.map((draft) => draft.id));
      if (!result.success) {
        toast(result.error, "danger");
        return false;
      }
    }
    return true;
  }

  async function handleSave() {
    setBusy(true);
    try {
      if (!(await persistEdits())) return;
      toast("表示枠を保存しました", "success");
      await onChanged();
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function handleAdd() {
    if (!newLabel.trim()) {
      toast("追加する枠の名称を入力してください", "warning");
      return;
    }
    setBusy(true);
    try {
      if (!(await persistEdits())) return;
      const result = await createContentSection({ label: newLabel.trim(), eyebrow: newEyebrow.trim() });
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      setNewLabel("");
      setNewEyebrow("");
      toast("表示枠を追加しました", "success");
      await onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: string) {
    setBusy(true);
    try {
      if (!(await persistEdits())) return;
      const result = await deleteContentSection(id);
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      toast(
        result.data.movedCount > 0
          ? `表示枠を削除し、${result.data.movedCount}件のコンテンツを「その他」へ移しました`
          : "表示枠を削除しました",
        "success",
      );
      setConfirmDeleteId(null);
      await onChanged();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title="表示枠を管理"
      maxWidth="max-w-2xl"
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            キャンセル
          </Button>
          <Button disabled={busy} onClick={handleSave}>
            {busy ? "保存中..." : "保存する"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-[12px] text-[color:var(--ink-3)]">
          プレイヤーホームとトップページに出るセクションです。名称と並び順を変更でき、枠の追加もできます。
          枠を削除すると、その枠のコンテンツは「その他」へ移ります。
        </p>

        <div className="space-y-2">
          {drafts.map((draft, index) => (
            <div
              key={draft.id}
              className="rounded-[6px] border p-3"
              style={{ borderColor: "rgba(var(--overlay-rgb),0.12)" }}
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <FieldLabel>枠の名称</FieldLabel>
                  <Input
                    value={draft.label}
                    disabled={busy}
                    onChange={(e) => setDraft(draft.id, { label: e.target.value })}
                    placeholder="例: トピックス"
                  />
                </div>
                <div className="w-full sm:w-[160px]">
                  <FieldLabel>英字ラベル（任意）</FieldLabel>
                  <Input
                    value={draft.eyebrow}
                    disabled={busy}
                    onChange={(e) => setDraft(draft.id, { eyebrow: e.target.value })}
                    placeholder="例: TOPICS"
                  />
                </div>
                <div className="flex items-center gap-1 pb-1">
                  <button
                    type="button"
                    className="rounded px-2 py-1 text-[12px] font-bold text-[color:var(--ink-3)] hover:bg-[color:var(--surface-6)] disabled:opacity-30"
                    disabled={busy || index === 0}
                    onClick={() => move(index, -1)}
                    aria-label="上へ"
                  >
                    ▲
                  </button>
                  <button
                    type="button"
                    className="rounded px-2 py-1 text-[12px] font-bold text-[color:var(--ink-3)] hover:bg-[color:var(--surface-6)] disabled:opacity-30"
                    disabled={busy || index === drafts.length - 1}
                    onClick={() => move(index, 1)}
                    aria-label="下へ"
                  >
                    ▼
                  </button>
                  {draft.isSystem ? (
                    <span className="px-2 text-[10px] font-bold text-[color:var(--ink-4)]">固定枠</span>
                  ) : confirmDeleteId === draft.id ? (
                    <span className="flex items-center gap-1">
                      <button
                        type="button"
                        className="rounded px-2 py-1 text-[11px] font-bold text-[color:var(--danger-ink)] hover:bg-[color:var(--tone-danger-bg)] disabled:opacity-40"
                        disabled={busy}
                        onClick={() => handleDelete(draft.id)}
                      >
                        削除する
                      </button>
                      <button
                        type="button"
                        className="rounded px-2 py-1 text-[11px] font-bold text-[color:var(--ink-3)] hover:bg-[color:var(--surface-6)]"
                        disabled={busy}
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        やめる
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="rounded px-2 py-1 text-[11px] font-bold text-[color:var(--danger-ink)] hover:bg-[color:var(--tone-danger-bg)] disabled:opacity-40"
                      disabled={busy}
                      onClick={() => setConfirmDeleteId(draft.id)}
                    >
                      削除
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="rounded-[6px] border border-dashed p-3" style={{ borderColor: "rgba(var(--overlay-rgb),0.18)" }}>
          <p className="mb-2 text-[11px] font-black tracking-[0.14em] text-[color:var(--ink-3)]">枠を追加</p>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1">
              <FieldLabel>枠の名称</FieldLabel>
              <Input
                value={newLabel}
                disabled={busy}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="例: 大会情報"
              />
            </div>
            <div className="w-full sm:w-[160px]">
              <FieldLabel>英字ラベル（任意）</FieldLabel>
              <Input
                value={newEyebrow}
                disabled={busy}
                onChange={(e) => setNewEyebrow(e.target.value)}
                placeholder="例: TOURNAMENT"
              />
            </div>
            <Button size="sm" variant="ghost" disabled={busy} onClick={handleAdd}>
              追加
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

// ─── ニュース/特集のカテゴリー管理モーダル ──────────────────────────────────
//
// 「海外大会」「日本人プレイヤー」などの分類名を管理者が編集でき、追加・削除も
// できる。並び順はトップページの絞り込みタブの並びに反映される。
// 削除しても記事は消えず「未分類」に戻るだけ。

type CategoryDraft = { id: string; label: string };

function CategoryManagerModal({
  open,
  categories,
  onClose,
  onChanged,
}: {
  open: boolean;
  categories: NewsCategory[];
  onClose: () => void;
  onChanged: () => Promise<void> | void;
}) {
  const [drafts, setDrafts] = useState<CategoryDraft[]>([]);
  const [newLabel, setNewLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDrafts(categories.map((c) => ({ id: c.id, label: c.label })));
    setNewLabel("");
    setConfirmDeleteId(null);
  }, [open, categories]);

  function move(index: number, delta: number) {
    const next = [...drafts];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setDrafts(next);
  }

  // 追加/削除の直後は一覧を取り直して下書きを作り直すため、その前に編集内容を確定させる
  async function persistEdits() {
    if (drafts.some((d) => !d.label.trim())) {
      toast("カテゴリー名を入力してください", "warning");
      return false;
    }
    const original = new Map(categories.map((c) => [c.id, c]));
    for (const draft of drafts) {
      if (original.get(draft.id)?.label === draft.label.trim()) continue;
      const result = await updateNewsCategory(draft.id, { label: draft.label.trim() });
      if (!result.success) {
        toast(result.error, "danger");
        return false;
      }
    }
    if (drafts.some((draft, index) => categories[index]?.id !== draft.id)) {
      const result = await reorderNewsCategories(drafts.map((d) => d.id));
      if (!result.success) {
        toast(result.error, "danger");
        return false;
      }
    }
    return true;
  }

  async function handleSave() {
    setBusy(true);
    try {
      if (!(await persistEdits())) return;
      toast("カテゴリーを保存しました", "success");
      await onChanged();
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function handleAdd() {
    if (!newLabel.trim()) {
      toast("追加するカテゴリー名を入力してください", "warning");
      return;
    }
    setBusy(true);
    try {
      if (!(await persistEdits())) return;
      const result = await createNewsCategory({ label: newLabel.trim() });
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      setNewLabel("");
      toast("カテゴリーを追加しました", "success");
      await onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: string) {
    setBusy(true);
    try {
      if (!(await persistEdits())) return;
      const result = await deleteNewsCategory(id);
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      toast(
        result.data.clearedCount > 0
          ? `カテゴリーを削除し、${result.data.clearedCount}件の記事を未分類に戻しました`
          : "カテゴリーを削除しました",
        "success",
      );
      setConfirmDeleteId(null);
      await onChanged();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title="ニュース・特集のカテゴリーを管理"
      maxWidth="max-w-2xl"
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            キャンセル
          </Button>
          <Button disabled={busy} onClick={handleSave}>
            {busy ? "保存中..." : "保存する"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-[12px] text-[color:var(--ink-3)]">
          トップページと最新ニュース一覧の絞り込みタブに使われます。並び順もそのまま反映されます。
          カテゴリーを削除しても記事は消えず、未分類に戻ります。
        </p>

        <div className="space-y-2">
          {drafts.map((draft, index) => (
            <div
              key={draft.id}
              className="flex flex-col gap-2 rounded-[6px] border p-3 sm:flex-row sm:items-end"
              style={{ borderColor: "rgba(var(--overlay-rgb),0.12)" }}
            >
              <div className="flex-1">
                <FieldLabel>カテゴリー名</FieldLabel>
                <Input
                  value={draft.label}
                  disabled={busy}
                  onChange={(e) =>
                    setDrafts((cur) => cur.map((d) => (d.id === draft.id ? { ...d, label: e.target.value } : d)))
                  }
                  placeholder="例: 海外大会"
                />
              </div>
              <div className="flex items-center gap-1 pb-1">
                <button
                  type="button"
                  className="rounded px-2 py-1 text-[12px] font-bold text-[color:var(--ink-3)] hover:bg-[color:var(--surface-6)] disabled:opacity-30"
                  disabled={busy || index === 0}
                  onClick={() => move(index, -1)}
                  aria-label="上へ"
                >
                  ▲
                </button>
                <button
                  type="button"
                  className="rounded px-2 py-1 text-[12px] font-bold text-[color:var(--ink-3)] hover:bg-[color:var(--surface-6)] disabled:opacity-30"
                  disabled={busy || index === drafts.length - 1}
                  onClick={() => move(index, 1)}
                  aria-label="下へ"
                >
                  ▼
                </button>
                {confirmDeleteId === draft.id ? (
                  <span className="flex items-center gap-1">
                    <button
                      type="button"
                      className="rounded px-2 py-1 text-[11px] font-bold text-[color:var(--danger-ink)] hover:bg-[color:var(--tone-danger-bg)] disabled:opacity-40"
                      disabled={busy}
                      onClick={() => handleDelete(draft.id)}
                    >
                      削除する
                    </button>
                    <button
                      type="button"
                      className="rounded px-2 py-1 text-[11px] font-bold text-[color:var(--ink-3)] hover:bg-[color:var(--surface-6)]"
                      disabled={busy}
                      onClick={() => setConfirmDeleteId(null)}
                    >
                      やめる
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    className="rounded px-2 py-1 text-[11px] font-bold text-[color:var(--danger-ink)] hover:bg-[color:var(--tone-danger-bg)] disabled:opacity-40"
                    disabled={busy}
                    onClick={() => setConfirmDeleteId(draft.id)}
                  >
                    削除
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="rounded-[6px] border border-dashed p-3" style={{ borderColor: "rgba(var(--overlay-rgb),0.18)" }}>
          <p className="mb-2 text-[11px] font-black tracking-[0.14em] text-[color:var(--ink-3)]">カテゴリーを追加</p>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1">
              <FieldLabel>カテゴリー名</FieldLabel>
              <Input
                value={newLabel}
                disabled={busy}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="例: マカオ"
              />
            </div>
            <Button size="sm" variant="ghost" disabled={busy} onClick={handleAdd}>
              追加
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

// ─── メインページ ─────────────────────────────────────────────────────────────

export default function AdminContentPage() {
  const { data: sessionData, status } = useSession();
  const [filter, setFilter] = useState<FilterKey>("all");
  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [items, setItems] = useState<ContentItem[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [sections, setSections] = useState<ContentSection[]>([]);
  const [sectionsOpen, setSectionsOpen] = useState(false);
  const [categories, setCategories] = useState<NewsCategory[]>([]);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  // モーダル管理
  const [addOpen, setAddOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<ContentItem | null>(null);
  const [unpublishTarget, setUnpublishTarget] = useState<ContentItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ContentItem | null>(null);
  const [purgeTarget, setPurgeTarget] = useState<ContentItem | null>(null);

  // フォーム
  const [formValues, setFormValues] = useState<FormValues>(EMPTY_FORM);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const formBusy = isPending || uploadingImage;

  const visibleItems = items.filter((item) => kindFilter === "all" || item.kind === kindFilter);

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

  const fetchSections = useCallback(async () => {
    try {
      setSections(await getAdminContentSections());
    } catch {
      toast("表示枠の取得に失敗しました", "danger");
    }
  }, []);

  const fetchCategories = useCallback(async () => {
    try {
      setCategories(await getAdminNewsCategories());
    } catch {
      toast("カテゴリーの取得に失敗しました", "danger");
    }
  }, []);

  useEffect(() => {
    if (status !== "authenticated" || sessionData?.user?.role !== "admin") return;
    getRooms()
      .then(setRooms)
      .catch(() => toast("店舗情報の取得に失敗しました", "danger"));
    fetchSections();
    fetchCategories();
  }, [sessionData?.user?.role, status, fetchSections, fetchCategories]);

  if (status !== "authenticated" || sessionData?.user?.role !== "admin") {
    return (
      <PageContainer>
        <p className="text-[13px] text-[color:var(--ink-4)] py-8 text-center">管理者としてログインしてください。</p>
      </PageContainer>
    );
  }

  // ─── 新規作成 ────────────────────────────────────────────────────────────────

  function openAdd() {
    setFormValues(EMPTY_FORM);
    setImageFile(null);
    setAddOpen(true);
  }

  async function formValuesWithUploadedImage(): Promise<FormValues | null> {
    if (!imageFile) return formValues;

    setUploadingImage(true);
    try {
      const imageUrl = await uploadImageFile(imageFile);
      const nextValues = { ...formValues, imageUrl };
      setFormValues(nextValues);
      setImageFile(null);
      return nextValues;
    } catch (error) {
      toast(
        error instanceof Error ? error.message : "画像のアップロードに失敗しました",
        "danger",
      );
      return null;
    } finally {
      setUploadingImage(false);
    }
  }

  function validateTargetRooms(values: FormValues) {
    if (values.kind === "promo" && !values.targetAllRooms) {
      if (values.targetRoomIds.length === 0) {
        toast("対象店舗を1店舗以上選択してください", "warning");
        return false;
      }
      // 選択済みでもアーカイブ済み店舗しか無いとサーバー側で弾かれるため、ここで止める
      if (!values.targetRoomIds.some((id) => rooms.some((room) => room.id === id))) {
        toast("選択中の店舗はすべてアーカイブ済みです。有効な店舗を選び直してください", "warning");
        return false;
      }
    }
    if (values.kind === "promo" && values.pointGrant) {
      if (values.pointGrant.type === "per_buyin") {
        const rates = values.pointGrant.rates;
        if (rates.some((rate) => !Number.isInteger(rate.pointsPerBuyin) || rate.pointsPerBuyin < 1 || rate.pointsPerBuyin > 1_000_000)) {
          toast("1バイインのポイントは1〜1000000の整数で入力してください", "warning");
          return false;
        }
        const labels = rates.map((rate) => rate.rateLabel.trim());
        if (new Set(labels).size !== labels.length) {
          toast("同じレートが複数あります", "warning");
          return false;
        }
      }
      if (values.pointGrant.type === "continuous") {
        const labels = (values.pointGrant.rateTiers ?? []).map((group) => group.rateLabel.trim());
        if (labels.some((label) => !label) || new Set(labels).size !== labels.length) {
          toast("レート別の条件のレートを重複なく入力してください", "warning");
          return false;
        }
      }
      if (values.pointGrant.type === "continuous") {
        const groups = [commonContinuousTiers(values.pointGrant), ...(values.pointGrant.rateTiers ?? []).map((group) => group.tiers)];
        if (groups.every((tiers) => tiers.length === 0)) {
          toast("全レート共通かレート別の条件を1つ以上入力してください", "warning");
          return false;
        }
        if (groups.flat().some((tier) => tier.intervalMinutes <= 0 || tier.points <= 0)) {
          toast("付与間隔と付与ポイントを1以上で入力してください", "warning");
          return false;
        }
      }
      if (values.pointGrant.type === "achievement") {
        const tiers = values.pointGrant.tiers?.length
          ? values.pointGrant.tiers
          : [{ requiredHours: values.pointGrant.requiredHours, bonusPoints: values.pointGrant.bonusPoints }];
        if (tiers.some((t) => t.requiredHours <= 0 || t.bonusPoints <= 0)) {
          toast("各達成条件の稼働時間と付与ポイントを1以上で入力してください", "warning");
          return false;
        }
      }
    }
    return true;
  }

  function handleCreate() {
    if (!validateTargetRooms(formValues)) return;
    startTransition(async () => {
      const nextValues = await formValuesWithUploadedImage();
      if (!nextValues) return;

      const result = await createContent(nextValues);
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
    setImageFile(null);
  }

  function handleUpdate() {
    if (!editTarget) return;
    if (!validateTargetRooms(formValues)) return;
    startTransition(async () => {
      const nextValues = await formValuesWithUploadedImage();
      if (!nextValues) return;

      const result = await updateContent(editTarget.id, nextValues);
      if (result.success) {
        toast("更新しました", "success");
        setEditTarget(null);
        await fetchItems();
      } else {
        toast(result.error ?? "更新に失敗しました", "danger");
      }
    });
  }

  function handleDuplicate(item: ContentItem) {
    startTransition(async () => {
      const source = itemToForm(item);
      const result = await createContent({
        ...source,
        title: `${source.title}（複製）`,
        status: "draft",
        sortOrder: Math.min(999, source.sortOrder + 1),
      });
      if (!result.success) {
        toast(result.error ?? "複製に失敗しました", "danger");
        return;
      }
      toast("コンテンツを複製しました（非公開で作成）", "success");
      await fetchItems();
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
        toast("公開を終了しました", "info");
        setDeleteTarget(null);
        await fetchItems();
      } else {
        toast(result.error ?? "削除に失敗しました", "danger");
      }
    });
  }

  function handlePurge() {
    if (!purgeTarget) return;
    startTransition(async () => {
      const result = await purgeContent(purgeTarget.id);
      if (result.success) {
        toast("削除しました", "info");
        setPurgeTarget(null);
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
            {(["all", "promo", "ad", "news", "feature"] as KindFilter[]).map((k) => (
              <Button
                key={k}
                size="sm"
                variant={kindFilter === k ? "primary" : "secondary"}
                onClick={() => setKindFilter(k)}
              >
                {k === "all" ? "全種別" : KIND_LABELS[k]}
              </Button>
            ))}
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
            <Button size="sm" variant="ghost" onClick={() => setSectionsOpen(true)}>
              表示枠を管理
            </Button>
            <Button size="sm" onClick={openAdd}>
              + 新規作成
            </Button>
          </div>
        }
      />

      {loading ? (
        <p className="text-[13px] text-[color:var(--ink-4)] py-8 text-center">読み込み中...</p>
      ) : (
        <DataTable paginated stickyActions className="content-list-table">
          <THead>
            <TR>
              <TH column="identity">タイトル</TH>
              <TH>種別</TH>
              <TH className="hidden md:table-cell">対象店舗</TH>
              <TH className="hidden lg:table-cell">ポイント付与</TH>
              {/* カテゴリー名は「海外ポーカーガイド」など長いので幅を確保する */}
              <TH className="hidden sm:table-cell" column="wide">配置</TH>
              <TH className="hidden md:table-cell">表示期間</TH>
              <TH className="hidden sm:table-cell text-center">並び</TH>
              <TH>状態</TH>
              <TH className="text-right min-w-[160px]">操作</TH>
            </TR>
          </THead>
          <TBody>
            {visibleItems.length === 0 && (
              <EmptyRow colSpan={9}>コンテンツがありません</EmptyRow>
            )}
            {visibleItems.map((item) => (
              <TR key={item.id}>
                <TD>
                  {/* 幅は列側(content-list-table identity)で決める。200px 固定だと
                      列に余裕があってもタイトルが「QA release chec…」で切れる */}
                  <div className="truncate font-bold text-[color:var(--ink-1)]">
                    {item.title}
                  </div>
                  {item.summary && (
                    <div className="truncate text-[11px] text-[color:var(--ink-4)]">
                      {item.summary}
                    </div>
                  )}
                </TD>
                <TD>
                  <span
                    className="inline-block rounded-full px-2 py-0.5 text-[10px] font-black"
                    style={{
                      background: item.kind === "ad" ? "rgba(255,200,0,0.12)" : "rgba(59,130,246,0.12)",
                      color: item.kind === "ad" ? "#b8860b" : "var(--info-ink)",
                    }}
                  >
                    {KIND_LABELS[item.kind]}
                  </span>
                </TD>
                <TD className="hidden max-w-[220px] md:table-cell">
                  <span className="text-[11px] text-[color:var(--ink-3)]">
                    {item.kind === "ad"
                      ? "-"
                      : item.targetAllRooms
                        ? "全店舗"
                        : item.targetRoomNames.join("、") || "未設定（編集してください）"}
                  </span>
                </TD>
                <TD className="hidden lg:table-cell">
                  <span className="text-[11px] font-bold text-[color:var(--pink-ink)]">
                    {item.kind === "ad" || !item.pointGrant
                      ? "-"
                      : item.pointGrant.type === "per_buyin"
                        ? `時限式 ${item.pointGrant.rates.length}レート`
                      : item.pointGrant.type === "continuous"
                        ? item.pointGrant.pointsPerHour > 0
                          ? `1時間ごと ${item.pointGrant.pointsPerHour}pt`
                          : `レート別 ${item.pointGrant.rateTiers?.length ?? 0}件`
                        : `${item.pointGrant.requiredHours}時間達成 ${item.pointGrant.bonusPoints}pt`}
                  </span>
                </TD>
                <TD className="hidden sm:table-cell text-[12px]">
                  {isCategorized(item.kind)
                    ? categories.find((c) => c.key === item.category)?.label ?? "未分類"
                    : placementLabel(sections, item.placement)}
                  {item.placement === FEATURED_NEWS_KEY && (
                    <span className="ml-1 whitespace-nowrap font-bold text-[color:var(--pink-ink)]">・注目</span>
                  )}
                </TD>
                <TD className="hidden md:table-cell text-[12px] tabular-nums">
                  {item.displayStart || item.displayEnd ? (
                    <DateRange start={formatDate(item.displayStart)} end={formatDate(item.displayEnd)} />
                  ) : (
                    "-"
                  )}
                </TD>
                <TD className="hidden sm:table-cell tabular-nums text-center">{item.sortOrder}</TD>
                <TD>
                  <div className="flex flex-col items-start gap-1">
                    <StatusTag tone={STATUS_TONES[item.status] ?? "neutral"}>
                      {STATUS_LABELS[item.status] ?? item.status}
                    </StatusTag>
                    {(() => {
                      const badge = scheduleBadge(item);
                      return badge ? (
                        <StatusTag tone={badge.tone}>{badge.label}</StatusTag>
                      ) : null;
                    })()}
                  </div>
                </TD>
                <TD className="text-right">
                  <div className="flex justify-end items-center gap-1">
                    {item.kind === "promo" && (
                      <Link href={`/admin/content/${item.id}/report`}>
                        <button
                          className="rounded px-2 py-1 text-[11px] font-bold transition-colors hover:bg-[#ff007f]/20 disabled:opacity-40"
                          style={{ background: "rgba(255, 0, 127, 0.12)", color: "var(--pink-ink)" }}
                        >
                          レポート
                        </button>
                      </Link>
                    )}
                    {item.status !== "active" && (
                      <button
                        className="rounded px-2 py-1 text-[11px] font-bold transition-colors hover:bg-[#1e8c4a] disabled:opacity-40"
                        style={{ background: "#166534", color: "#86EFAC" }}
                        disabled={isPending}
                        onClick={() => handleStatusChange(item, "active")}
                      >
                        公開
                      </button>
                    )}
                    {item.status === "active" && (
                      <button
                        className="rounded px-2 py-1 text-[11px] font-bold transition-colors hover:bg-[color:var(--surface-5)] disabled:opacity-40"
                        style={{ background: "var(--surface-6)", color: "var(--ink-3)" }}
                        disabled={isPending}
                        onClick={() => setUnpublishTarget(item)}
                      >
                        非公開
                      </button>
                    )}
                    <button
                      className="rounded px-2 py-1 text-[11px] font-bold transition-colors hover:bg-[#1D4ED8] disabled:opacity-40"
                      style={{ background: "#1E3A8A", color: "#BFDBFE" }}
                      disabled={isPending}
                      onClick={() => handleDuplicate(item)}
                    >
                      複製
                    </button>
                    <button
                      className="rounded px-2 py-1 text-[11px] font-bold transition-colors hover:bg-[color:var(--surface-5)] disabled:opacity-40"
                      style={{ background: "var(--surface-6)", color: "var(--ink-2)" }}
                      disabled={isPending}
                      onClick={() => openEdit(item)}
                    >
                      編集
                    </button>
                    {item.status === "archived" ? (
                      <button
                        className="rounded px-2 py-1 text-[11px] font-bold transition-colors hover:bg-[color:var(--tone-danger-bg)] disabled:opacity-40"
                        style={{ background: "transparent", color: "var(--danger-ink)" }}
                        disabled={isPending}
                        onClick={() => setPurgeTarget(item)}
                      >
                        削除
                      </button>
                    ) : (
                      <button
                        className="rounded px-2 py-1 text-[11px] font-bold transition-colors hover:bg-[color:var(--tone-danger-bg)] disabled:opacity-40"
                        style={{ background: "transparent", color: "var(--danger-ink)" }}
                        disabled={isPending}
                        onClick={() => setDeleteTarget(item)}
                      >
                        公開終了
                      </button>
                    )}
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
        onClose={() => {
          if (!formBusy) setAddOpen(false);
        }}
        title="コンテンツを新規作成"
        maxWidth="max-w-2xl"
        footer={
          <>
            <Button
              variant="ghost"
              disabled={formBusy}
              onClick={() => setAddOpen(false)}
            >
              キャンセル
            </Button>
            <Button disabled={formBusy} onClick={handleCreate}>
              {uploadingImage ? "画像アップロード中..." : isPending ? "作成中..." : "登録する"}
            </Button>
          </>
        }
      >
        <ContentForm
          values={formValues}
          onChange={setFormValues}
          imageFile={imageFile}
          onImageFileChange={setImageFile}
          rooms={rooms}
          sections={sections}
          onManageSections={() => setSectionsOpen(true)}
          categories={categories}
          onManageCategories={() => setCategoriesOpen(true)}
          disabled={formBusy}
        />
      </Modal>

      {/* ─── 編集モーダル ─────────────────────────────────────────────── */}
      <Modal
        open={editTarget !== null}
        onClose={() => {
          if (!formBusy) setEditTarget(null);
        }}
        title="コンテンツを編集"
        maxWidth="max-w-2xl"
        footer={
          <>
            <Button
              variant="ghost"
              disabled={formBusy}
              onClick={() => setEditTarget(null)}
            >
              キャンセル
            </Button>
            <Button disabled={formBusy} onClick={handleUpdate}>
              {uploadingImage ? "画像アップロード中..." : isPending ? "保存中..." : "保存する"}
            </Button>
          </>
        }
      >
        <ContentForm
          values={formValues}
          onChange={setFormValues}
          imageFile={imageFile}
          onImageFileChange={setImageFile}
          rooms={rooms}
          sections={sections}
          onManageSections={() => setSectionsOpen(true)}
          categories={categories}
          onManageCategories={() => setCategoriesOpen(true)}
          disabled={formBusy}
        />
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
        title="コンテンツの公開を終了しますか？"
        description={`「${deleteTarget?.title ?? ""}」の公開を終了します。申込・ポイントの履歴は保持され、終了一覧から確認できます。`}
        confirmLabel="公開を終了する"
        confirmVariant="danger"
      />

      {/* ─── 完全削除確認モーダル（終了済みのみ） ─────────────────────── */}
      <ConfirmModal
        open={purgeTarget !== null}
        onClose={() => setPurgeTarget(null)}
        onConfirm={handlePurge}
        title="コンテンツを削除しますか？"
        description={`「${purgeTarget?.title ?? ""}」を完全に削除します。元に戻せません。申込やポイントの履歴があるものは削除できません。`}
        confirmLabel="削除する"
        confirmVariant="danger"
      />

      {/* ─── 表示枠（セクション）管理モーダル ─────────────────────────── */}
      <SectionManagerModal
        open={sectionsOpen}
        sections={sections}
        onClose={() => setSectionsOpen(false)}
        onChanged={async () => {
          await fetchSections();
          await fetchItems();
        }}
      />

      {/* ─── ニュース/特集のカテゴリー管理モーダル ─────────────────── */}
      <CategoryManagerModal
        open={categoriesOpen}
        categories={categories}
        onClose={() => setCategoriesOpen(false)}
        onChanged={async () => {
          await fetchCategories();
          await fetchItems();
        }}
      />
    </PageContainer>
  );
}
