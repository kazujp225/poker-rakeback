import {
  calculateAvailableBalance,
  type BalanceEntry,
} from "./balance-calculation";
import { storeDayRange, uniqueTimezones } from "@/lib/time/store-day";

export type AdminPointFilter = "pending" | "confirmed" | "rejected" | "all";
export type AdminPointPageSize = 10 | 25 | 50 | 100;
export type AdminPointPageParams = {
  filter: AdminPointFilter;
  page: number;
  pageSize: AdminPointPageSize;
};

export type AdminPointEntry = {
  id: string;
  playerId: string;
  playerName: string;
  playerEmail: string | null;
  roomName: string | null;
  /** 稼働の店舗の国のタイムゾーン（IANA）。稼働の時刻は店舗の現地時刻で表示する。 */
  roomTimezone?: string | null;
  sessionId: string | null;
  sessionStartedAt: string | null;
  sessionEndedAt: string | null;
  sessionPlayMinutes: number | null;
  entryType: string;
  pointsDelta: number;
  balanceAfter: number;
  currentBalance: number;
  status: string;
  note: string | null;
  createdAt: string;
  approvedAt: string | null;
  approvedByActorType: string | null;
  effectiveAt: string;
};

export type AdminPointEntryWithoutCurrentBalance = Omit<
  AdminPointEntry,
  "currentBalance"
>;

export type AdminPointPage = {
  items: AdminPointEntry[];
  page: number;
  pageSize: AdminPointPageSize;
  total: number;
  totalPages: number;
};

export type AdminPointSummary = {
  pendingCount: number;
  todayPendingPoints: number;
};

type AdminPointWhere = {
  entryType: { in: string[] };
  status: string | { in: string[] };
};

export type AdminPointPageQueries = {
  countEntries(args: { where: AdminPointWhere }): Promise<number>;
  findEntries(args: {
    where: AdminPointWhere;
    orderBy: [{ createdAt: "desc" }, { id: "desc" }];
    skip: number;
    take: AdminPointPageSize;
  }): Promise<AdminPointEntryWithoutCurrentBalance[]>;
  findConfirmedLedgerEntries(args: {
    where: {
      playerId: { in: string[] };
      status: { in: string[] };
      effectiveAt: { lte: Date };
    };
    orderBy: [
      { effectiveAt: "asc" },
      { createdAt: "asc" },
      { id: "asc" },
    ];
    select: {
      id: true;
      playerId: true;
      entryType: true;
      pointsDelta: true;
      effectiveAt: true;
      expiresAt: true;
      createdAt: true;
    };
  }): Promise<Array<BalanceEntry & { playerId: string }>>;
};

export type AdminPointPageRepository = {
  runInTransaction<T>(
    operation: (queries: AdminPointPageQueries) => Promise<T>,
  ): Promise<T>;
};

export type AdminPointSummaryQueries = {
  countPendingEntries(args: {
    where: {
      status: "pending";
      entryType: { in: string[] };
    };
  }): Promise<number>;
  aggregateTodayPendingPoints(args: {
    where: {
      status: "pending";
      entryType: { in: string[] };
    } & (
      | { createdAt: { gte: Date; lt: Date } }
      | { OR: AdminPointTodayWindow[] }
    );
    _sum: { pointsDelta: true };
  }): Promise<{ _sum: { pointsDelta: number | null } }>;
};

/** 店舗の国ごとの「本日」。稼働に紐づかない付与は日本時間の本日で数える。 */
export type AdminPointTodayWindow =
  | {
      relatedSession: { room: { country: { timezone: string } } };
      createdAt: { gte: Date; lt: Date };
    }
  | { relatedSessionId: null; createdAt: { gte: Date; lt: Date } };

const FILTERS: AdminPointFilter[] = [
  "pending",
  "confirmed",
  "rejected",
  "all",
];
const PAGE_SIZES: AdminPointPageSize[] = [10, 25, 50, 100];
const GRANT_ENTRY_TYPES = ["grant", "grant_bonus", "point2_activate"];

export function adminPointStatuses(filter: AdminPointFilter): string[] {
  if (filter === "pending") return ["pending"];
  if (filter === "confirmed") return ["approved", "applied"];
  if (filter === "rejected") return ["rejected"];
  return ["pending", "approved", "applied", "rejected"];
}

function parseAdminPointPageParams(input: unknown): AdminPointPageParams {
  if (!input || typeof input !== "object") {
    throw new Error("ポイント一覧の条件が不正です");
  }

  const { filter, page, pageSize } = input as Record<string, unknown>;
  if (
    typeof filter !== "string" ||
    !FILTERS.includes(filter as AdminPointFilter) ||
    typeof page !== "number" ||
    !Number.isInteger(page) ||
    page < 1 ||
    typeof pageSize !== "number" ||
    !PAGE_SIZES.includes(pageSize as AdminPointPageSize)
  ) {
    throw new Error("ポイント一覧の条件が不正です");
  }

  return {
    filter: filter as AdminPointFilter,
    page,
    pageSize: pageSize as AdminPointPageSize,
  };
}

function pointWhere(filter: AdminPointFilter): AdminPointWhere {
  const statuses = adminPointStatuses(filter);
  return {
    entryType: { in: [...GRANT_ENTRY_TYPES] },
    status: statuses.length === 1 ? statuses[0] : { in: statuses },
  };
}

export async function loadAdminPointPage(
  input: unknown,
  repository: AdminPointPageRepository,
  now = new Date(),
): Promise<AdminPointPage> {
  const params = parseAdminPointPageParams(input);
  const where = pointWhere(params.filter);

  return repository.runInTransaction(async (queries) => {
    const total = await queries.countEntries({ where });
    const totalPages = Math.max(1, Math.ceil(total / params.pageSize));
    const page = Math.min(params.page, totalPages);
    const entries = await queries.findEntries({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * params.pageSize,
      take: params.pageSize,
    });
    const playerIds = [...new Set(entries.map((entry) => entry.playerId))];
    const confirmedEntries =
      playerIds.length === 0
        ? []
        : await queries.findConfirmedLedgerEntries({
            where: {
              playerId: { in: playerIds },
              status: { in: ["approved", "applied"] },
              effectiveAt: { lte: now },
            },
            orderBy: [
              { effectiveAt: "asc" },
              { createdAt: "asc" },
              { id: "asc" },
            ],
            select: {
              id: true,
              playerId: true,
              entryType: true,
              pointsDelta: true,
              effectiveAt: true,
              expiresAt: true,
              createdAt: true,
            },
          });
    const entriesByPlayer = new Map<string, BalanceEntry[]>();
    for (const entry of confirmedEntries) {
      const rows = entriesByPlayer.get(entry.playerId) ?? [];
      rows.push(entry);
      entriesByPlayer.set(entry.playerId, rows);
    }

    // 残高はプレイヤー単位で1回だけ計算する（行数ぶん再計算しない）。
    const balanceByPlayer = new Map<string, number>();
    for (const playerId of playerIds) {
      balanceByPlayer.set(
        playerId,
        calculateAvailableBalance(entriesByPlayer.get(playerId) ?? [], now),
      );
    }

    return {
      items: entries.map((entry) => ({
        ...entry,
        currentBalance: balanceByPlayer.get(entry.playerId) ?? 0,
      })),
      page,
      pageSize: params.pageSize,
      total,
      totalPages,
    };
  });
}

export function getJstDayRange(now: Date): { start: Date; end: Date } {
  const jst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const year = jst.getUTCFullYear();
  const month = jst.getUTCMonth();
  const day = jst.getUTCDate();
  const offset = 9 * 60 * 60 * 1000;
  return {
    start: new Date(Date.UTC(year, month, day) - offset),
    end: new Date(Date.UTC(year, month, day + 1) - offset),
  };
}

/**
 * storeTimezones を渡すと、「本日」を店舗の国の現地日付で数える
 * （稼働の店舗のタイムゾーンごとにその国の本日の範囲を取る）。
 * 渡さない場合は従来どおり日本時間の本日。
 */
export async function loadAdminPointSummary(
  now: Date,
  queries: AdminPointSummaryQueries,
  storeTimezones?: string[],
): Promise<AdminPointSummary> {
  const entryType = { in: [...GRANT_ENTRY_TYPES] };
  const { start, end } = getJstDayRange(now);
  const timezones = uniqueTimezones(storeTimezones ?? []);
  const todayFilter =
    timezones.length === 0
      ? { createdAt: { gte: start, lt: end } }
      : {
          OR: [
            ...timezones.map((timezone): AdminPointTodayWindow => {
              const range = storeDayRange(now, timezone);
              return {
                relatedSession: { room: { country: { timezone } } },
                createdAt: { gte: range.start, lt: range.end },
              };
            }),
            { relatedSessionId: null, createdAt: { gte: start, lt: end } },
          ],
        };
  const [pendingCount, today] = await Promise.all([
    queries.countPendingEntries({
      where: { status: "pending", entryType },
    }),
    queries.aggregateTodayPendingPoints({
      where: {
        status: "pending",
        entryType,
        ...todayFilter,
      },
      _sum: { pointsDelta: true },
    }),
  ]);

  return {
    pendingCount,
    todayPendingPoints: today._sum.pointsDelta ?? 0,
  };
}
