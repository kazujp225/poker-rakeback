"use client";

import { cn } from "@/lib/cn";
import {
  Children,
  cloneElement,
  Fragment,
  isValidElement,
  useEffect,
  useState,
  type HTMLAttributes,
  type ReactElement,
  type ReactNode,
  type TdHTMLAttributes,
  type ThHTMLAttributes,
} from "react";

const DEFAULT_PAGE_SIZES = [10, 25, 50] as const;

function nodeText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join("");
  if (isValidElement<{ children?: ReactNode; className?: string }>(node)) {
    // sr-only はスクリーンリーダー専用の説明文。data-label に流すと
    // カード表示(狭幅)で「表示中の承認待ち申請をすべて選択」がラベルとして見えてしまう。
    if (/(?:^|\s)sr-only(?:\s|$)/.test(node.props.className ?? "")) return "";
    return nodeText(node.props.children);
  }
  return "";
}

// 条件付きの列を <>...</> で囲むと Children.toArray では1要素になり、見出しと本文の列番号がずれる。
function rowCells(children: ReactNode): ReactNode[] {
  return Children.toArray(children).flatMap((child) =>
    isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment
      ? rowCells(child.props.children)
      : [child],
  );
}

export type DataColumnKind =
  | "default"
  | "identity"
  | "wide"
  | "datetime"
  | "amount"
  | "status"
  | "action";

export function getDataColumnKind(label: string): DataColumnKind {
  if (/操作|詳細/.test(label)) return "action";
  if (/ステータス|状態|種別/.test(label)) return "status";
  if (/金額|価格|料金|報酬|残高|合計|ポイント|(?:付与|利用|交換|購入|獲得).*pt|pt$/i.test(label)) {
    return "amount";
  }
  if (/日時|日付|開始|終了|期間|訪問予定|申込|承認日|更新日|作成日|反映予定/.test(label)) {
    return "datetime";
  }
  if (/プレイヤー|ユーザー|メール|アカウント|ID/.test(label)) return "identity";
  if (/プロモーション|キャンペーン|店舗|会場|タイトル|内容|備考|提出書類|対象/.test(label)) {
    return "wide";
  }
  return "default";
}

type DataTableProps = HTMLAttributes<HTMLTableElement> & {
  paginated?: boolean;
  stickyActions?: boolean;
  wideScrollable?: boolean;
  scrollLabel?: string;
  initialPageSize?: number;
  pageSizeOptions?: readonly number[];
};

export function DataTable({
  className,
  children,
  paginated = false,
  stickyActions = false,
  wideScrollable = false,
  scrollLabel = "データテーブル（横スクロール可能）",
  initialPageSize = 10,
  pageSizeOptions = DEFAULT_PAGE_SIZES,
  ...props
}: DataTableProps) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);
  const tableChildren = Children.toArray(children);
  const body = tableChildren.find(
    (child) => isValidElement(child) && child.type === TBody
  ) as ReactElement<{ children?: ReactNode }> | undefined;
  const head = tableChildren.find(
    (child) => isValidElement(child) && child.type === THead
  ) as ReactElement<{ children?: ReactNode }> | undefined;
  const headRow = head
    ? Children.toArray(head.props.children).find(
        (child) => isValidElement(child) && child.type === TR
      ) as ReactElement<{ children?: ReactNode }> | undefined
    : undefined;
  const headerLabels = headRow
    ? rowCells(headRow.props.children)
        .filter((cell) => isValidElement(cell) && cell.type === TH)
        .map((cell) =>
          nodeText((cell as ReactElement<{ children?: ReactNode }>).props.children).trim()
        )
    : [];
  const headerKinds = headRow
    ? rowCells(headRow.props.children)
        .filter((cell) => isValidElement(cell) && cell.type === TH)
        .map((cell) => {
          const typedCell = cell as ReactElement<{
            children?: ReactNode;
            column?: DataColumnKind;
          }>;
          return typedCell.props.column ?? getDataColumnKind(nodeText(typedCell.props.children).trim());
        })
    : [];
  const bodyRows = body ? Children.toArray(body.props.children) : [];
  const dataRows = bodyRows.filter(
    (row) => !(isValidElement(row) && row.type === EmptyRow)
  );
  const totalRows = dataRows.length;
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
  const safePage = Math.min(page, totalPages);
  const rowSignature = dataRows
    .map((row, index) => (isValidElement(row) ? String(row.key ?? index) : String(index)))
    .join("|");

  useEffect(() => {
    setPage(1);
  }, [rowSignature]);

  const visibleRows = totalRows === 0
    ? bodyRows
    : dataRows.slice((safePage - 1) * pageSize, safePage * pageSize);
  const responsiveRows = visibleRows.map((row) => {
    if (!isValidElement<{ children?: ReactNode }>(row) || row.type !== TR) return row;
    const cells = rowCells(row.props.children).map((cell, index) => {
      if (!isValidElement(cell) || cell.type !== TD) return cell;
      return cloneElement(
        cell as ReactElement<TdHTMLAttributes<HTMLTableCellElement>>,
        {
          "data-label": headerLabels[index] ?? "",
          "data-column-kind": headerKinds[index] ?? getDataColumnKind(headerLabels[index] ?? ""),
        } as TdHTMLAttributes<HTMLTableCellElement>,
      );
    });
    return cloneElement(row, undefined, cells);
  });
  const renderedChildren = body
    ? tableChildren.map((child) =>
        child === body ? cloneElement(body, undefined, responsiveRows) : child
      )
    : children;
  const firstVisible = totalRows === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const lastVisible = Math.min(safePage * pageSize, totalRows);

  return (
    <div className="min-w-0 max-w-full">
      <div
        className={cn(
          "data-table-shell max-w-full overflow-x-auto border border-[color:var(--line)] rounded-[3px] bg-transparent",
          wideScrollable && "data-table-shell--wide",
        )}
        tabIndex={wideScrollable ? 0 : undefined}
        role={wideScrollable ? "region" : undefined}
        aria-label={wideScrollable ? scrollLabel : undefined}
      >
        <table
          className={cn(
            "data-table-responsive w-full table-auto text-[13px] sm:text-[14px]",
            stickyActions && "data-table-sticky-actions",
            wideScrollable && "data-table-responsive--wide",
            className
          )}
          {...props}
        >
          {renderedChildren}
        </table>
      </div>
      {paginated && totalRows > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[12px] text-[color:var(--ink-3)]">
          <span
            className="tabular-nums"
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            {`${firstVisible}〜${lastVisible} / ${totalRows}件`}
          </span>
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
            <label className="flex shrink-0 items-center gap-2 whitespace-nowrap">
              <span className="whitespace-nowrap">表示件数</span>
              <select
                aria-label="表示件数"
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setPage(1);
                }}
                className="h-8 rounded-[2px] border border-[color:var(--surface-5)] bg-[color:var(--surface-3)] px-2 text-[12px] text-[color:var(--ink-1)]"
              >
                {pageSizeOptions.map((size) => (
                  <option key={size} value={size}>{`${size}件`}</option>
                ))}
              </select>
            </label>
            {/* 前へ/位置/次へ は1つの塊として折り返す。個別に折り返すと「次へ」だけ行に取り残される。 */}
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                className="h-8 shrink-0 whitespace-nowrap rounded-[2px] border border-[color:var(--surface-5)] px-3 font-bold text-[color:var(--ink-1)] disabled:cursor-not-allowed disabled:opacity-30"
                disabled={safePage === 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                前へ
              </button>
              <span className="min-w-14 shrink-0 whitespace-nowrap text-center tabular-nums">{safePage} / {totalPages}</span>
              <button
                type="button"
                className="h-8 shrink-0 whitespace-nowrap rounded-[2px] border border-[color:var(--surface-5)] px-3 font-bold text-[color:var(--ink-1)] disabled:cursor-not-allowed disabled:opacity-30"
                disabled={safePage === totalPages}
                onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
              >
                次へ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function THead({ className, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className={cn("bg-[color:var(--surface-4)]", className)} {...props} />;
}

export function TBody(props: HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody {...props} />;
}

export function TR({ className, ...props }: HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cn("border-b border-[color:var(--line)] last:border-b-0 hover:bg-[color:var(--surface-4)]", className)} {...props} />;
}

export function TH({
  className,
  column,
  scope = "col",
  ...props
}: ThHTMLAttributes<HTMLTableCellElement> & { column?: DataColumnKind }) {
  const label = nodeText(props.children).trim();
  return (
    <th
      scope={scope}
      data-column-kind={column ?? getDataColumnKind(label)}
      className={cn(
        "text-left px-3 h-11 font-bold text-[color:var(--ink-1)] whitespace-nowrap text-[12px] sm:text-[13px]",
        className
      )}
      {...props}
    />
  );
}

export function TD({
  className,
  children,
  column,
  ...props
}: TdHTMLAttributes<HTMLTableCellElement> & { column?: DataColumnKind }) {
  return (
    <td
      data-column-kind={column}
      className={cn("px-3 py-2 align-top text-[color:var(--ink-3)] break-words text-[12px] sm:text-[13px]", className)}
      {...props}
    >
      <div className="data-table-cell-content">{children}</div>
    </td>
  );
}

export function EmptyRow({ colSpan, children }: { colSpan: number; children?: React.ReactNode }) {
  return (
    <tr className="data-table-empty-row">
      <td data-label="" colSpan={colSpan} className="px-3 py-8 text-center text-[color:var(--ink-4)] text-[14px]">
        {children ?? "データがありません"}
      </td>
    </tr>
  );
}
