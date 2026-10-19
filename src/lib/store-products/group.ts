// 管理者が全店舗・複数店舗に同じ内容で作った商品は、店舗ごとに1行ずつ保存される。
// 画面では「同じ内容（名前・説明・カテゴリ・価格）」の行を1つの商品としてまとめて見せる。
type GroupableProduct = {
  name: string;
  description: string | null;
  category: string;
  pricePoints: number;
  sortOrder?: number;
};

export type StoreProductGroup<T> = {
  key: string;
  /** 代表として表示に使う行（最初の行） */
  first: T;
  products: T[];
};

export function storeProductGroupKey(product: GroupableProduct): string {
  return JSON.stringify([product.name, product.description ?? "", product.category, product.pricePoints]);
}

/** 元の並び順を保ったまま、同じ内容の商品をまとめる。 */
export function groupStoreProducts<T extends GroupableProduct>(products: T[]): StoreProductGroup<T>[] {
  const groups = new Map<string, StoreProductGroup<T>>();
  for (const product of products) {
    const key = storeProductGroupKey(product);
    const current = groups.get(key);
    if (current) current.products.push(product);
    else groups.set(key, { key, first: product, products: [product] });
  }
  return [...groups.values()];
}

/** 国で絞り込んでからグループ化し、選択していない国の商品を申請候補に混ぜない。 */
export function productsForCountry<T extends { room: { country: { id: string } } }>(products: T[], countryId: string): T[] {
  return countryId === "all" ? products : products.filter((product) => product.room.country.id === countryId);
}

/** 移動先の位置へ挿入し、間の商品の順序を保つ。 */
export function moveProductGroupIds(ids: string[], sourceId: string, targetId: string): string[] {
  const from = ids.indexOf(sourceId);
  const to = ids.indexOf(targetId);
  if (from < 0 || to < 0 || from === to) return [...ids];
  const next = [...ids];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** 「全店舗」または店舗名（多いときは先頭だけ）を返す。 */
export function storeNamesLabel(names: string[], totalStores: number, limit = 3): string {
  // 店舗が1つしかないときは「全店舗」と言わず、店舗名を出す。
  if (totalStores > 1 && names.length >= totalStores) return `全店舗（${names.length}店舗）`;
  if (names.length <= limit) return names.join("、");
  return `${names.slice(0, limit).join("、")} ほか${names.length - limit}店舗`;
}
