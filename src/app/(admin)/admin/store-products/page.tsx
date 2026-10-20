"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { StatusTag } from "@/components/ui/status-tag";
import { Button } from "@/components/ui/button";
import { ConfirmModal, Modal } from "@/components/ui/modal";
import {
  FieldHelp,
  FieldLabel,
  FormRow,
  Input,
  Select,
  Textarea,
} from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { ImagePicker, uploadImageFile } from "@/components/ui/image-picker";
import type { getRooms } from "@/lib/actions/master";
import { fetchJson } from "@/lib/api/fetch-json";
import {
  adminCreateStoreProducts,
  adminReorderStoreProducts,
  adminDeleteStoreProduct,
  adminDeleteStoreProductGroup,
  adminSaveStoreProductGroup,
  adminUpdateStoreProductGroupStatus,
  adminUpdateStoreProductStatus,
  type getStoreProducts,
} from "@/lib/actions/store-products";
import { groupStoreProducts, storeNamesLabel, moveProductGroupIds, type StoreProductGroup } from "@/lib/store-products/group";
import { publicImageUrl } from "@/lib/storage/public-image-url";

type Product = Awaited<ReturnType<typeof getStoreProducts>>[number];
type Room = Awaited<ReturnType<typeof getRooms>>[number];
type ProductCategory = "lodging" | "meal" | "other";
type ProductStatus = "active" | "archived";
type PriceType = "fixed" | "quote";
type TargetMode = "all" | "selected" | "country";
type ProductGroup = StoreProductGroup<Product>;

type ProductFormState = {
  name: string;
  description: string;
  imageUrl: string;
  priceType: PriceType;
  pricePoints: string;
  stockQuantity: string;
  category: ProductCategory;
  status: ProductStatus;
  sortOrder: string;
};

const EMPTY_FORM: ProductFormState = {
  name: "",
  description: "",
  imageUrl: "",
  priceType: "fixed",
  pricePoints: "1000",
  stockQuantity: "",
  category: "meal",
  status: "active",
  sortOrder: "10",
};

const CATEGORY_LABEL: Record<string, string> = {
  lodging: "宿泊",
  meal: "食事",
  other: "その他",
};

const ALL_ROOMS = "all";

export default function AdminStoreProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [roomFilter, setRoomFilter] = useState<string>(ALL_ROOMS);
  const [countryFilter, setCountryFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [formOpen, setFormOpen] = useState(false);
  // 編集中の商品（全店舗分をまとめた1つの商品）
  const [editing, setEditing] = useState<ProductGroup | null>(null);
  const [form, setForm] = useState<ProductFormState>(EMPTY_FORM);
  // 選んだ写真は保存時にアップロードする（キャンセル時に不要な画像を残さないため）。
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [targetMode, setTargetMode] = useState<TargetMode>("all");
  const [targetRoomIds, setTargetRoomIds] = useState<string[]>([]);
  const [targetCountryIds, setTargetCountryIds] = useState<string[]>([]);
  const countries = useMemo(() => [...new Map(rooms.map((room) => [room.countryId, room.country])).entries()], [rooms]);
  const selectedRoomIds = targetMode === "country"
    ? rooms.filter((room) => targetCountryIds.includes(room.countryId)).map((room) => room.id)
    : targetRoomIds;
  const [isSaving, setIsSaving] = useState(false);
  const [isReordering, setIsReordering] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropId, setDropId] = useState<string | null>(null);
  const reordering = useRef(false);

  // まとめ操作（商品の全店舗分）と、店舗ごとの操作（1店舗分）の確認対象
  const [statusTarget, setStatusTarget] = useState<{ group: ProductGroup; products: Product[]; nextStatus: ProductStatus } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ group: ProductGroup; products: Product[] } | null>(null);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const mounted = useRef(false);
  const generation = useRef(0);
  const reading = useRef(false);
  const dataReady = useRef(false);
  const mutating = useRef(false);
  const readOnly = loading || !hasLoaded || Boolean(loadError) || isSaving || isReordering;

  const load = useCallback(async () => {
    if (!mounted.current) return;
    const token = ++generation.current;
    reading.current = true;
    dataReady.current = false;
    setStatusTarget(null);
    setDeleteTarget(null);
    setLoading(true);
    try {
      const data = await fetchJson<{ products: Product[]; rooms: Room[] }>("/api/admin/store-products", { cache: "no-store" });
      if (!Array.isArray(data.products) || !Array.isArray(data.rooms)) throw new Error("invalid product response");
      if (!mounted.current || token !== generation.current) return;
      setProducts(data.products);
      setRooms(data.rooms);
      setHasLoaded(true);
      dataReady.current = true;
      setLoadError("");
    } catch {
      if (mounted.current && token === generation.current) setLoadError("商品を取得できませんでした。再取得してください。");
    } finally {
      if (mounted.current && token === generation.current) {
        reading.current = false;
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void load();
    return () => { mounted.current = false; dataReady.current = false; generation.current += 1; };
  }, [load]);

  // 同じ内容で複数店舗に作った商品は、1つの商品としてまとめて表示する。
  const groups = useMemo(() => {
    const keyword = search.trim().toLocaleLowerCase();
    return groupStoreProducts(products).filter((group) => {
      const targets = group.products.map((product) => rooms.find((room) => room.id === product.room.id));
      return (roomFilter === ALL_ROOMS || group.products.some((product) => product.room.id === roomFilter))
        && (countryFilter === "all" || targets.some((room) => room?.countryId === countryFilter))
        && (!keyword || `${group.first.name} ${group.first.description ?? ""}`.toLocaleLowerCase().includes(keyword))
        && (statusFilter === "all" || (statusFilter === "active" ? group.products.some((product) => product.status === "active") : group.products.every((product) => product.status !== "active")));
    });
  }, [products, rooms, roomFilter, countryFilter, search, statusFilter]);

  async function reorderGroup(group: ProductGroup, target: ProductGroup) {
    if (readOnly || !dataReady.current || reading.current || mutating.current || reordering.current) return;
    if (group.first.id === target.first.id) return;
    const allGroups = groupStoreProducts(products);
    const previousIds = allGroups.map((item) => item.first.id);
    const orderedIds = moveProductGroupIds(previousIds, group.first.id, target.first.id);
    reordering.current = true; setIsReordering(true);
    try {
      const result = await adminReorderStoreProducts({ previousIds, orderedIds });
      if (!result.success) { toast(result.error, "danger"); return; }
      await load();
      toast("表示順を変更しました", "success");
    } catch { toast("表示順の変更に失敗しました", "danger"); }
    finally { reordering.current = false; setIsReordering(false); }
  }

  function moveGroup(group: ProductGroup, direction: -1 | 1) {
    const target = groups[groups.findIndex((item) => item.key === group.key) + direction];
    if (target) void reorderGroup(group, target);
  }

  function openCreate() {
    if (readOnly || !dataReady.current || reading.current || mutating.current) return;
    setTargetCountryIds([]);
    setEditing(null);
    setForm({ ...EMPTY_FORM, sortOrder: String(Math.min(9999, Math.max(0, ...products.map((product) => product.sortOrder)) + 1)) });
    setImageFile(null);
    // 店舗で絞り込み中なら、その店舗への追加を初期値にする。
    if (roomFilter !== ALL_ROOMS) {
      setTargetMode("selected");
      setTargetRoomIds([roomFilter]);
    } else {
      setTargetMode("all");
      setTargetRoomIds([]);
    }
    setFormOpen(true);
  }

  function openEdit(group: ProductGroup) {
    if (readOnly || !dataReady.current || reading.current || mutating.current) return;
    setTargetCountryIds([]);
    const product = group.first;
    const groupRoomIds = group.products.map((item) => item.room.id);
    setEditing(group);
    setForm({
      name: product.name,
      description: product.description ?? "",
      imageUrl: product.imageUrl ?? "",
      priceType: product.priceType === "quote" ? "quote" : "fixed",
      pricePoints: product.priceType === "quote" ? "" : String(product.pricePoints),
      stockQuantity: product.stockQuantity === null ? "" : String(product.stockQuantity),
      category: product.category as ProductCategory,
      status: product.status as ProductStatus,
      sortOrder: String(product.sortOrder),
    });
    setImageFile(null);
    const coversAllRooms = rooms.length > 0 && rooms.every((room) => groupRoomIds.includes(room.id));
    setTargetMode(coversAllRooms ? "all" : "selected");
    setTargetRoomIds(groupRoomIds);
    setFormOpen(true);
  }

  function closeForm() {
    if (isSaving) return;
    setFormOpen(false);
    setEditing(null);
  }

  function toggleTargetRoom(roomId: string) {
    setTargetRoomIds((current) =>
      current.includes(roomId) ? current.filter((id) => id !== roomId) : [...current, roomId],
    );
  }

  async function saveProduct() {
    if (readOnly || !dataReady.current || reading.current || mutating.current || reordering.current) return;
    const pricePoints = Number(form.pricePoints);
    const sortOrder = Number(form.sortOrder);
    const stockQuantity = form.stockQuantity.trim() === "" ? null : Number(form.stockQuantity);

    if (!form.name.trim()) {
      toast("商品名を入力してください", "warning");
      return;
    }
    if (form.priceType === "fixed" && (form.pricePoints.trim() === "" || !Number.isInteger(pricePoints) || pricePoints < 1)) {
      toast("価格は1以上の整数で入力してください", "warning");
      return;
    }
    if (form.sortOrder.trim() === "" || !Number.isInteger(sortOrder) || sortOrder < 0) {
      toast("表示順は0以上の整数で入力してください", "warning");
      return;
    }
    if (stockQuantity !== null && (!Number.isInteger(stockQuantity) || stockQuantity < 0)) {
      toast("在庫数は0以上の整数、または空欄にしてください", "warning");
      return;
    }
    if (targetMode !== "all" && selectedRoomIds.length === 0) {
      toast(targetMode === "country" ? "対象の国を選んでください" : "対象の店舗を選んでください", "warning");
      return;
    }

    mutating.current = true;
    setIsSaving(true);
    try {
      const imageUrl = imageFile ? await uploadImageFile(imageFile) : form.imageUrl;
      const input = {
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        imageUrl,
        priceType: form.priceType,
        pricePoints: form.priceType === "quote" ? 0 : pricePoints,
        stockQuantity,
        category: form.category,
        status: form.status,
        sortOrder,
      };
      if (editing) {
        const result = await adminSaveStoreProductGroup(
          editing.products.map((product) => product.id),
          targetMode === "all" ? { target: "all" } : { target: "selected", roomIds: selectedRoomIds },
          input,
        );
        if (!result.success) {
          toast(result.error, "danger");
          return;
        }
        toast("商品を更新しました", "success");
      } else {
        const result = await adminCreateStoreProducts(
          targetMode === "all" ? { target: "all" } : { target: "selected", roomIds: selectedRoomIds },
          input,
        );
        if (!result.success) {
          toast(result.error, "danger");
          return;
        }
        toast(`${result.data.count}店舗に商品を追加しました`, "success");
      }
      setFormOpen(false);
      setEditing(null);
      setImageFile(null);
      await load();
    } catch (error) {
      toast(error instanceof Error ? error.message : "商品の保存に失敗しました", "danger");
    } finally {
      mutating.current = false;
      setIsSaving(false);
    }
  }

  async function changeProductStatus() {
    if (!statusTarget || readOnly || !dataReady.current || reading.current || mutating.current || reordering.current) return;
    const { group, products: targets, nextStatus } = statusTarget;
    setStatusTarget(null);
    mutating.current = true;
    setIsSaving(true);
    try {
      const result = targets.length === 1
        ? await adminUpdateStoreProductStatus(targets[0].id, nextStatus)
        : await adminUpdateStoreProductGroupStatus(targets.map((product) => product.id), nextStatus);
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      toast(
        nextStatus === "active"
          ? `${group.first.name} を再公開しました`
          : `${group.first.name} の公開を停止しました`,
        nextStatus === "active" ? "success" : "info",
      );
      await load();
    } catch (error) {
      toast(error instanceof Error ? error.message : "公開状態の変更に失敗しました", "danger");
    } finally {
      mutating.current = false;
      setIsSaving(false);
    }
  }

  async function removeProduct() {
    if (!deleteTarget || readOnly || !dataReady.current || reading.current || mutating.current || reordering.current) return;
    const { group, products: targets } = deleteTarget;
    setDeleteTarget(null);
    mutating.current = true;
    setIsSaving(true);
    try {
      const result = targets.length === 1
        ? await adminDeleteStoreProduct(targets[0].id)
        : await adminDeleteStoreProductGroup(targets.map((product) => product.id));
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      const keptHistory = "mode" in result.data ? result.data.mode === "hidden" : result.data.hidden > 0;
      toast(
        keptHistory
          ? `${group.first.name} を削除しました（決済履歴は残しています）`
          : `${group.first.name} を削除しました`,
        "success",
      );
      await load();
    } catch (error) {
      toast(error instanceof Error ? error.message : "商品の削除に失敗しました", "danger");
    } finally {
      mutating.current = false;
      setIsSaving(false);
    }
  }

  function targetLabel(targets: Product[]) {
    return targets.length === 1 ? targets[0].room.name : storeNamesLabel(targets.map((product) => product.room.name), rooms.length);
  }

  return (
    <PageContainer>
      <PageHeader
        title="商品・サービス管理"
        description="商品、価格、公開状態をまとめて確認。対象の国・店舗へ一括で登録できます"
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => void load()} disabled={loading || isSaving || isReordering}>
              {loading ? "更新中..." : "更新"}
            </Button>
            <Button onClick={openCreate} disabled={readOnly || rooms.length === 0}>
              ＋ 商品を追加
            </Button>
          </div>
        }
      />

      <section className="mb-6 rounded-xl border border-[color:var(--surface-5)] bg-[color:var(--surface-1)] p-4 sm:p-5" aria-label="商品の検索と絞り込み">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr]">
          <div><FieldLabel htmlFor="product-search">商品を検索</FieldLabel><Input id="product-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="商品名・説明で検索" /></div>
          <div><FieldLabel htmlFor="product-country">対象国</FieldLabel><Select id="product-country" value={countryFilter} onChange={(event) => { setCountryFilter(event.target.value); setRoomFilter(ALL_ROOMS); }}><option value="all">すべての国</option>{countries.map(([id, country]) => <option key={id} value={id}>{country.name}</option>)}</Select></div>
          <div><FieldLabel htmlFor="product-room">対象店舗</FieldLabel><Select id="product-room" value={roomFilter} onChange={(event) => setRoomFilter(event.target.value)}><option value={ALL_ROOMS}>すべての店舗</option>{rooms.filter((room) => countryFilter === "all" || room.countryId === countryFilter).map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}</Select></div>
          <div><FieldLabel htmlFor="product-status">公開状態</FieldLabel><Select id="product-status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">すべて</option><option value="active">公開中を含む</option><option value="archived">停止中</option></Select></div>
        </div>
        <div className="mt-4 flex items-center justify-between border-t border-[color:var(--surface-5)] pt-3 text-sm text-[color:var(--ink-3)]">
          <div><p><strong className="text-lg text-[color:var(--ink-1)]">{groups.length}</strong> 商品を表示</p><p id="product-sort-help" className="mt-1 text-xs">「⠿」をドラッグして並べ替え。離すと保存されます。</p></div>
          {(search || countryFilter !== "all" || roomFilter !== ALL_ROOMS || statusFilter !== "all") && <button type="button" className="font-bold underline underline-offset-4" onClick={() => { setSearch(""); setCountryFilter("all"); setRoomFilter(ALL_ROOMS); setStatusFilter("all"); }}>絞り込みを解除</button>}
        </div>
      </section>

      {loadError && <div role="alert" className="mb-4 rounded border border-[color:var(--danger-ink)] p-4 text-[13px]">
        <p>{loadError}{hasLoaded ? " 最後に取得した商品を表示しています。再取得できるまで変更操作を停止しています。" : ""}</p>
        <Button type="button" className="mt-3" disabled={loading || isSaving || isReordering} onClick={() => void load()}>再取得</Button>
      </div>}
      <div aria-busy={loading}>
      {!hasLoaded && loading ? (
        <Card className="py-10 text-center text-[13px] text-[color:var(--ink-3)]">
          読み込み中...
        </Card>
      ) : !hasLoaded ? null : groups.length === 0 ? (
        <Card className="py-10 text-center text-[13px] text-[color:var(--ink-3)]">
          条件に一致する商品はありません
        </Card>
      ) : (
        <div className="space-y-4">
          {groups.map((group, index) => {
            const product = group.first;
            const activeCount = group.products.filter((item) => item.status === "active").length;
            const allActive = activeCount === group.products.length;
            const noneActive = activeCount === 0;
            const stocks = new Set(group.products.map((item) => item.stockQuantity));
            const expanded = expandedKey === group.key;
            return (
              <article key={group.key}
                onDragOver={(event) => { if (draggedId && !readOnly) { event.preventDefault(); event.dataTransfer.dropEffect = "move"; setDropId(product.id); } }}
                onDrop={(event) => {
                  event.preventDefault();
                  const source = groups.find((item) => item.first.id === draggedId);
                  setDraggedId(null); setDropId(null);
                  if (source) void reorderGroup(source, group);
                }}
                className={`overflow-hidden rounded-xl border bg-[color:var(--surface-1)] transition-[border-color,opacity] ${dropId === product.id && draggedId !== product.id ? "border-[color:var(--accent)] ring-2 ring-[color:var(--accent)]" : "border-[color:var(--surface-5)]"} ${draggedId === product.id ? "opacity-50" : ""}`}>
                <div className="flex flex-col gap-5 p-5 sm:flex-row sm:p-6">
                  <button type="button" draggable={!readOnly} disabled={readOnly}
                    aria-label={`${product.name}をドラッグして並べ替え`} aria-describedby="product-sort-help"
                    title="ドラッグして並べ替え"
                    onDragStart={(event) => { setDraggedId(product.id); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", product.id); const card = event.currentTarget.closest("article"); if (card) event.dataTransfer.setDragImage(card, 20, 20); }}
                    onDragEnd={() => { setDraggedId(null); setDropId(null); }}
                    className="flex h-11 w-11 shrink-0 cursor-grab items-center justify-center self-start rounded-lg border border-[color:var(--surface-5)] text-2xl text-[color:var(--ink-3)] active:cursor-grabbing focus-visible:outline focus-visible:outline-2 focus-visible:outline-[color:var(--accent)]">⠿</button>
                  {product.imageUrl ? <img src={publicImageUrl(product.imageUrl, 480)} alt="" loading="lazy" decoding="async" className="h-36 w-full rounded-lg border border-[color:var(--surface-5)] object-contain sm:h-28 sm:w-40 sm:shrink-0 bg-[color:var(--surface-2)]" /> : <div aria-hidden="true" className="hidden h-28 w-40 shrink-0 items-center justify-center rounded-lg bg-[color:var(--surface-2)] text-sm text-[color:var(--ink-4)] sm:flex">商品画像なし</div>}
                  <div className="min-w-0 flex-1">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <StatusTag tone={allActive ? "success" : noneActive ? "neutral" : "warning"}>
                      {allActive ? "公開中" : noneActive ? "停止中" : `一部停止（${group.products.length - activeCount}店舗）`}
                    </StatusTag>
                    <StatusTag tone="info">
                      {CATEGORY_LABEL[product.category] ?? "その他"}
                    </StatusTag>
                    {group.products.some((item) => item.stockQuantity === 0) && (
                      <StatusTag tone="danger">在庫切れあり</StatusTag>
                    )}
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="min-w-0 break-words text-lg font-bold leading-relaxed text-[color:var(--ink-1)]">{product.name}</h3>
                    {product.priceType === "quote" ? (
                      <span className="shrink-0 text-[15px] font-bold text-[color:var(--ink-1)]">要見積り</span>
                    ) : (
                      <span className="shrink-0 text-2xl font-bold tabular-nums text-[color:var(--ink-1)]">
                        {product.pricePoints.toLocaleString()}
                        <span className="ml-1 text-[10px] text-[color:var(--ink-4)]">pt</span>
                      </span>
                    )}
                  </div>
                  {product.description && (
                    <p className="mt-2 line-clamp-2 text-[13px] leading-6 text-[color:var(--ink-3)]">
                      {product.description}
                    </p>
                  )}
                  <dl className="mt-4 grid gap-x-6 gap-y-2 text-[13px] lg:grid-cols-2">
                    <div className="flex gap-2"><dt className="shrink-0 text-[color:var(--ink-4)]">対象国</dt><dd className="font-bold">{[...new Set(group.products.map((item) => rooms.find((room) => room.id === item.room.id)?.country.name).filter(Boolean))].join("、") || "—"}</dd></div>
                    <div className="flex gap-2">
                      <dt className="shrink-0 text-[color:var(--ink-4)]">対象店舗</dt>
                      <dd className="min-w-0 font-bold text-[color:var(--ink-2)]">{targetLabel(group.products)}</dd>
                    </div>
                    <div className="flex gap-2">
                      <dt className="shrink-0 text-[color:var(--ink-4)]">在庫</dt>
                      <dd className="text-[color:var(--ink-2)]">
                        {stocks.size > 1
                          ? "店舗ごとに異なる"
                          : product.stockQuantity === null ? "無制限" : product.stockQuantity.toLocaleString()}
                      </dd>
                    </div>
                  </dl>
                  {group.products.length > 1 && (
                    <button
                      type="button"
                      className="mt-2 text-[12px] font-bold text-[color:var(--accent-ink)] underline-offset-2 hover:underline"
                      aria-expanded={expanded}
                      onClick={() => setExpandedKey(expanded ? null : group.key)}
                    >
                      {expanded ? "店舗ごとの表示を閉じる" : `店舗ごとに見る（${group.products.length}店舗）`}
                    </button>
                  )}
                  {expanded && (
                    <ul className="mt-2 divide-y divide-[color:var(--line)] rounded-[3px] border border-[color:var(--line)]">
                      {group.products.map((item) => {
                        const itemActive = item.status === "active";
                        return (
                          <li key={item.id} className="flex items-center justify-between gap-2 px-3 py-2 text-[12px]">
                            <span className="min-w-0 truncate text-[color:var(--ink-1)]">{item.room.name}</span>
                            <span className="flex shrink-0 items-center gap-2">
                              <StatusTag tone={itemActive ? "success" : "neutral"}>{itemActive ? "公開中" : "停止中"}</StatusTag>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                aria-label={`${item.room.name}の${itemActive ? "公開を停止" : "再公開"}`}
                                disabled={readOnly}
                                onClick={() => setStatusTarget({ group, products: [item], nextStatus: itemActive ? "archived" : "active" })}
                              >
                                {itemActive ? "停止" : "再公開"}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="text-[color:var(--danger-ink)]"
                                aria-label={`${item.room.name}の商品を削除`}
                                disabled={readOnly}
                                onClick={() => setDeleteTarget({ group, products: [item] })}
                              >
                                削除
                              </Button>
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  </div>
                </div>
                <div className="flex flex-wrap justify-end gap-2 border-t border-[color:var(--surface-5)] bg-[color:var(--surface-2)] px-5 py-3">
                  <div className="mr-auto flex gap-1">
                    <Button type="button" variant="secondary" size="sm" disabled={readOnly || index === 0} aria-label={`${product.name}を上へ移動`} onClick={() => void moveGroup(group, -1)}>↑ 上へ</Button>
                    <Button type="button" variant="secondary" size="sm" disabled={readOnly || index === groups.length - 1} aria-label={`${product.name}を下へ移動`} onClick={() => void moveGroup(group, 1)}>↓ 下へ</Button>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    className="min-w-[88px] px-4"
                    disabled={readOnly}
                    onClick={() => openEdit(group)}
                  >
                    編集
                  </Button>
                  <Button
                    type="button"
                    variant={noneActive ? "secondary" : "ghost"}
                    disabled={readOnly}
                    className="min-w-[88px] px-4"
                    onClick={() => setStatusTarget({ group, products: group.products, nextStatus: noneActive ? "active" : "archived" })}
                  >
                    {noneActive ? "再公開" : "公開を停止"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="px-3 text-[color:var(--danger-ink)]"
                    disabled={readOnly}
                    onClick={() => setDeleteTarget({ group, products: group.products })}
                  >
                    削除
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      </div>

      <Modal
        open={formOpen}
        onClose={closeForm}
        title={editing ? "商品を編集" : "商品を追加"}
        maxWidth="max-w-3xl"
        footer={
          <>
            <Button variant="ghost" onClick={closeForm} disabled={isSaving}>
              キャンセル
            </Button>
            <Button onClick={saveProduct} disabled={readOnly}>
              {isSaving ? "保存中..." : editing ? "保存" : "追加"}
            </Button>
          </>
        }
      >
        <fieldset disabled={readOnly}>
        <div className="grid gap-x-6 md:grid-cols-2">
        <FormRow className="md:col-span-2 rounded-lg border border-[color:var(--surface-5)] bg-[color:var(--surface-2)] p-4">
          <FieldLabel required>{editing ? "対象の範囲" : "追加する範囲"}</FieldLabel>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label={editing ? "対象の範囲" : "追加する範囲"}>
            <Button
              type="button"
              variant={targetMode === "all" ? "primary" : "secondary"}
              aria-pressed={targetMode === "all"}
              onClick={() => setTargetMode("all")}
              disabled={isSaving}
            >
              {`全店舗（${rooms.length}店舗）`}
            </Button>
            <Button type="button" variant={targetMode === "country" ? "primary" : "secondary"} aria-pressed={targetMode === "country"} onClick={() => setTargetMode("country")} disabled={isSaving}>国を選ぶ</Button>
            <Button
              type="button"
              variant={targetMode === "selected" ? "primary" : "secondary"}
              aria-pressed={targetMode === "selected"}
              onClick={() => setTargetMode("selected")}
              disabled={isSaving}
            >
              店舗を選ぶ
            </Button>
          </div>
          {targetMode === "country" && (
            <div className="mt-2 max-h-48 space-y-1 overflow-y-auto rounded-[3px] border border-[color:var(--line)] p-2">
              {countries.map(([countryId, country]) => (
                <label key={countryId} className="flex cursor-pointer items-center gap-2 px-1 py-1 text-[13px]">
                  <input type="checkbox" checked={targetCountryIds.includes(countryId)} disabled={isSaving}
                    onChange={() => setTargetCountryIds((current) => current.includes(countryId) ? current.filter((id) => id !== countryId) : [...current, countryId])} />
                  <span>{country.name}（{rooms.filter((room) => room.countryId === countryId).length}店舗）</span>
                </label>
              ))}
            </div>
          )}
          {targetMode === "selected" && (
            <div className="mt-2 max-h-48 space-y-1 overflow-y-auto rounded-[3px] border border-[color:var(--line)] p-2">
              {rooms.map((room) => (
                <label key={room.id} className="flex cursor-pointer items-center gap-2 px-1 py-1 text-[13px] text-[color:var(--ink-1)]">
                  <input
                    type="checkbox"
                    checked={targetRoomIds.includes(room.id)}
                    onChange={() => toggleTargetRoom(room.id)}
                    disabled={isSaving}
                  />
                  <span>{room.name}（{room.country.name}）</span>
                </label>
              ))}
            </div>
          )}
          <FieldHelp>
            {editing
              ? targetMode === "all"
                ? "有効なすべての店舗の商品を、まとめて同じ内容にします"
                : `${selectedRoomIds.length}店舗を選択中。選んだ範囲の商品をまとめて同じ内容にします。外した店舗の商品は削除し、足した店舗には追加します`
              : targetMode === "all"
                ? "有効なすべての店舗に、同じ内容の商品を追加します"
                : `${selectedRoomIds.length}店舗を選択中。選んだ国・店舗それぞれに、同じ内容の商品を追加します`}
          </FieldHelp>
        </FormRow>

        <FormRow className="md:col-span-2">
          <FieldLabel required>商品・サービス名</FieldLabel>
          <Input
            value={form.name}
            maxLength={120}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            placeholder="例: デラックスルーム 1泊"
            disabled={isSaving}
          />
        </FormRow>

        <FormRow className="md:col-span-2">
          <FieldLabel>説明</FieldLabel>
          <Textarea
            value={form.description}
            maxLength={500}
            onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
            placeholder="利用条件やサービス内容を入力"
            disabled={isSaving}
          />
          <FieldHelp>{form.description.length}/500文字</FieldHelp>
        </FormRow>

        <div>
        <ImagePicker
          label="商品写真"
          hint="JPEG・PNG・WebP / 最大10MB。プレイヤーの「使う」画面に表示されます"
          value={form.imageUrl}
          file={imageFile}
          disabled={isSaving}
          height="h-40"
          onFileSelect={setImageFile}
          onRemove={() => {
            setImageFile(null);
            setForm((current) => ({ ...current, imageUrl: "" }));
          }}
        />

        </div>
        <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          <FormRow>
            <FieldLabel required>カテゴリ</FieldLabel>
            <Select
              value={form.category}
              onChange={(event) =>
                setForm((current) => ({ ...current, category: event.target.value as ProductCategory }))
              }
              disabled={isSaving}
            >
              <option value="lodging">宿泊</option>
              <option value="meal">食事</option>
              <option value="other">その他</option>
            </Select>
          </FormRow>

          <FormRow>
            <FieldLabel required>価格の決め方</FieldLabel>
            <Select
              aria-label="価格の決め方"
              value={form.priceType}
              onChange={(event) =>
                setForm((current) => ({ ...current, priceType: event.target.value as PriceType }))
              }
              disabled={isSaving}
            >
              <option value="fixed">価格を決める</option>
              <option value="quote">要見積り（要相談）</option>
            </Select>
          </FormRow>

          {form.priceType === "fixed" ? (
            <FormRow>
              <FieldLabel required>価格（pt）</FieldLabel>
              <Input
                type="number"
                min={1}
                step={1}
                inputMode="numeric"
                value={form.pricePoints}
                onChange={(event) => setForm((current) => ({ ...current, pricePoints: event.target.value }))}
                disabled={isSaving}
              />
            </FormRow>
          ) : (
            <FormRow>
              <FieldLabel>価格</FieldLabel>
              <FieldHelp>
                プレイヤーには「要見積り」と表示されます。希望日などを相談して決めた金額を、QR会計のときに店舗が入力します
              </FieldHelp>
            </FormRow>
          )}

          <FormRow>
            <FieldLabel>在庫数</FieldLabel>
            <Input
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              value={form.stockQuantity}
              onChange={(event) => setForm((current) => ({ ...current, stockQuantity: event.target.value }))}
              placeholder="空欄なら無制限"
              disabled={isSaving}
            />
            <FieldHelp>空欄にすると在庫数を制限しません</FieldHelp>
          </FormRow>

          <div className="pb-4 text-[12px] leading-5 text-[color:var(--ink-3)]">表示順は一覧でドラッグ、または「↑ 上へ」「↓ 下へ」で変更できます。新しい商品は末尾に追加されます。</div>
        </div>

        <FormRow>
          <FieldLabel required>公開状態</FieldLabel>
          <Select
            value={form.status}
            onChange={(event) =>
              setForm((current) => ({ ...current, status: event.target.value as ProductStatus }))
            }
            disabled={isSaving}
          >
            <option value="active">公開中</option>
            <option value="archived">公開停止</option>
          </Select>
          <FieldHelp>公開中の商品だけがQR会計の商品一覧に表示されます</FieldHelp>
        </FormRow>
        </div>
        </fieldset>
      </Modal>

      <ConfirmModal
        open={statusTarget !== null && !readOnly}
        onClose={() => setStatusTarget(null)}
        onConfirm={changeProductStatus}
        title={statusTarget?.nextStatus === "active" ? "商品を再公開しますか？" : "商品の公開を停止しますか？"}
        description={
          statusTarget
            ? statusTarget.nextStatus === "active"
              ? `「${statusTarget.group.first.name}」を、${targetLabel(statusTarget.products)}のQR会計の商品一覧に戻します。`
              : `「${statusTarget.group.first.name}」を、${targetLabel(statusTarget.products)}のQR会計の商品一覧から非表示にします。過去の利用履歴は残ります。`
            : ""
        }
        confirmLabel={statusTarget?.nextStatus === "active" ? "再公開する" : "公開を停止"}
        confirmVariant={statusTarget?.nextStatus === "active" ? "primary" : "danger"}
      />

      <ConfirmModal
        open={deleteTarget !== null && !readOnly}
        onClose={() => setDeleteTarget(null)}
        onConfirm={removeProduct}
        title="商品を削除しますか？"
        description={
          deleteTarget
            ? `「${deleteTarget.group.first.name}」を、${targetLabel(deleteTarget.products)}から削除します。元に戻せません。決済に使われた商品は、決済履歴を残したまま一覧とQR会計から消えます。`
            : ""
        }
        confirmLabel="削除する"
        confirmVariant="danger"
      />
    </PageContainer>
  );
}
