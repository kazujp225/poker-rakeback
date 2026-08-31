import type { NextRequest } from "next/server";

/**
 * 一覧APIの共通ページング。
 *
 * take / cursor 無しの findMany はデータ量に比例して応答とメモリが増える。
 * 全ルートで同じ上限と同じレスポンス形（{ items, nextCursor, total }）に揃える。
 */
export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;

export type PageParams = {
  take: number;
  cursor: string | null;
};

export function parsePageParams(request: NextRequest): PageParams {
  const raw = Number(request.nextUrl.searchParams.get("pageSize"));
  const take =
    Number.isInteger(raw) && raw > 0 ? Math.min(raw, MAX_PAGE_SIZE) : DEFAULT_PAGE_SIZE;
  const cursor = request.nextUrl.searchParams.get("cursor");
  return { take, cursor: cursor && cursor.length > 0 ? cursor : null };
}

/** cursor 用の Prisma 引数。安定した orderBy と併用すること。 */
export function cursorArgs(
  cursor: string | null,
): { cursor?: { id: string }; skip?: number } {
  return cursor ? { cursor: { id: cursor }, skip: 1 } : {};
}

/** take+1 件取得した結果から次カーソルを切り出す。 */
export function slicePage<T extends { id: string }>(rows: T[], take: number) {
  const hasMore = rows.length > take;
  const items = hasMore ? rows.slice(0, take) : rows;
  return { items, nextCursor: hasMore ? items[items.length - 1]?.id ?? null : null };
}
