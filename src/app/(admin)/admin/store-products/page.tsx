"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { StatusTag } from "@/components/ui/status-tag";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toaster";
import { getStoreProducts } from "@/lib/actions/store-products";

type Product = Awaited<ReturnType<typeof getStoreProducts>>[number];

const CATEGORY_LABEL: Record<string, string> = {
  lodging: "宿泊",
  meal: "食事",
  other: "その他",
};

export default function AdminStoreProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setProducts(await getStoreProducts());
    } catch (error) {
      toast(
        error instanceof Error ? error.message : "商品を読み込めませんでした",
        "danger",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const grouped = useMemo(() => {
    const map = new Map<string, { roomName: string; products: Product[] }>();
    for (const product of products) {
      const current = map.get(product.room.id);
      if (current) current.products.push(product);
      else {
        map.set(product.room.id, {
          roomName: product.room.name,
          products: [product],
        });
      }
    }
    return Array.from(map.entries());
  }, [products]);

  return (
    <PageContainer>
      <PageHeader
        title="店舗商品一覧"
        description="各店舗がQR会計で提供している商品を監査できます"
        actions={
          <Button variant="secondary" onClick={() => void load()} disabled={loading}>
            更新
          </Button>
        }
      />

      {loading ? (
        <Card className="py-10 text-center text-[13px] text-[color:var(--ink-3)]">
          読み込み中...
        </Card>
      ) : grouped.length === 0 ? (
        <Card className="py-10 text-center text-[13px] text-[color:var(--ink-3)]">
          登録商品はありません
        </Card>
      ) : (
        <div className="space-y-6">
          {grouped.map(([roomId, group]) => (
            <section key={roomId}>
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-[16px] font-bold text-[color:var(--ink-1)]">
                  {group.roomName}
                </h2>
                <span className="text-[11px] text-[color:var(--ink-4)]">
                  {`${group.products.length}商品`}
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {group.products.map((product) => (
                  <Card key={product.id} className="!p-4">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <StatusTag tone={product.status === "active" ? "success" : "neutral"}>
                        {product.status === "active" ? "公開中" : "停止中"}
                      </StatusTag>
                      <StatusTag tone="info">
                        {CATEGORY_LABEL[product.category] ?? "その他"}
                      </StatusTag>
                      {product.stockQuantity === 0 && (
                        <StatusTag tone="danger">在庫切れ</StatusTag>
                      )}
                    </div>
                    <h3 className="font-bold text-[color:var(--ink-1)]">{product.name}</h3>
                    {product.description && (
                      <p className="mt-1 line-clamp-2 text-[12px] text-[color:var(--ink-3)]">
                        {product.description}
                      </p>
                    )}
                    <div className="mt-3 flex items-end justify-between">
                      <span className="text-[11px] text-[color:var(--ink-4)]">
                        在庫 {product.stockQuantity === null ? "無制限" : product.stockQuantity}
                      </span>
                      <span className="text-[18px] font-bold tabular-nums text-[color:var(--ink-1)]">
                        {product.pricePoints.toLocaleString()}
                        <span className="ml-1 text-[10px] text-[color:var(--ink-4)]">pt</span>
                      </span>
                    </div>
                  </Card>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </PageContainer>
  );
}
