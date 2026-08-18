export const DASHBOARD_SOURCE_KEYS = [
  "players",
  "promos",
  "points",
  "purchases",
  "sessions",
  "session-corrections",
] as const;

export type DashboardSourceKey = (typeof DASHBOARD_SOURCE_KEYS)[number];

export type DashboardSourceValues<
  T extends { [K in DashboardSourceKey]: unknown },
> = T;

export type DashboardLoaders<
  T extends { [K in DashboardSourceKey]: unknown },
> = {
  [K in DashboardSourceKey]: () => Promise<T[K]>;
};

export type DashboardLoadState<
  T extends { [K in DashboardSourceKey]: unknown },
> = {
  values: T;
  errors: DashboardSourceKey[];
  status: "success" | "partial" | "failure";
};

type PendingPromotion = {
  playerId: string;
  adminStatus: "pending" | "approved" | "rejected";
};

type FetchLike = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

export function dashboardApiErrorStatus(error: unknown): 401 | 403 | 500 {
  if (
    error &&
    typeof error === "object" &&
    "name" in error &&
    error.name === "AuthError" &&
    "statusCode" in error &&
    (error.statusCode === 401 || error.statusCode === 403)
  ) {
    return error.statusCode;
  }
  return 500;
}

export function summarizePendingPromotions<T extends PendingPromotion>(rows: T[]) {
  const pendingRows = rows.filter((row) => row.adminStatus === "pending");
  const playerCount = new Set(pendingRows.map((row) => row.playerId)).size;
  const applicationCount = pendingRows.length;

  return {
    rows: pendingRows,
    playerCount,
    applicationCount,
    label: `${playerCount}人（${applicationCount}件）`,
  };
}

async function readJsonObject(response: Response): Promise<Record<string, unknown>> {
  if (!response.ok) {
    throw new Error(`dashboard request failed with HTTP ${response.status}`);
  }

  const body: unknown = await response.json();
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error("dashboard response is invalid");
  }
  return body as Record<string, unknown>;
}

export async function fetchDashboardPlayers<T>(
  fetcher: FetchLike = fetch,
): Promise<T[]> {
  const body = await readJsonObject(await fetcher("/api/players/list"));
  if (!Array.isArray(body.players)) {
    throw new Error("players response is invalid");
  }
  return body.players as T[];
}

export async function fetchDashboardPromos<TRecord, TPromotion>(
  fetcher: FetchLike = fetch,
): Promise<{ records: TRecord[]; promotions: TPromotion[] }> {
  const body = await readJsonObject(await fetcher("/api/promo/list"));
  if (!Array.isArray(body.records) || !Array.isArray(body.promotions)) {
    throw new Error("promos response is invalid");
  }
  return {
    records: body.records as TRecord[],
    promotions: body.promotions as TPromotion[],
  };
}

export async function loadDashboardData<
  T extends { [K in DashboardSourceKey]: unknown },
>(loaders: DashboardLoaders<T>, previousValues: T): Promise<DashboardLoadState<T>> {
  const settled = await Promise.allSettled(
    DASHBOARD_SOURCE_KEYS.map((key) => loaders[key]()),
  );
  const values = { ...previousValues };
  const errors: DashboardSourceKey[] = [];

  settled.forEach((result, index) => {
    const key = DASHBOARD_SOURCE_KEYS[index];
    if (result.status === "fulfilled") {
      values[key] = result.value;
    } else {
      errors.push(key);
    }
  });

  return {
    values,
    errors,
    status:
      errors.length === 0
        ? "success"
        : errors.length === DASHBOARD_SOURCE_KEYS.length
          ? "failure"
          : "partial",
  };
}

type ApprovalResult = { success: boolean; error?: string };
type RefreshResult = { errors: readonly DashboardSourceKey[] };

export async function approveAndRefreshDashboard<TRefresh extends RefreshResult>(
  approve: () => Promise<ApprovalResult>,
  refresh: () => Promise<TRefresh>,
  onApproved?: () => void,
): Promise<{
  approved: boolean;
  approvalError?: string;
  refresh?: TRefresh;
  reloadFailed: boolean;
}> {
  let approval: ApprovalResult;
  try {
    approval = await approve();
  } catch {
    return { approved: false, reloadFailed: false };
  }

  if (!approval.success) {
    return {
      approved: false,
      approvalError: approval.error,
      reloadFailed: false,
    };
  }

  onApproved?.();

  try {
    const refreshResult = await refresh();
    return {
      approved: true,
      refresh: refreshResult,
      reloadFailed: refreshResult.errors.length > 0,
    };
  } catch {
    return { approved: true, reloadFailed: true };
  }
}
