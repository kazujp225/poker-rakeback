import type { AdminSessionBuyin } from "@/lib/actions/sessions";
import type { AdminPointEntry, AdminPointPage, AdminPointPageParams } from "./admin-point-page";

export type AdminApprovalEntry = Pick<AdminPointEntry,
  "id" | "playerName" | "playerEmail" | "roomName" | "roomTimezone" | "sessionId" |
  "sessionStartedAt" | "sessionEndedAt" | "sessionPlayMinutes" |
  "entryType" | "pointsDelta" | "status" | "note" | "createdAt"
> & {
  kind: "ledger" | "buyin";
  sourceId: string;
  pointsUnavailable: boolean;
};

export type AdminApprovalPage = Omit<AdminPointPage, "items"> & { items: AdminApprovalEntry[] };
export type AdminApprovalTarget = Pick<AdminApprovalEntry, "kind" | "sourceId">;

export function approvalKey(target: AdminApprovalTarget) {
  return `${target.kind}:${target.sourceId}`;
}

export async function loadAdminApprovalQueue(
  params: AdminPointPageParams,
  buyins: AdminSessionBuyin[],
  loadLedger: (params: AdminPointPageParams) => Promise<AdminPointPage>,
): Promise<AdminApprovalPage> {
  // ポイント付与済みのバイインは台帳で表示する。0pt承認は台帳がないため履歴に残す。
  const buyinEntries: AdminApprovalEntry[] = buyins
    .filter((row) => (row.status !== "approved" || row.points === 0) && (
      params.filter === "all" ||
      (params.filter === "pending" && row.status === "pending") ||
      (params.filter === "confirmed" && row.status === "approved") ||
      (params.filter === "rejected" && row.status === "rejected")
    ))
    .map((row) => ({
      kind: "buyin",
      sourceId: row.id,
      id: `buyin:${row.id}`,
      playerName: row.player.screenName,
      playerEmail: row.player.email,
      roomName: row.roomName,
      roomTimezone: row.timezone,
      sessionId: null,
      sessionStartedAt: row.startedAt,
      sessionEndedAt: null,
      sessionPlayMinutes: null,
      entryType: "buyin",
      pointsDelta: row.points ?? 0,
      pointsUnavailable: row.points === null,
      status: row.status,
      note: `バイイン申請 / レート ${row.rateLabel ?? "-"} / バイイン数 ${row.buyinCount}`,
      createdAt: row.occurredAt,
    }));

  const first = await loadLedger({ ...params, page: 1, pageSize: 100 });
  const total = first.total + buyinEntries.length;
  const totalPages = Math.max(1, Math.ceil(total / params.pageSize));
  const page = Math.min(params.page, totalPages);
  const offset = (page - 1) * params.pageSize;
  // バイインが前に挿入される分も含めて候補を取り、共通の並び順でページを切る。
  const ledgerStart = Math.floor(Math.max(0, offset - buyinEntries.length) / 100) * 100;
  const ledgerEnd = Math.min(first.total, offset + params.pageSize);
  const pages: AdminPointPage[] = [];
  for (let start = ledgerStart; start < ledgerEnd; start += 100) {
    pages.push(start === 0 ? first : await loadLedger({ ...params, page: start / 100 + 1, pageSize: 100 }));
  }
  const ledgerEntries: AdminApprovalEntry[] = pages.flatMap((result) => result.items.map((entry) => ({
    ...entry,
    kind: "ledger" as const,
    sourceId: entry.id,
    id: `ledger:${entry.id}`,
    pointsUnavailable: false,
  })));
  const entries = [...ledgerEntries, ...buyinEntries].sort((left, right) =>
    right.createdAt.localeCompare(left.createdAt) || right.id.localeCompare(left.id),
  );
  return {
    items: entries.slice(offset - ledgerStart, offset - ledgerStart + params.pageSize),
    total,
    totalPages,
    page,
    pageSize: params.pageSize,
  };
}
