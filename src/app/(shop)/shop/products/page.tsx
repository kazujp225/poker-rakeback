"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { publicImageUrl } from "@/lib/storage/public-image-url";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmModal, Modal } from "@/components/ui/modal";
import {
  FieldHelp,
  FieldLabel,
  FormRow,
  Input,
  Select,
  Textarea,
} from "@/components/ui/input";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { StatusTag } from "@/components/ui/status-tag";
import { toast } from "@/components/ui/toaster";
import {
  createStoreProduct,
  deleteStoreProduct,
  getStoreProducts,
  updateStoreProduct,
  updateStoreProductStatus,
} from "@/lib/actions/store-products";

type StoreProduct = Awaited<ReturnType<typeof getStoreProducts>>[number];
type ProductCategory = "lodging" | "meal" | "other";
type ProductStatus = "active" | "archived";
type PriceType = "fixed" | "quote";
type StatusFilter = "all" | ProductStatus;

type ProductFormState = {
  name: string;
  description: string;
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
  priceType: "fixed",
  pricePoints: "1000",
  stockQuantity: "",
  category: "meal",
  status: "active",
  sortOrder: "10",
};

const CATEGORY_LABEL: Record<ProductCategory, string> = {
  lodging: "宿泊",
  meal: "食事",
  other: "その他",
};

function categoryTone(category: string): "info" | "success" | "neutral" {
  if (category === "lodging") return "info";
  if (category === "meal") return "success";
  return "neutral";
}

export default function ShopProductsPage() {
  const { data: session, status: authStatus } = useSession();
  const owner = authStatus === "authenticated" && session?.user?.role === "shop_staff" ? `${session.user.id}:${session.user.scopeId}` : "";
  const currentOwner = useRef(owner);
  currentOwner.current = owner;
  const generation = useRef(0);
  const [loadedOwner, setLoadedOwner] = useState("");
  const [loadError, setLoadError] = useState("");
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<StoreProduct | null>(null);
  const [form, setForm] = useState<ProductFormState>(EMPTY_FORM);
  const [statusTarget, setStatusTarget] = useState<{
    product: StoreProduct;
    nextStatus: ProductStatus;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StoreProduct | null>(null);

  const loadProducts = useCallback(async () => {
    if (!owner || currentOwner.current !== owner) return;
    const token = ++generation.current;
    setIsLoading(true);
    try {
      const next = await getStoreProducts();
      if (currentOwner.current !== owner || generation.current !== token) return;
      setProducts(next);
      setLoadedOwner(owner);
      setLoadError("");
    } catch {
      if (currentOwner.current === owner && generation.current === token) {
        setLoadError("商品の読み込みに失敗しました。再取得してください。");
      }
    } finally {
      if (currentOwner.current === owner && generation.current === token) setIsLoading(false);
    }
  }, [owner]);

  useEffect(() => {
    setFormOpen(false);
    setEditing(null);
    setIsSaving(false);
    setStatusTarget(null);
    setDeleteTarget(null);
    setProducts([]);
    setLoadedOwner("");
    setLoadError("");
    void loadProducts();
    return () => { generation.current += 1; };
  }, [loadProducts]);
  const hasLoaded = Boolean(owner && loadedOwner === owner);
  const readOnly = isSaving || isLoading || Boolean(loadError) || !hasLoaded;

  const counts = useMemo(
    () => ({
      all: hasLoaded ? products.length : 0,
      active: (hasLoaded ? products : []).filter((product) => product.status === "active").length,
      archived: (hasLoaded ? products : []).filter((product) => product.status === "archived").length,
    }),
    [products, hasLoaded],
  );

  const visibleProducts = useMemo(
    () =>
      (hasLoaded ? products : []).filter((product) =>
        filter === "all" ? true : product.status === filter,
      ),
    [filter, products, hasLoaded],
  );

  function openCreate() {
    const nextSortOrder =
      products.reduce((max, product) => Math.max(max, product.sortOrder), 0) + 10;
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      sortOrder: String(nextSortOrder),
    });
    setFormOpen(true);
  }

  function openEdit(product: StoreProduct) {
    setEditing(product);
    setForm({
      name: product.name,
      description: product.description ?? "",
      priceType: product.priceType === "quote" ? "quote" : "fixed",
      pricePoints: product.priceType === "quote" ? "" : String(product.pricePoints),
      stockQuantity:
        product.stockQuantity === null ? "" : String(product.stockQuantity),
      category: product.category as ProductCategory,
      status: product.status as ProductStatus,
      sortOrder: String(product.sortOrder),
    });
    setFormOpen(true);
  }

  function closeForm() {
    if (isSaving) return;
    setFormOpen(false);
    setEditing(null);
    setForm(EMPTY_FORM);
  }

  async function saveProduct() {
    if (readOnly || currentOwner.current !== owner) return;
    const pricePoints = Number(form.pricePoints);
    const sortOrder = Number(form.sortOrder);
    const stockQuantity =
      form.stockQuantity.trim() === "" ? null : Number(form.stockQuantity);

    if (!form.name.trim()) {
      toast("商品名を入力してください", "warning");
      return;
    }
    if (form.priceType === "fixed" && (form.pricePoints.trim() === "" || !Number.isInteger(pricePoints) || pricePoints < 1)) {
      toast("価格は1以上の整数で入力してください", "warning");
      return;
    }
    if (!Number.isInteger(sortOrder) || sortOrder < 0) {
      toast("表示順は0以上の整数で入力してください", "warning");
      return;
    }
    if (
      stockQuantity !== null &&
      (!Number.isInteger(stockQuantity) || stockQuantity < 0)
    ) {
      toast("在庫数は0以上の整数、または空欄にしてください", "warning");
      return;
    }

    setIsSaving(true);
    try {
      const input = {
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        priceType: form.priceType,
        pricePoints: form.priceType === "quote" ? 0 : pricePoints,
        stockQuantity,
        category: form.category,
        status: form.status,
        sortOrder,
      };
      const result = editing
        ? await updateStoreProduct(editing.id, input)
        : await createStoreProduct(input);

      if (currentOwner.current !== owner) return;
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }

      toast(editing ? "商品を更新しました" : "商品を追加しました", "success");
      setFormOpen(false);
      setEditing(null);
      setForm(EMPTY_FORM);
      await loadProducts();
    } catch (error) {
      if (currentOwner.current !== owner) return;
      toast(error instanceof Error ? error.message : "商品の保存に失敗しました", "danger");
    } finally {
      if (currentOwner.current === owner) setIsSaving(false);
    }
  }

  async function changeProductStatus() {
    if (!statusTarget || readOnly || currentOwner.current !== owner) return;
    const { product, nextStatus } = statusTarget;
    setStatusTarget(null);

    try {
      const result = await updateStoreProductStatus(product.id, nextStatus);
      if (currentOwner.current !== owner) return;
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }

      toast(
        nextStatus === "active"
          ? `${product.name} を再公開しました`
          : `${product.name} の公開を停止しました`,
        nextStatus === "active" ? "success" : "info",
      );
      await loadProducts();
    } catch (error) {
      if (currentOwner.current !== owner) return;
      toast(
        error instanceof Error ? error.message : "公開状態の変更に失敗しました",
        "danger",
      );
    }
  }

  async function removeProduct() {
    if (!deleteTarget || readOnly || currentOwner.current !== owner) return;
    const product = deleteTarget;
    setDeleteTarget(null);

    try {
      const result = await deleteStoreProduct(product.id);
      if (currentOwner.current !== owner) return;
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      toast(`${product.name} を削除しました`, "success");
      await loadProducts();
    } catch (error) {
      if (currentOwner.current !== owner) return;
      toast(error instanceof Error ? error.message : "商品の削除に失敗しました", "danger");
    }
  }

  return (
    <PageContainer>
      <PageHeader
        title="商品管理"
        description="QR会計で販売する自店舗の商品・サービスを管理します"
        actions={<div className="flex gap-2"><Button variant="secondary" disabled={isLoading || isSaving || !owner} onClick={() => void loadProducts()}>{isLoading ? "更新中..." : "再取得"}</Button><Button disabled={readOnly} onClick={openCreate}>＋ 商品を追加</Button></div>}
      />

      <div
        className="mb-4 grid grid-cols-3 overflow-hidden rounded-[3px] border border-[color:var(--line)]"
        aria-label="公開状態で絞り込み"
      >
        {(
          [
            ["all", "すべて"],
            ["active", "公開中"],
            ["archived", "停止中"],
          ] as const
        ).map(([value, label]) => {
          const selected = filter === value;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={selected}
              onClick={() => setFilter(value)}
              className="min-w-0 px-2 py-3 text-[12px] font-bold transition-colors"
              style={{
                background: selected ? "var(--accent)" : "var(--surface-2)",
                color: selected ? "#000000" : "var(--ink-3)",
              }}
            >
              <span className="block truncate">{label}</span>
              <span className="mt-0.5 block text-[10px]">
                {`${counts[value]}件`}
              </span>
            </button>
          );
        })}
      </div>

      {loadError && <p role="alert" className="mb-4 text-[13px] text-[color:var(--danger-ink)]">{loadError}{hasLoaded ? " 最後に取得した商品を表示しています。" : ""}</p>}
      <div aria-busy={isLoading}>
      {!hasLoaded && isLoading ? (
        <Card className="border-[color:var(--line)] py-10 text-center">
          <p className="text-[13px] text-[color:var(--ink-3)]">商品を読み込んでいます...</p>
        </Card>
      ) : !hasLoaded ? null : visibleProducts.length === 0 ? (
        <Card className="border-[color:var(--line)] py-10 text-center">
          <p className="text-[15px] font-bold text-[color:var(--ink-1)]">
            {products.length === 0 ? "商品がまだありません" : "該当する商品はありません"}
          </p>
          <p className="mt-1 text-[12px] text-[color:var(--ink-3)]">
            {products.length === 0
              ? "最初の商品を登録すると、QR会計で選択できるようになります。"
              : "上の公開状態を切り替えて確認してください。"}
          </p>
          {products.length === 0 && (
            <Button className="mt-4" onClick={openCreate}>
              商品を追加
            </Button>
          )}
        </Card>
      ) : (
        <div className="space-y-3">
          {visibleProducts.map((product) => {
            const active = product.status === "active";
            const category =
              CATEGORY_LABEL[product.category as ProductCategory] ?? "その他";

            return (
              <Card
                key={product.id}
                className={`border-[color:var(--line)] !p-0 overflow-hidden ${
                  active ? "" : "opacity-75"
                }`}
              >
                <div className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <StatusTag tone={categoryTone(product.category)}>
                          {category}
                        </StatusTag>
                        <StatusTag tone={active ? "success" : "neutral"}>
                          {active ? "公開中" : "公開停止"}
                        </StatusTag>
                        {product.stockQuantity === 0 && (
                          <StatusTag tone="danger">在庫切れ</StatusTag>
                        )}
                      </div>
                      <h2 className="break-words text-[17px] font-bold text-[color:var(--ink-1)]">
                        {product.name}
                      </h2>
                      {product.description && (
                        <p className="mt-1 whitespace-pre-wrap break-words text-[12px] leading-5 text-[color:var(--ink-3)]">
                          {product.description}
                        </p>
                      )}
                    </div>
                    <div className="shrink-0 whitespace-nowrap text-right">
                      {product.priceType === "quote" ? (
                        <span className="text-[16px] font-black text-[color:var(--ink)]">要見積り</span>
                      ) : (
                        <>
                          <span className="text-[22px] font-black tabular-nums text-[color:var(--ink)]">
                            {product.pricePoints.toLocaleString()}
                          </span>
                          <span className="ml-0.5 text-[11px] font-bold text-[color:var(--ink-3)]">pt</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-[color:var(--line)] pt-3 text-[12px]">
                    <span className="text-[color:var(--ink-3)]">
                      在庫:{" "}
                      <strong
                        className={
                          product.stockQuantity === 0
                            ? "text-[color:var(--danger-ink)]"
                            : "text-[color:var(--ink-1)]"
                        }
                      >
                        {product.stockQuantity === null
                          ? "無制限"
                          : `${product.stockQuantity.toLocaleString()}件`}
                      </strong>
                    </span>
                    <span className="text-[color:var(--ink-4)]">
                      表示順 {product.sortOrder}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-3 border-t border-[color:var(--line)]">
                  <Button
                    type="button"
                    variant="ghost"
                    className="min-w-0 rounded-none border-r border-[color:var(--line)] px-2"
                    disabled={readOnly}
                    onClick={() => openEdit(product)}
                  >
                    編集
                  </Button>
                  <Button
                    type="button"
                    variant={active ? "ghost" : "secondary"}
                    className="min-w-0 rounded-none border-r border-[color:var(--line)] px-2"
                    disabled={readOnly}
                    onClick={() =>
                      setStatusTarget({
                        product,
                        nextStatus: active ? "archived" : "active",
                      })
                    }
                  >
                    {active ? "公開を停止" : "再公開"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="min-w-0 rounded-none border-0 px-2 text-[color:var(--danger-ink)]"
                    disabled={readOnly}
                    onClick={() => setDeleteTarget(product)}
                  >
                    削除
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      </div>

      <Modal
        open={hasLoaded && formOpen}
        onClose={closeForm}
        title={editing ? "商品を編集" : "商品を追加"}
        maxWidth="max-w-lg"
        footer={
          <>
            <Button variant="ghost" onClick={closeForm} disabled={isSaving}>
              キャンセル
            </Button>
            <Button onClick={saveProduct} disabled={isSaving}>
              {isSaving ? "保存中..." : editing ? "保存" : "追加"}
            </Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel required>商品・サービス名</FieldLabel>
          <Input
            value={form.name}
            maxLength={120}
            onChange={(event) =>
              setForm((current) => ({ ...current, name: event.target.value }))
            }
            placeholder="例: デラックスルーム 1泊"
            disabled={isSaving}
          />
        </FormRow>

        <FormRow>
          <FieldLabel>説明</FieldLabel>
          <Textarea
            value={form.description}
            maxLength={500}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                description: event.target.value,
              }))
            }
            placeholder="利用条件やサービス内容を入力"
            disabled={isSaving}
          />
          <FieldHelp>{form.description.length}/500文字</FieldHelp>
        </FormRow>

        <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
          <FormRow>
            <FieldLabel required>カテゴリ</FieldLabel>
            <Select
              value={form.category}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  category: event.target.value as ProductCategory,
                }))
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
                setForm((current) => ({
                  ...current,
                  priceType: event.target.value as PriceType,
                }))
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
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    pricePoints: event.target.value,
                  }))
                }
                disabled={isSaving}
              />
            </FormRow>
          ) : (
            <FormRow>
              <FieldLabel>価格</FieldLabel>
              <FieldHelp>QR会計のときに、相談して決めた金額（pt）を入力します</FieldHelp>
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
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  stockQuantity: event.target.value,
                }))
              }
              placeholder="空欄なら無制限"
              disabled={isSaving}
            />
            <FieldHelp>空欄にすると在庫数を制限しません</FieldHelp>
          </FormRow>

          <FormRow>
            <FieldLabel required>表示順</FieldLabel>
            <Input
              type="number"
              min={0}
              max={9999}
              step={1}
              inputMode="numeric"
              value={form.sortOrder}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  sortOrder: event.target.value,
                }))
              }
              disabled={isSaving}
            />
          </FormRow>
        </div>

        <FormRow>
          <FieldLabel required>公開状態</FieldLabel>
          <Select
            value={form.status}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                status: event.target.value as ProductStatus,
              }))
            }
            disabled={isSaving}
          >
            <option value="active">公開中</option>
            <option value="archived">公開停止</option>
          </Select>
          <FieldHelp>公開中の商品だけがQR会計の商品一覧に表示されます</FieldHelp>
        </FormRow>
      </Modal>

      <ConfirmModal
        open={hasLoaded && statusTarget !== null}
        onClose={() => setStatusTarget(null)}
        onConfirm={changeProductStatus}
        title={
          statusTarget?.nextStatus === "active"
            ? "商品を再公開しますか？"
            : "商品の公開を停止しますか？"
        }
        description={
          statusTarget?.nextStatus === "active"
            ? `「${statusTarget?.product.name ?? ""}」をQR会計の商品一覧に戻します。`
            : `「${statusTarget?.product.name ?? ""}」をQR会計の商品一覧から非表示にします。過去の利用履歴は残ります。`
        }
        confirmLabel={
          statusTarget?.nextStatus === "active" ? "再公開する" : "公開を停止"
        }
        confirmVariant={
          statusTarget?.nextStatus === "active" ? "primary" : "danger"
        }
      />

      <ConfirmModal
        open={hasLoaded && deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={removeProduct}
        title="商品を削除しますか？"
        description={`「${deleteTarget?.name ?? ""}」を削除します。元に戻せません。決済に使われた商品は削除できないため、公開停止にしてください。`}
        confirmLabel="削除する"
        confirmVariant="danger"
      />
    </PageContainer>
  );
}
