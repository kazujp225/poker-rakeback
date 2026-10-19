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

export type DashboardLoaderController<
  T extends { [K in DashboardSourceKey]: unknown },
> = {
  load: () => Promise<DashboardLoadState<T>>;
};

type PendingPromotion = {
  playerId: string;
  adminStatus: "pending" | "approved" | "rejected" | "ended";
};

type FetchLike = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

export { apiErrorStatus as dashboardApiErrorStatus } from "@/lib/api/error-status";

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

export type DashboardPlayerSummary = {
  id: string;
  realNameAlpha: string;
  screenName: string;
  status: string;
  registrationStage: string;
  createdAt: string;
};

export async function fetchDashboardPlayerSummary(
  fetcher: FetchLike = fetch,
): Promise<{ total: number; players: DashboardPlayerSummary[] }> {
  const body = await readJsonObject(await fetcher("/api/players/dashboard"));
  if (!Number.isSafeInteger(body.total) || (body.total as number) < 0 || !Array.isArray(body.players)) {
    throw new Error("player summary response is invalid");
  }
  return body as { total: number; players: DashboardPlayerSummary[] };
}

export async function fetchDashboardPromos<TRecord, TPromotion>(
  fetcher: FetchLike = fetch,
  options: { documents?: "deferred" } = {},
): Promise<{ records: TRecord[]; promotions: TPromotion[] }> {
  const url = options.documents === "deferred"
    ? "/api/promo/list?documents=deferred"
    : "/api/promo/list";
  const body = await readJsonObject(await fetcher(url));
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
>(
  loaders: DashboardLoaders<T>,
  previousValues: T,
  /** 各ソースが揃った時点で先に描画するためのコールバック（全ソースの完了を待たない）。 */
  onSourceLoaded?: (key: DashboardSourceKey, value: T[DashboardSourceKey]) => void,
): Promise<DashboardLoadState<T>> {
  const settled = await Promise.allSettled(
    DASHBOARD_SOURCE_KEYS.map((key) =>
      Promise.resolve()
        .then(() => loaders[key]())
        .then((value) => {
          // 描画側の失敗でソースを失敗扱いにしない。
          try {
            onSourceLoaded?.(key, value);
          } catch {
            /* 描画側のエラーは読み取り結果に影響させない */
          }
          return value;
        }),
    ),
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

export function createDashboardLoaderController<
  T extends { [K in DashboardSourceKey]: unknown },
>({
  isMounted,
  getValues,
  loadValues,
  applyState,
  setLoading,
}: {
  isMounted: () => boolean;
  getValues: () => T;
  loadValues: (previousValues: T) => Promise<DashboardLoadState<T>>;
  applyState: (state: DashboardLoadState<T>) => void;
  setLoading: (loading: boolean) => void;
}): DashboardLoaderController<T> {
  let inFlight: Promise<DashboardLoadState<T>> | null = null;

  return {
    load() {
      if (inFlight) return inFlight;
      if (isMounted()) setLoading(true);

      const request = Promise.resolve()
        .then(() => loadValues(getValues()))
        .catch(
          (): DashboardLoadState<T> => ({
            values: getValues(),
            errors: [...DASHBOARD_SOURCE_KEYS],
            status: "failure",
          }),
        );
      let tracked: Promise<DashboardLoadState<T>>;
      tracked = request
        .then((state) => {
          if (isMounted()) applyState(state);
          return state;
        })
        .finally(() => {
          if (inFlight === tracked) inFlight = null;
          if (isMounted()) setLoading(false);
        });
      inFlight = tracked;
      return tracked;
    },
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
