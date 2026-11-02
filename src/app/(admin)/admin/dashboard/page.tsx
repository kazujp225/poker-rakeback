"use client";

import { FALLBACK_TIMEZONE, dateKey as zonedDateKey } from "@/lib/time/zoned-date";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { PageContainer, PageHeader, SectionHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatLedgerNoteForDisplay } from "@/lib/points/ledger-note";
import { StageTag } from "@/components/ui/stage-tag";
import { StatusTag } from "@/components/ui/status-tag";
import { toast } from "@/components/ui/toaster";
import { formatJst, formatJstDate , withJstLabel } from "@/lib/time/format";
import { formatStoreDateTimeYmd } from "@/lib/time/store-time";
import { isStoreToday } from "@/lib/time/store-day";
import type { RegistrationStage } from "@/lib/mock-store/types";
import { getAdminTodayPurchases } from "@/lib/actions/point-payments";
import { approvePoints } from "@/lib/actions/points";
import { getAdminDashboardBundle } from "@/lib/actions/admin-dashboard";
import { approveAdminPointRequests } from "@/lib/actions/admin-point-approvals";
import { approvalKey, type AdminApprovalTarget } from "@/lib/points/admin-approval-queue";
import { MAX_BULK_APPROVAL } from "@/lib/points/approval-limits";
import type {
  AdminPointEntry,
  AdminPointSummary,
} from "@/lib/points/admin-point-page";
import { approvePromoApplication } from "@/lib/actions/promo-applications";
import { PromoApplicationDocuments } from "@/components/promo/application-documents";
import { SessionCorrectionRejectDialog } from "@/components/promo/session-correction-reject-dialog";
import { AdminVisitExtensionRequests } from "@/components/promo/admin-visit-extension-requests";
import { SessionCorrectionBulkDialog, type SessionCorrectionBulkTarget } from "@/components/promo/session-correction-bulk-dialog";
import { DateRange } from "@/components/ui/date-range";
import {
  getAdminActiveSessions,
  reviewSessionBuyin,
  type AdminSessionBuyin,
  type AdminSessionCorrectionRequest,
} from "@/lib/actions/sessions";
import {
  DASHBOARD_SOURCE_KEYS,
  approveAndRefreshDashboard,
  createDashboardLoaderController,
  fetchDashboardPlayers,
  fetchDashboardPlayerSummary,
  type DashboardPlayerSummary,
  fetchDashboardPromos,
  loadDashboardData,
  summarizePendingPromotions,
  type DashboardLoaderController,
  type DashboardSourceKey,
  type DashboardSourceValues,
} from "@/lib/admin/dashboard-data";

type PlayerRow = {
  id: string;
  email: string;
  realNameAlpha: string;
  screenName: string;
  status: string;
  registrationStage: string;
  cumulativePlayMinutes: number;
  usedStores: string[];
  balance: number;
  exchangeHistoryCount: number;
  promoHistoryCount: number;
  lastActiveAt: string | null;
  createdAt: string;
};

type PromoRow = {
  hasPassport?: boolean;
  hasFlightTicket?: boolean;
  id: string;
  playerId: string;
  promotionId?: string;
  promotionTitle: string;
  promotionVenue?: string;
  visitStartDate: string;
  visitEndDate: string;
  // 訪問国のタイムゾーン。利用中・利用予定・終了は訪問国の今日で判定する。
  countryTimezone?: string | null;
  adminStatus: "pending" | "approved" | "rejected" | "ended";
  createdAt: string;
  player: {
    screenName: string;
    realNameAlpha: string;
    email: string;
  };
};

type PromotionContentRow = {
  id: string;
  title: string;
  summary: string | null;
  status: "draft" | "active" | "archived";
  displayStart: string | null;
  displayEnd: string | null;
  venue: string;
  createdAt: string;
};

type PromoVisitPhase = "pending" | "current" | "upcoming" | "completed" | "rejected";
type PromoParticipantFilter = "all" | "approved" | PromoVisitPhase;

type PromotionSummary = {
  key: string;
  promotionId: string | null;
  title: string;
  summary: string | null;
  contentStatus: PromotionContentRow["status"] | "legacy";
  venue: string;
  displayStart: string | null;
  displayEnd: string | null;
  applications: PromoRow[];
  totalCount: number;
  pendingCount: number;
  approvedCount: number;
  currentCount: number;
  upcomingCount: number;
  completedCount: number;
  rejectedCount: number;
};

type ActiveSessionRow = Awaited<ReturnType<typeof getAdminActiveSessions>>[number];
type PurchaseRow = Awaited<ReturnType<typeof getAdminTodayPurchases>>[number];
type SessionCorrectionRow = AdminSessionCorrectionRequest;
type DashboardSources = DashboardSourceValues<{
  players: { total: number; players: DashboardPlayerSummary[] };
  promos: { records: PromoRow[]; promotions: PromotionContentRow[] };
  points: { entries: AdminPointEntry[]; buyins: AdminSessionBuyin[]; summary: AdminPointSummary };
  purchases: PurchaseRow[];
  sessions: ActiveSessionRow[];
  "session-corrections": SessionCorrectionRow[];
}>;
type DashboardApprovalTarget = AdminApprovalTarget & { playerName: string; points: number };
type ApprovalTarget =
  | { kind: "promo"; row: PromoRow }
  | { kind: "point"; row: AdminPointEntry }
  | { kind: "buyin"; row: AdminSessionBuyin }
  | { kind: "bulk"; rows: DashboardApprovalTarget[] };
type DetailKey =
  | "players"
  | "running"
  | "today-grants"
  | "pending-promos"
  | "pending-points"
  | "session-corrections"
  | "today-purchases";

const DETAIL_TITLES: Record<DetailKey, string> = {
  players: "登録プレイヤー一覧",
  running: "稼働中プレイヤー一覧",
  "today-grants": "本日付与予定の明細",
  "pending-promos": "プロモ承認待ち一覧",
  "pending-points": "ポイント承認待ち一覧",
  "session-corrections": "稼働時間修正待ち一覧",
  "today-purchases": "本日のポイント利用明細",
};

const EMPTY_DASHBOARD_VALUES: DashboardSources = {
  players: { total: 0, players: [] },
  promos: { records: [], promotions: [] },
  points: {
    entries: [],
    buyins: [],
    summary: { pendingCount: 0, todayPendingPoints: 0 },
  },
  purchases: [],
  sessions: [],
  "session-corrections": [],
};

const DASHBOARD_SOURCE_LABELS: Record<DashboardSourceKey, string> = {
  players: "プレイヤー",
  promos: "プロモ申込",
  points: "ポイント承認待ち",
  purchases: "ポイント利用",
  sessions: "稼働中プレイヤー",
  "session-corrections": "稼働時間修正待ち",
};

const DETAIL_SOURCE: Record<DetailKey, DashboardSourceKey> = {
  players: "players",
  running: "sessions",
  "today-grants": "points",
  "pending-promos": "promos",
  "pending-points": "points",
  "session-corrections": "session-corrections",
  "today-purchases": "purchases",
};

// 稼働・会計の日時は、日本時間ではなく店舗の国の現地時刻で表示する。
const STORE_TIME_NOTE = "日時は店舗の国の現地時刻です";
const POINT_TIME_NOTE = "日時は店舗の国の現地時刻です（店舗のない明細は日本時間）";

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value;
}

function formatElapsed(startedAt: string, now: number): string {
  const elapsed = Math.max(0, now - new Date(startedAt).getTime());
  const hours = Math.floor(elapsed / 3_600_000);
  const minutes = Math.floor((elapsed % 3_600_000) / 60_000);
  return `${hours}時間${minutes}分`;
}

function formatPlayMinutes(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}時間${minutes}分`;
}

function formatPlayDifference(totalMinutes: number): string {
  if (totalMinutes === 0) return "変更なし";
  return `${totalMinutes > 0 ? "+" : "-"}${formatPlayMinutes(Math.abs(totalMinutes))}`;
}

function promoStatusTag(status: PromoRow["adminStatus"]) {
  if (status === "approved") return <StatusTag tone="success">承認済</StatusTag>;
  if (status === "rejected") return <StatusTag tone="danger">却下</StatusTag>;
  if (status === "ended") return <StatusTag tone="neutral">期間終了</StatusTag>;
  return <StatusTag tone="warning">承認待ち</StatusTag>;
}

function promotionForPointEntry(entry: AdminPointEntry, promos: PromoRow[]) {
  const effectiveDate = dateKey(entry.effectiveAt);
  return (
    promos.find(
      (promo) =>
        promo.playerId === entry.playerId &&
        promo.adminStatus === "approved" &&
        dateKey(promo.visitStartDate) <= effectiveDate &&
        dateKey(promo.visitEndDate) >= effectiveDate,
    ) ?? null
  );
}

function pointTypeLabel(entryType: string) {
  return entryType === "grant_bonus" ? "ボーナス" : "通常付与";
}

function dateKey(value: string) {
  return value.slice(0, 10).replace(/\//g, "-");
}

// 「今日」は申込ごとに訪問国の暦日で決める（日本時間で区切ると、マニラの 23:00〜24:00 に1日早く切り替わる）。
type TodayKeyOf = (row: PromoRow) => string;

function visitTodayKeyFor(timestamp: number): TodayKeyOf {
  const cache = new Map<string, string>();
  return (row) => {
    const zone = row.countryTimezone || FALLBACK_TIMEZONE;
    let key = cache.get(zone);
    if (!key) {
      key = zonedDateKey(timestamp, zone);
      cache.set(zone, key);
    }
    return key;
  };
}

function promoVisitPhase(row: PromoRow, todayKeyOf: TodayKeyOf): PromoVisitPhase {
  if (row.adminStatus === "pending") return "pending";
  if (row.adminStatus === "rejected") return "rejected";
  const todayKey = todayKeyOf(row);
  if (dateKey(row.visitStartDate) > todayKey) return "upcoming";
  if (dateKey(row.visitEndDate) < todayKey) return "completed";
  return "current";
}

function uniquePlayerCount(rows: PromoRow[]) {
  return new Set(rows.map((row) => row.playerId)).size;
}

function summarizePromotion(
  content: PromotionContentRow | null,
  key: string,
  applications: PromoRow[],
  todayKey: TodayKeyOf,
): PromotionSummary {
  const rowsInPhase = (phase: PromoVisitPhase) =>
    applications.filter((application) => promoVisitPhase(application, todayKey) === phase);
  const approved = applications.filter((application) => application.adminStatus === "approved");
  const firstApplication = applications[0];
  return {
    key,
    promotionId: content?.id ?? firstApplication?.promotionId ?? null,
    title: content?.title ?? firstApplication?.promotionTitle ?? "従来のプロモ申込",
    summary: content?.summary ?? null,
    contentStatus: content?.status ?? "legacy",
    venue: content?.venue ?? firstApplication?.promotionVenue ?? "会場未設定",
    displayStart: content?.displayStart ?? null,
    displayEnd: content?.displayEnd ?? null,
    applications,
    totalCount: uniquePlayerCount(applications),
    pendingCount: uniquePlayerCount(rowsInPhase("pending")),
    approvedCount: uniquePlayerCount(approved),
    currentCount: uniquePlayerCount(rowsInPhase("current")),
    upcomingCount: uniquePlayerCount(rowsInPhase("upcoming")),
    completedCount: uniquePlayerCount(rowsInPhase("completed")),
    rejectedCount: uniquePlayerCount(rowsInPhase("rejected")),
  };
}

function buildPromotionSummaries(
  contents: PromotionContentRow[],
  applications: PromoRow[],
  todayKey: TodayKeyOf,
) {
  const knownPromotionIds = new Set(contents.map((content) => content.id));
  const summaries = contents.map((content) =>
    summarizePromotion(
      content,
      `promotion:${content.id}`,
      applications.filter((application) => application.promotionId === content.id),
      todayKey,
    ),
  );
  const extras = new Map<string, PromoRow[]>();
  for (const application of applications) {
    if (application.promotionId && knownPromotionIds.has(application.promotionId)) continue;
    const key = application.promotionId
      ? `missing:${application.promotionId}`
      : `legacy:${application.promotionTitle}`;
    extras.set(key, [...(extras.get(key) ?? []), application]);
  }
  for (const [key, rows] of extras) {
    summaries.push(summarizePromotion(null, key, rows, todayKey));
  }
  return summaries;
}

/** 束ねた読み取りの1ソース分を取り出す。失敗はソース単位のエラーとして投げ直す。 */
function unwrapSource<T>(result: { ok: true; value: T } | { ok: false }): T {
  if (!result.ok) throw new Error("dashboard source unavailable");
  return result.value;
}

export default function AdminDashboardPage() {
  const [dbPlayers, setDbPlayers] = useState<DashboardPlayerSummary[]>([]);
  const [playerTotal, setPlayerTotal] = useState(0);
  const [playerDetails, setPlayerDetails] = useState<{ rows: PlayerRow[]; loading: boolean; error: boolean }>({ rows: [], loading: false, error: false });
  const [playerDetailsAttempt, setPlayerDetailsAttempt] = useState(0);
  const [promos, setPromos] = useState<PromoRow[]>([]);
  const [promotionContents, setPromotionContents] = useState<PromotionContentRow[]>([]);
  const [pendingPoints, setPendingPoints] = useState<AdminPointEntry[]>([]);
  const [pendingBuyins, setPendingBuyins] = useState<AdminSessionBuyin[]>([]);
  const [pointSummary, setPointSummary] = useState<AdminPointSummary>({
    pendingCount: 0,
    todayPendingPoints: 0,
  });
  const [purchases, setPurchases] = useState<PurchaseRow[]>([]);
  const [runningSessions, setRunningSessions] = useState<ActiveSessionRow[]>([]);
  const [sessionCorrections, setSessionCorrections] = useState<SessionCorrectionRow[]>([]);
  const [detailKey, setDetailKey] = useState<DetailKey | null>(null);
  const [selectedPromotionKey, setSelectedPromotionKey] = useState<string | null>(null);
  const [promoParticipantFilter, setPromoParticipantFilter] =
    useState<PromoParticipantFilter>("all");
  const [promoStatusFilter, setPromoStatusFilter] = useState<PromoStatusFilter>("all");
  const [approvalTarget, setApprovalTarget] = useState<ApprovalTarget | null>(null);
  const [rejectCorrectionTarget, setRejectCorrectionTarget] = useState<SessionCorrectionRow | null>(null);
  const [bulkCorrectionTarget, setBulkCorrectionTarget] = useState<SessionCorrectionBulkTarget | null>(null);
  const [dashboardErrors, setDashboardErrors] = useState<DashboardSourceKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadedSources, setLoadedSources] = useState<DashboardSourceKey[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [isApproving, startApproval] = useTransition();
  const mountedRef = useRef(false);
  const dashboardValuesRef = useRef<DashboardSources>(EMPTY_DASHBOARD_VALUES);
  const dashboardControllerRef =
    useRef<DashboardLoaderController<DashboardSources> | null>(null);

  if (!dashboardControllerRef.current) {
    dashboardControllerRef.current = createDashboardLoaderController({
      isMounted: () => mountedRef.current,
      getValues: () => dashboardValuesRef.current,
      loadValues: (previousValues) => {
        // Server Action はブラウザごとに直列実行されるため、4件の読み取りを1往復にまとめる。
        // GET API 由来の players / promos は従来どおり並行して走る。
        const bundle = getAdminDashboardBundle();
        return loadDashboardData(
          {
            players: () => fetchDashboardPlayerSummary(),
            promos: () => fetchDashboardPromos<PromoRow, PromotionContentRow>(fetch, { documents: "deferred" }),
            points: async () => unwrapSource((await bundle).points),
            purchases: async () => unwrapSource((await bundle).purchases),
            sessions: async () => unwrapSource((await bundle).sessions),
            "session-corrections": async () =>
              unwrapSource((await bundle)["session-corrections"]),
          },
          previousValues,
          (key, value) => {
            if (!mountedRef.current) return;
            const values = {
              ...dashboardValuesRef.current,
              [key]: value,
            } as DashboardSources;
            dashboardValuesRef.current = values;
            setDbPlayers(values.players.players);
            setPlayerTotal(values.players.total);
            setPromos(values.promos.records);
            setPromotionContents(values.promos.promotions);
            setPendingPoints(values.points.entries);
            setPendingBuyins(values.points.buyins);
            setPointSummary(values.points.summary);
            setPurchases(values.purchases);
            setRunningSessions(values.sessions);
            setSessionCorrections(values["session-corrections"]);
            setLoadedSources((previous) =>
              previous.includes(key) ? previous : [...previous, key],
            );
          },
        );
      },
      applyState: (next) => {
        dashboardValuesRef.current = next.values;
        setDbPlayers(next.values.players.players);
        setPlayerTotal(next.values.players.total);
        setPromos(next.values.promos.records);
        setPromotionContents(next.values.promos.promotions);
        setPendingPoints(next.values.points.entries);
        setPendingBuyins(next.values.points.buyins);
        setPointSummary(next.values.points.summary);
        setPurchases(next.values.purchases);
        setRunningSessions(next.values.sessions);
        setSessionCorrections(next.values["session-corrections"]);
        setDashboardErrors(next.errors);
        setHasLoaded(true);
      },
      setLoading,
    });
  }

  const loadDashboard = useCallback(() => {
    return dashboardControllerRef.current!.load();
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void loadDashboard();
    return () => {
      mountedRef.current = false;
    };
  }, [loadDashboard]);

  useEffect(() => {
    if (detailKey !== "players") return;
    let cancelled = false;
    setPlayerDetails({ rows: [], loading: true, error: false });
    void fetchDashboardPlayers<PlayerRow>().then(rows => {
      if (!cancelled) setPlayerDetails({ rows: rows.filter(player => player.status !== "deleted"), loading: false, error: false });
    }).catch(() => {
      if (!cancelled) setPlayerDetails({ rows: [], loading: false, error: true });
    });
    return () => { cancelled = true; };
  }, [detailKey, playerDetailsAttempt]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const activePlayers = dbPlayers.filter((player) => player.status !== "deleted");
  const recentPlayers = activePlayers.slice(0, 5);
  const pendingPromoSummary = summarizePendingPromotions(promos);
  const pendingPromos = pendingPromoSummary.rows;
  const initialLoading = loading && !hasLoaded;
  const sourceFailed = (key: DashboardSourceKey) => dashboardErrors.includes(key);
  // 届いたソースから順に描画する（全ソースの完了を待たない）。
  const sourcePending = (key: DashboardSourceKey) =>
    initialLoading && !loadedSources.includes(key);
  const todayKey = visitTodayKeyFor(now);
  const promotionSummaries = buildPromotionSummaries(
    promotionContents,
    promos,
    todayKey,
  );
  const selectedPromotion = promotionSummaries.find(
    (promotion) => promotion.key === selectedPromotionKey,
  ) ?? null;
  // 「本日」は店舗の国の現地日付（店舗のない明細は日本時間）。サーバー側の集計と揃える。
  const todayPendingEntries = pendingPoints.filter(
    (entry) => isStoreToday(entry.createdAt, entry.roomTimezone, now),
  );
  const todayPendingPointTotal = pointSummary.todayPendingPoints;
  // サーバー側で、店舗の国ごとの本日の完了分だけを取得している。
  const todayPurchases = purchases;
  const todayPurchasePoints = todayPurchases.reduce(
    (sum, purchase) => sum + purchase.pointsUsed,
    0,
  );

  function closeApprovalDialog() {
    if (!isApproving) setApprovalTarget(null);
  }

  function confirmApproval() {
    if (!approvalTarget || isApproving || loading) return;
    if (approvalTarget.kind === "buyin" && approvalTarget.row.points === null) return;

    const target = approvalTarget;
    startApproval(async () => {
      if (target.kind === "bulk") {
        try {
          const result = await approveAdminPointRequests(target.rows.map(({ kind, sourceId }) => ({ kind, sourceId })));
          if (!mountedRef.current) return;
          if (result.approvedCount > 0) toast(`${result.approvedCount}件を承認しました`, "success");
          if (result.failed.length > 0) {
            toast(`${result.failed.length}件を承認できませんでした：${result.failed[0].error}`, "danger");
          } else if (result.approvedCount === 0) {
            toast("すでに処理済みです", "info");
          }
        } catch {
          if (mountedRef.current) toast("承認結果を確認できませんでした。一覧を再取得して確認してください", "danger");
        } finally {
          const refreshed = await loadDashboard();
          if (mountedRef.current) {
            if (refreshed.errors.length > 0) toast("一部データを再取得できませんでした。再試行してください", "warning");
            setApprovalTarget(null);
          }
        }
        return;
      }
      const failureMessage =
        target.kind === "promo"
          ? "プロモ申込の承認に失敗しました"
          : target.kind === "buyin"
            ? "バイイン申請の承認に失敗しました"
            : "ポイント付与の承認に失敗しました";
      const successMessage =
        target.kind === "promo"
          ? `${target.row.player.screenName} のプロモ申込を承認しました`
          : target.kind === "buyin"
            ? `${target.row.player.screenName} のバイイン申請を承認しました`
            : `${target.row.playerName} に ${target.row.pointsDelta.toLocaleString()}pt を付与しました`;
      const outcome = await approveAndRefreshDashboard(
        () =>
          target.kind === "promo"
            ? approvePromoApplication(target.row.id)
            : target.kind === "buyin"
              ? reviewSessionBuyin({ buyinId: target.row.id, status: "approved" })
              : approvePoints([target.row.id]),
        loadDashboard,
        () => {
          if (mountedRef.current) toast(successMessage, "success");
        },
      );

      if (!mountedRef.current) return;
      if (!outcome.approved) {
        toast(outcome.approvalError ?? failureMessage, "danger");
        return;
      }
      if (outcome.reloadFailed) {
        toast(
          "承認は完了しましたが、一部データを再取得できませんでした。再試行してください",
          "warning",
        );
      }
      setApprovalTarget(null);
    });
  }

  return (
    <PageContainer className="max-sm:[&_.data-table-shell+div_select]:h-11 max-sm:[&_.data-table-shell+div_button]:h-11">
      <PageHeader
        title="ダッシュボード"
        description="全体サマリーと直近の動き"
        actions={
          <>
            <Button variant="secondary" onClick={() => void loadDashboard()} disabled={loading || isApproving}>
              {loading ? "更新中..." : "更新"}
            </Button>
            <Link href="/guide" className="inline-flex min-h-11 items-center px-3 text-[13px] font-bold underline underline-offset-4">
              操作ガイド
            </Link>
            <Link
              href="/admin/active-sessions"
              className="inline-flex min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-[2px] border border-[color:var(--line-strong)] px-3 text-[13px] font-bold text-[color:var(--ink-1)] transition-colors hover:bg-[color:var(--surface-2)]"
            >
              稼働セッション
            </Link>
          </>
        }
      />

      {dashboardErrors.length > 0 && (
        <div
          role="alert"
          className="mb-6 flex flex-col gap-3 rounded-[4px] border border-[color:var(--danger-ink)] bg-[color:var(--tone-danger-bg)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <p className="text-[13px] font-bold text-[color:var(--tone-danger-ink)]">
              {dashboardErrors.length === DASHBOARD_SOURCE_KEYS.length
                ? "ダッシュボードのデータを取得できませんでした"
                : "一部のデータを取得できませんでした"}
            </p>
            <p className="mt-1 text-[12px] text-[color:var(--ink-2)]">
              取得失敗：
              {dashboardErrors.map((key) => DASHBOARD_SOURCE_LABELS[key]).join("、")}
            </p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void loadDashboard()}
            disabled={loading || isApproving}
          >
            {loading ? "再取得中..." : "再試行"}
          </Button>
        </div>
      )}

      <section
        data-dashboard-region="actionable-queue"
        className="mb-6 border border-[color:var(--line-strong)] bg-[color:var(--surface-1)]"
      >
        <div className="border-b border-[color:var(--line-strong)] px-4 py-3">
          <SectionHeader
            title="承認キュー"
            description="未処理の申請を優先度順に確認します"
          />
        </div>
        <div className="grid sm:grid-cols-3 sm:divide-x sm:divide-[color:var(--line-strong)]">
        <StatCard
          label="プロモ 承認待ち"
          value={pendingPromoSummary.label}
          tone="warning"
          pending={sourcePending("promos")}
          unavailable={sourceFailed("promos")}
          onClick={() => setDetailKey("pending-promos")}
          data-primary-metric="true"
        />
        <StatCard
          label="ポイント承認待ち"
          value={pointSummary.pendingCount}
          suffix="件"
          tone="warning"
          pending={sourcePending("points")}
          unavailable={sourceFailed("points")}
          onClick={() => setDetailKey("pending-points")}
          data-primary-metric="true"
        />
        <StatCard
          label="稼働時間修正待ち"
          value={sessionCorrections.length}
          suffix="件"
          tone="danger"
          pending={sourcePending("session-corrections")}
          unavailable={sourceFailed("session-corrections")}
          onClick={() => setDetailKey("session-corrections")}
          data-primary-metric="true"
        />
        </div>
      </section>

      <AdminVisitExtensionRequests hideWhenEmpty />

      <section data-dashboard-region="live-today" className="mb-8">
        <SectionHeader
          title="本日の稼働"
          description="現在の稼働と、本日発生したポイントの動き"
        />
        <div className="grid border-y border-[color:var(--line-strong)] sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-[color:var(--line-strong)]">
          <LiveMetric
            label="稼働中"
            value={runningSessions.length}
            suffix="人"
            pending={sourcePending("sessions")}
            unavailable={sourceFailed("sessions")}
            onClick={() => setDetailKey("running")}
          />
          <LiveMetric
            label="本日付与予定"
            value={todayPendingPointTotal}
            suffix="pt"
            pending={sourcePending("points")}
            unavailable={sourceFailed("points")}
            onClick={() => setDetailKey("today-grants")}
          />
          <LiveMetric
            label="本日ポイント利用"
            value={todayPurchasePoints}
            suffix="pt"
            pending={sourcePending("purchases")}
            unavailable={sourceFailed("purchases")}
            onClick={() => setDetailKey("today-purchases")}
          />
          <LiveMetric
            label="登録プレイヤー"
            value={playerTotal}
            suffix="人"
            pending={sourcePending("players")}
            unavailable={sourceFailed("players")}
            onClick={() => setDetailKey("players")}
          />
        </div>
      </section>

      <div data-dashboard-region="secondary-summaries">

      <SectionHeader
        title="特典ごとの申込状況"
        description="人数を押すと参加者一覧が開きます。説明・掲載期間は各特典から確認できます"
      />
      {sourcePending("promos") ? (
        <div className="mb-8 rounded-[4px] border border-[color:var(--surface-5)] px-4 py-10 text-center text-[13px] text-[var(--admin-text-muted)]">
          プロモ申込状況を集計中...
        </div>
      ) : sourceFailed("promos") ? (
        <UnavailablePanel label="プロモ申込状況" />
      ) : promotionSummaries.length === 0 ? (
        <div className="mb-8 rounded-[4px] border border-[color:var(--surface-5)] px-4 py-10 text-center text-[13px] text-[var(--admin-text-muted)]">
          登録済みのプロモーションはありません
        </div>
      ) : (
        <>
        <div className="mb-3 flex flex-wrap gap-2">
          {PROMO_STATUS_FILTERS.map((item) => (
            <Button
              key={item.key}
              size="sm"
              variant={promoStatusFilter === item.key ? "primary" : "secondary"}
              onClick={() => setPromoStatusFilter(item.key)}
            >
              {item.label}{" "}
              {item.key === "all"
                ? promotionSummaries.length
                : promotionSummaries.filter((promotion) => promotion.contentStatus === item.key).length}
            </Button>
          ))}
        </div>
        <div
          data-ui="promotion-summary-surface"
          className="mb-8 grid gap-3"
        >
          {promotionSummaries
            .filter((promotion) => promoStatusFilter === "all" || promotion.contentStatus === promoStatusFilter)
            .map((promotion) => (
            <PromotionSummaryCard
              key={promotion.key}
              promotion={promotion}
              onOpen={(filter) => {
                setPromoParticipantFilter(filter);
                setSelectedPromotionKey(promotion.key);
              }}
            />
          ))}
        </div>
        </>
      )}

      <SectionHeader title="最近の登録プレイヤー" description="直近5件" />
      {sourcePending("players") ? (
        <div className="mb-8 rounded-[4px] border border-[color:var(--surface-5)] px-4 py-10 text-center text-[13px] text-[var(--admin-text-muted)]">
          登録プレイヤーを読み込み中...
        </div>
      ) : sourceFailed("players") ? (
        <UnavailablePanel label="登録プレイヤー一覧" />
      ) : (
        <DataTable className="dashboard-player-table">
          <THead>
            <TR>
              <TH>スクリーンネーム</TH>
              <TH>本名</TH>
              <TH>登録ステータス</TH>
              <TH>登録日</TH>
              <TH>操作</TH>
            </TR>
          </THead>
          <TBody>
            {recentPlayers.length === 0 && <EmptyRow colSpan={5} />}
            {recentPlayers.map((player) => (
              <TR key={player.id}>
                <TD className="font-bold text-[color:var(--ink-1)]">{player.screenName}</TD>
                <TD>{player.realNameAlpha}</TD>
                <TD>
                  <StageTag stage={player.registrationStage as RegistrationStage} />
                </TD>
                <TD>{formatJst(player.createdAt)}</TD>
                <TD>
                  <PlayerDetailLink playerId={player.id} />
                </TD>
              </TR>
            ))}
          </TBody>
        </DataTable>
      )}
      </div>

      <Modal
        open={detailKey !== null}
        onClose={() => setDetailKey(null)}
        title={
          detailKey === "pending-promos"
            ? `${DETAIL_TITLES[detailKey]} ${pendingPromoSummary.label}`
            : detailKey
              ? DETAIL_TITLES[detailKey]
              : ""
        }
        maxWidth="max-w-7xl"
        footer={
          <Button variant="secondary" onClick={() => setDetailKey(null)}>
            閉じる
          </Button>
        }
      >
        {detailKey === "players" && playerDetails.loading ? (
          <p role="status" className="py-10 text-center text-[var(--admin-text-muted)]">プレイヤーの詳細を取得中...</p>
        ) : detailKey === "players" && playerDetails.error ? (
          <div role="alert" className="py-6 text-center"><p>プレイヤーの詳細を取得できませんでした。</p><Button className="mt-3" onClick={() => setPlayerDetailsAttempt(value => value + 1)}>再取得</Button></div>
        ) : initialLoading && detailKey !== "players" ? (
          <p className="py-10 text-center text-[var(--admin-text-muted)]">読み込み中...</p>
        ) : detailKey && detailKey !== "players" && sourceFailed(DETAIL_SOURCE[detailKey]) ? (
          <UnavailablePanel label={DETAIL_TITLES[detailKey]} />
        ) : detailKey ? (
          <DashboardDetail
            detailKey={detailKey}
            players={playerDetails.rows}
            promos={promos}
            runningSessions={runningSessions}
            todayPendingEntries={todayPendingEntries}
            pendingPromos={pendingPromos}
            pendingPoints={pendingPoints}
            pendingBuyins={pendingBuyins}
            sessionCorrections={sessionCorrections}
            todayPurchases={todayPurchases}
            now={now}
            onApprovePromo={(row) => setApprovalTarget({ kind: "promo", row })}
            onApprovePoint={(row) => setApprovalTarget({ kind: "point", row })}
            onApproveBuyin={(row) => setApprovalTarget({ kind: "buyin", row })}
            onBulkApprove={(rows) => setApprovalTarget({ kind: "bulk", rows })}
            approvalDisabled={isApproving || loading}
            onRejectCorrection={setRejectCorrectionTarget}
            onReviewCorrections={setBulkCorrectionTarget}
          />
        ) : null}
      </Modal>

      <SessionCorrectionRejectDialog
        request={rejectCorrectionTarget}
        onClose={() => setRejectCorrectionTarget(null)}
        onRejected={async () => {
          const result = await loadDashboard();
          if (result.errors.length > 0) throw new Error("dashboard refresh failed");
        }}
      />

      <SessionCorrectionBulkDialog
        target={bulkCorrectionTarget}
        onClose={() => setBulkCorrectionTarget(null)}
        onReviewed={async () => {
          const result = await loadDashboard();
          if (result.errors.length > 0) throw new Error("dashboard refresh failed");
        }}
      />

      <Modal
        open={approvalTarget !== null}
        onClose={closeApprovalDialog}
        title={
          approvalTarget?.kind === "promo"
            ? "プロモ申込を承認しますか？"
            : approvalTarget?.kind === "buyin"
              ? "バイイン申請を承認しますか？"
              : approvalTarget?.kind === "bulk"
                ? "選択した申請をまとめて承認しますか？"
              : "ポイント付与を承認しますか？"
        }
        closeDisabled={isApproving}
        footer={
          <>
            <Button variant="ghost" onClick={closeApprovalDialog} disabled={isApproving}>
              キャンセル
            </Button>
            <Button onClick={confirmApproval} disabled={isApproving || loading}>
              {isApproving ? "承認中..." : loading ? "再取得中..." : "承認する"}
            </Button>
          </>
        }
      >
        {approvalTarget?.kind === "promo" ? (
          <div className="space-y-3 rounded-[3px] border border-[color:var(--surface-5)] p-4">
            <ConfirmRow label="プレイヤー" value={`${approvalTarget.row.player.screenName} / ${approvalTarget.row.player.realNameAlpha || "-"}`} />
            <ConfirmRow label="プロモーション" value={approvalTarget.row.promotionTitle} />
            <ConfirmRow label="開催会場" value={approvalTarget.row.promotionVenue ?? "会場未設定"} />
            <ConfirmRow
              label="訪問予定"
              value={`${formatJstDate(approvalTarget.row.visitStartDate)}〜${formatJstDate(approvalTarget.row.visitEndDate)}`}
            />
            <div>
              <p className="mb-2 text-[11px] font-bold text-[color:var(--ink-3)]">提出書類（押すと拡大）</p>
              <PromoApplicationDocuments
                applicationId={approvalTarget.row.id}
                playerName={approvalTarget.row.player.screenName}
                hasPassport={approvalTarget.row.hasPassport}
                hasFlightTicket={approvalTarget.row.hasFlightTicket}
              />
            </div>
          </div>
        ) : approvalTarget?.kind === "point" ? (
          <div className="space-y-3 rounded-[3px] border border-[color:var(--surface-5)] p-4">
            <ConfirmRow label="プレイヤー" value={approvalTarget.row.playerName} />
            <ConfirmRow label="店舗" value={approvalTarget.row.roomName ?? "-"} />
            <ConfirmRow label="種別" value={pointTypeLabel(approvalTarget.row.entryType)} />
            <ConfirmRow
              label="付与ポイント"
              value={`${approvalTarget.row.pointsDelta.toLocaleString()}pt`}
              accent
            />
          </div>
        ) : approvalTarget?.kind === "buyin" ? (
          <div className="space-y-3 rounded-[3px] border border-[color:var(--surface-5)] p-4">
            <ConfirmRow label="プレイヤー" value={approvalTarget.row.player.screenName} />
            <ConfirmRow label="店舗" value={approvalTarget.row.roomName} />
            <ConfirmRow label="種別" value="バイイン申請" />
            <ConfirmRow label="レート" value={approvalTarget.row.rateLabel ?? "-"} />
            <ConfirmRow
              label="付与ポイント"
              value={approvalTarget.row.points === null ? "設定を確認" : `${approvalTarget.row.points.toLocaleString()}pt`}
              accent
            />
          </div>
        ) : approvalTarget?.kind === "bulk" ? (
          <div className="space-y-3 rounded-[3px] border border-[color:var(--surface-5)] p-4">
            <ConfirmRow label="選択件数" value={`${approvalTarget.rows.length}件`} />
            <ConfirmRow label="付与ポイント" value={`${approvalTarget.rows.reduce((sum, row) => sum + row.points, 0).toLocaleString()}pt`} accent />
            <ul className="max-h-60 space-y-2 overflow-y-auto text-[13px]">
              {approvalTarget.rows.map((row) => (
                <li key={approvalKey(row)}>{row.playerName} / {row.kind === "buyin" ? "バイイン申請" : "ポイント付与"} / {row.points.toLocaleString()}pt</li>
              ))}
            </ul>
          </div>
        ) : null}
        <p className="mt-4 text-[12px] leading-5 text-[color:var(--tone-warning-ink)]">
          承認すると即時反映されます。内容を確認してから実行してください。
        </p>
      </Modal>

      <Modal
        open={selectedPromotion !== null}
        onClose={() => setSelectedPromotionKey(null)}
        title={selectedPromotion ? `${selectedPromotion.title}・参加者一覧` : "プロモ参加者一覧"}
        maxWidth="max-w-7xl"
        footer={
          <>
            <Link
              href="/admin/promo-applications"
              className="whitespace-nowrap text-[13px] font-bold text-[color:var(--info-ink)] hover:underline"
            >
              特典申請の画面へ →
            </Link>
            <Button variant="secondary" onClick={() => setSelectedPromotionKey(null)}>
              閉じる
            </Button>
          </>
        }
      >
        {selectedPromotion && !sourceFailed("promos") ? (
          <PromotionParticipantList
            promotion={selectedPromotion}
            todayKey={todayKey}
            filter={promoParticipantFilter}
            onFilterChange={setPromoParticipantFilter}
            onApprove={(row) => {
              setSelectedPromotionKey(null);
              setApprovalTarget({ kind: "promo", row });
            }}
          />
        ) : selectedPromotion ? (
          <UnavailablePanel label="プロモ参加者一覧" />
        ) : null}
      </Modal>
    </PageContainer>
  );
}

function promotionContentStatusTag(status: PromotionSummary["contentStatus"]) {
  if (status === "active") return <StatusTag tone="success">公開中</StatusTag>;
  if (status === "draft") return <StatusTag tone="warning">下書き</StatusTag>;
  if (status === "archived") return <StatusTag tone="neutral">終了</StatusTag>;
  return <StatusTag tone="neutral">従来データ</StatusTag>;
}

function PromotionSummaryCard({
  promotion,
  onOpen,
}: {
  promotion: PromotionSummary;
  onOpen: (filter: PromoParticipantFilter) => void;
}) {
  const metrics = [
    { filter: "all", label: "申込者", value: promotion.totalCount, color: "text-[color:var(--ink-1)]" },
    { filter: "pending", label: "承認待ち", value: promotion.pendingCount, color: "text-[color:var(--tone-warning-ink)]" },
    { filter: "approved", label: "累計承認", value: promotion.approvedCount, color: "text-[color:var(--info-ink)]" },
    { filter: "current", label: "現在利用中", value: promotion.currentCount, color: "text-[color:var(--success-ink)]" },
    { filter: "upcoming", label: "利用予定", value: promotion.upcomingCount, color: "text-[#60A5FA]" },
    { filter: "completed", label: "終了済み", value: promotion.completedCount, color: "text-[color:var(--ink-3)]" },
  ] satisfies Array<{
    filter: PromoParticipantFilter;
    label: string;
    value: number;
    color: string;
  }>;

  return (
    <section
      data-testid="promotion-summary-card"
      className="w-full rounded-lg border border-[color:var(--line-strong)] bg-[color:var(--surface-1)] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="break-words text-[16px] font-bold leading-6 text-[color:var(--ink-1)]">
            {promotion.title}
          </h3>
          <p className="mt-1 break-words text-[11px] font-bold leading-5 text-[color:var(--info-ink)]">
            会場：{promotion.venue}
          </p>
        </div>
        {promotionContentStatusTag(promotion.contentStatus)}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-1 rounded-md bg-[color:var(--surface-2)] p-1 xl:grid-cols-6">
        {metrics.map((metric) => (
          <button
            key={metric.label}
            type="button"
            data-testid={`promotion-metric-${metric.filter}`}
            data-allow-wrap="true"
            aria-haspopup="dialog"
            aria-label={`${promotion.title}の${metric.label}${metric.value}人を表示`}
            onClick={() => onOpen(metric.filter)}
            className="min-h-11 rounded whitespace-normal px-2 py-2 text-left transition-colors hover:bg-[color:var(--surface-3)] focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[color:var(--accent)] sm:px-3"
          >
            <div className="text-[12px] font-medium text-[var(--admin-text-muted)]">{metric.label}</div>
            <div className={`mt-0.5 text-[20px] font-bold tabular-nums ${metric.color}`}>
              {metric.value.toLocaleString()}
              <span className="ml-1 text-[10px] text-[var(--admin-text-muted)]">人</span>
            </div>
          </button>
        ))}
      </div>
      {(promotion.summary || promotion.displayStart || promotion.displayEnd) && (
        <details className="mt-3 text-[12px] leading-5 text-[var(--admin-text-muted)]">
          <summary className="min-h-11 cursor-pointer py-3 font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-[color:var(--accent)]">特典の説明・掲載期間</summary>
          {promotion.summary && <p className="break-words pb-2">{promotion.summary}</p>}
          {(promotion.displayStart || promotion.displayEnd) && (
            <p className="pb-2 tabular-nums">
              掲載期間：{promotion.displayStart ? formatJstDate(promotion.displayStart) : "-"}
              〜{promotion.displayEnd ? formatJstDate(promotion.displayEnd) : "-"}
            </p>
          )}
        </details>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => onOpen("all")}
          className="inline-flex min-h-11 items-center whitespace-nowrap text-[12px] font-bold text-[var(--admin-text-muted)] transition-colors hover:text-[color:var(--ink-1)]"
        >
          全参加者一覧を見る →
        </button>
        {promotion.promotionId && (
          <>
            <span className="text-[color:var(--surface-5)]">|</span>
            <Link
              href={`/admin/content/${promotion.promotionId}/report`}
              className="inline-flex min-h-11 items-center whitespace-nowrap text-[12px] font-bold text-[color:var(--pink-ink)] transition-colors hover:text-[#ff3399]"
            >
              稼働レポートを見る →
            </Link>
          </>
        )}
      </div>
    </section>
  );
}

type PromoStatusFilter = "all" | PromotionSummary["contentStatus"];

const PROMO_STATUS_FILTERS: Array<{ key: PromoStatusFilter; label: string }> = [
  { key: "all", label: "すべて" },
  { key: "active", label: "公開中" },
  { key: "draft", label: "下書き" },
  { key: "archived", label: "終了" },
  { key: "legacy", label: "従来データ" },
];

const PROMO_FILTERS: Array<{ key: PromoParticipantFilter; label: string }> = [
  { key: "all", label: "全申込" },
  { key: "pending", label: "承認待ち" },
  { key: "approved", label: "累計承認" },
  { key: "current", label: "現在利用中" },
  { key: "upcoming", label: "利用予定" },
  { key: "completed", label: "終了済み" },
  { key: "rejected", label: "却下" },
];

function promotionFilterCount(
  promotion: PromotionSummary,
  filter: PromoParticipantFilter,
) {
  if (filter === "all") return promotion.totalCount;
  if (filter === "approved") return promotion.approvedCount;
  if (filter === "pending") return promotion.pendingCount;
  if (filter === "current") return promotion.currentCount;
  if (filter === "upcoming") return promotion.upcomingCount;
  if (filter === "completed") return promotion.completedCount;
  return promotion.rejectedCount;
}

function promoVisitPhaseTag(row: PromoRow, todayKey: TodayKeyOf) {
  const phase = promoVisitPhase(row, todayKey);
  if (phase === "pending") return <StatusTag tone="warning">承認待ち</StatusTag>;
  if (phase === "rejected") return <StatusTag tone="danger">却下</StatusTag>;
  if (phase === "current") return <StatusTag tone="success">現在利用中</StatusTag>;
  if (phase === "upcoming") return <StatusTag tone="info">利用予定</StatusTag>;
  return <StatusTag tone="neutral">終了済み</StatusTag>;
}

function PromotionParticipantList({
  promotion,
  todayKey,
  filter,
  onFilterChange,
  onApprove,
}: {
  promotion: PromotionSummary;
  todayKey: TodayKeyOf;
  filter: PromoParticipantFilter;
  onFilterChange: (filter: PromoParticipantFilter) => void;
  onApprove: (row: PromoRow) => void;
}) {
  const filteredApplications = promotion.applications.filter((application) => {
    if (filter === "all") return true;
    if (filter === "approved") return application.adminStatus === "approved";
    return promoVisitPhase(application, todayKey) === filter;
  });

  return (
    <div className="space-y-5">
      <section className="border border-[color:var(--line-strong)] bg-[color:var(--surface-1)] p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold text-[color:var(--info-ink)]">会場：{promotion.venue}</div>
            {promotion.summary && (
              <p className="mt-2 max-w-3xl break-words text-[12px] leading-5 text-[color:var(--ink-3)]">
                {promotion.summary}
              </p>
            )}
          </div>
          {promotionContentStatusTag(promotion.contentStatus)}
        </div>
        <div className="mt-4 grid grid-cols-2 border-y border-[color:var(--line-strong)] sm:grid-cols-3 lg:grid-cols-6">
          {[
            ["申込者", promotion.totalCount, "text-[color:var(--ink-1)]"],
            ["承認待ち", promotion.pendingCount, "text-[color:var(--tone-warning-ink)]"],
            ["累計承認", promotion.approvedCount, "text-[color:var(--info-ink)]"],
            ["現在利用中", promotion.currentCount, "text-[color:var(--success-ink)]"],
            ["利用予定", promotion.upcomingCount, "text-[#60A5FA]"],
            ["終了済み", promotion.completedCount, "text-[color:var(--ink-3)]"],
          ].map(([label, value, color]) => (
            <div key={String(label)} className="border-b border-r border-[color:var(--line-strong)] px-3 py-2">
              <div className="text-[10px] font-bold text-[var(--admin-text-muted)]">{label}</div>
              <div className={`mt-1 text-[18px] font-bold tabular-nums ${color}`}>
                {Number(value).toLocaleString()}人
              </div>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[10px] text-[var(--admin-text-muted)]">
          人数は同じプレイヤーの重複申込を除いて集計しています。
        </p>
      </section>

      <div className="flex flex-wrap gap-2">
        {PROMO_FILTERS.map((item) => (
          <Button
            key={item.key}
            size="sm"
            variant={filter === item.key ? "primary" : "secondary"}
            onClick={() => onFilterChange(item.key)}
          >
            {item.label} {promotionFilterCount(promotion, item.key)}
          </Button>
        ))}
      </div>

      <DataTable paginated>
        <THead>
          <TR>
            <TH>プレイヤー</TH>
            <TH>申込状態</TH>
            <TH>利用状況</TH>
            <TH>開催会場</TH>
            <TH>訪問予定</TH>
            <TH>申込日時</TH>
            <TH className="text-right">操作</TH>
          </TR>
        </THead>
        <TBody>
          {filteredApplications.length === 0 && (
            <EmptyRow colSpan={7}>この条件に該当するプレイヤーはいません</EmptyRow>
          )}
          {filteredApplications.map((application) => (
            <TR key={application.id}>
              <TD>
                <div className="font-bold text-[color:var(--ink-1)]">
                  {application.player.screenName}
                </div>
                <div>{application.player.realNameAlpha || "-"}</div>
                <div className="text-[11px] text-[var(--admin-text-muted)]">
                  {application.player.email}
                </div>
              </TD>
              <TD>{promoStatusTag(application.adminStatus)}</TD>
              <TD>{promoVisitPhaseTag(application, todayKey)}</TD>
              <TD className="max-w-[240px] font-bold text-[color:var(--ink-1)]">
                {application.promotionVenue ?? promotion.venue}
              </TD>
              <TD>
                <DateRange start={formatJstDate(application.visitStartDate)} end={formatJstDate(application.visitEndDate)} />
              </TD>
              <TD className="whitespace-nowrap">{formatJst(application.createdAt)}</TD>
              <TD className="text-right">
                <div className="flex items-center justify-end gap-2">
                  <PlayerDetailLink playerId={application.playerId} />
                  {application.adminStatus === "pending" && (
                    <Button size="sm" onClick={() => onApprove(application)}>
                      承認
                    </Button>
                  )}
                </div>
              </TD>
            </TR>
          ))}
        </TBody>
      </DataTable>
    </div>
  );
}

function DashboardDetail({
  detailKey,
  players,
  promos,
  runningSessions,
  todayPendingEntries,
  pendingPromos,
  pendingPoints,
  pendingBuyins,
  sessionCorrections,
  todayPurchases,
  now,
  onApprovePromo,
  onApprovePoint,
  onApproveBuyin,
  onBulkApprove,
  approvalDisabled,
  onRejectCorrection,
  onReviewCorrections,
}: {
  detailKey: DetailKey;
  players: PlayerRow[];
  promos: PromoRow[];
  runningSessions: ActiveSessionRow[];
  todayPendingEntries: AdminPointEntry[];
  pendingPromos: PromoRow[];
  pendingPoints: AdminPointEntry[];
  pendingBuyins: AdminSessionBuyin[];
  sessionCorrections: SessionCorrectionRow[];
  todayPurchases: PurchaseRow[];
  now: number;
  onApprovePromo: (row: PromoRow) => void;
  onApprovePoint: (row: AdminPointEntry) => void;
  onApproveBuyin: (row: AdminSessionBuyin) => void;
  onBulkApprove: (rows: DashboardApprovalTarget[]) => void;
  approvalDisabled: boolean;
  onRejectCorrection: (request: SessionCorrectionRow) => void;
  onReviewCorrections: (target: SessionCorrectionBulkTarget) => void;
}) {
  const [selectedCorrections, setSelectedCorrections] = useState<Set<string>>(new Set());
  const selectedCorrectionRows = sessionCorrections.filter((request) => selectedCorrections.has(request.id));
  const allCorrectionsChecked = sessionCorrections.length > 0 && sessionCorrections.slice(0, MAX_BULK_APPROVAL).every((request) => selectedCorrections.has(request.id));
  useEffect(() => {
    const ids = new Set(sessionCorrections.map((request) => request.id));
    setSelectedCorrections((previous) => {
      const next = new Set([...previous].filter((id) => ids.has(id)));
      return next.size === previous.size ? previous : next;
    });
  }, [sessionCorrections]);

  function toggleCorrection(id: string) {
    setSelectedCorrections((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else if (next.size < MAX_BULK_APPROVAL) next.add(id);
      return next;
    });
  }

  if (detailKey === "players") {
    return (
      <><p className="mb-3 text-[12px] text-[var(--admin-text-muted)]">直近50人までの詳細です。全プレイヤーは <Link href="/admin/players" className="font-bold underline">プレイヤー管理で検索</Link> できます。</p>
      <DataTable className="dashboard-player-table" paginated>
        <THead>
          <TR>
            <TH>プレイヤー</TH>
            <TH>登録ステータス</TH>
            <TH>利用店舗</TH>
            <TH className="text-right">保有ポイント</TH>
            <TH>交換履歴</TH>
            <TH>プロモ参加履歴</TH>
            <TH>最終利用日</TH>
            <TH className="text-right">操作</TH>
          </TR>
        </THead>
        <TBody>
          {players.length === 0 && <EmptyRow colSpan={8}>登録プレイヤーはいません</EmptyRow>}
          {players.map((player) => {
            return (
              <TR key={player.id}>
                <TD>
                  <div className="font-bold text-[color:var(--ink-1)]">{player.screenName}</div>
                  <div>{player.realNameAlpha || "-"}</div>
                  <div className="text-[11px] text-[var(--admin-text-muted)]">{player.email}</div>
                </TD>
                <TD>
                  <StageTag stage={player.registrationStage as RegistrationStage} />
                </TD>
                <TD>
                  {player.usedStores.length === 0 ? (
                    <span className="text-[var(--admin-text-muted)]">未登録</span>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {player.usedStores.map((store) => <StatusTag key={store} tone="neutral">{store}</StatusTag>)}
                    </div>
                  )}
                </TD>
                <TD className="whitespace-nowrap font-bold tabular-nums text-[color:var(--ink-1)]">
                  {player.balance.toLocaleString()}pt
                </TD>
                <TD className="tabular-nums">{`${player.exchangeHistoryCount}件`}</TD>
                <TD className="tabular-nums">{`${player.promoHistoryCount}件`}</TD>
                <TD className="whitespace-nowrap text-[12px]">{withJstLabel(formatJst(player.lastActiveAt ?? undefined))}</TD>
                <TD className="text-right">
                  <PlayerDetailLink playerId={player.id} />
                </TD>
              </TR>
            );
          })}
        </TBody>
      </DataTable></>
    );
  }

  if (detailKey === "running") {
    return (
      <><p className="mb-3 text-[12px] text-[var(--admin-text-muted)]">{STORE_TIME_NOTE}</p>
      <DataTable paginated>
        <THead>
          <TR>
            <TH>プレイヤー</TH>
            <TH>店舗・テーブル</TH>
            <TH>席</TH>
            <TH>レート</TH>
            <TH>状態</TH>
            <TH>開始時刻</TH>
            <TH>経過時間</TH>
            <TH className="text-right">操作</TH>
          </TR>
        </THead>
        <TBody>
          {runningSessions.length === 0 && <EmptyRow colSpan={8}>稼働中のプレイヤーはいません</EmptyRow>}
          {runningSessions.map((session) => (
            <TR key={session.id}>
              <TD>
                <div className="font-bold text-[color:var(--ink-1)]">{session.player.screenName}</div>
                <div>{session.player.realNameAlpha || "-"}</div>
                <div className="text-[11px] text-[var(--admin-text-muted)]">{session.player.email}</div>
              </TD>
              <TD>
                <div className="font-bold text-[color:var(--ink-1)]">{session.room.name}</div>
                <div className="text-[11px] text-[var(--admin-text-muted)]">
                  {session.table?.name ?? "テーブル未設定"}
                </div>
              </TD>
              <TD className="font-bold tabular-nums">
                {session.seatNo ? `#${session.seatNo}` : "-"}
              </TD>
              <TD>
                <div className="font-bold text-[color:var(--ink-1)]">{session.rateLabel ?? "-"}</div>
                <div className="text-[11px] text-[var(--admin-text-muted)]">
                  {session.rateAmountMinor?.toLocaleString() ?? "-"} {session.currencyCode ?? ""}
                </div>
              </TD>
              <TD>
                <StatusTag tone={session.status === "active" ? "success" : "warning"}>
                  {session.status === "active" ? "稼働中" : "休憩中"}
                </StatusTag>
              </TD>
              <TD className="whitespace-nowrap">{formatStoreDateTimeYmd(session.startedAt, session.roomTimezone)}</TD>
              <TD className="whitespace-nowrap font-bold text-[color:var(--ink-1)]">
                {formatElapsed(session.startedAt, now)}
              </TD>
              <TD className="text-right">
                <PlayerDetailLink playerId={session.player.id} />
              </TD>
            </TR>
          ))}
        </TBody>
      </DataTable></>
    );
  }

  if (detailKey === "session-corrections") {
    return (
      <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-[3px] border border-[color:var(--line)] p-3">
        <span className="text-[13px]" role="status">{selectedCorrectionRows.length > 0 ? `${selectedCorrectionRows.length}件を選択中` : `チェックを入れると、まとめて承認・却下できます（1回${MAX_BULK_APPROVAL}件まで）。`}</span>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={approvalDisabled || selectedCorrectionRows.length === 0} onClick={() => onReviewCorrections({ requests: selectedCorrectionRows, decision: "approved" })}>まとめて承認</Button>
          <Button size="sm" variant="danger" disabled={approvalDisabled || selectedCorrectionRows.length === 0} onClick={() => onReviewCorrections({ requests: selectedCorrectionRows, decision: "rejected" })}>まとめて却下</Button>
          {selectedCorrectionRows.length > 0 && <Button size="sm" variant="ghost" disabled={approvalDisabled} onClick={() => setSelectedCorrections(new Set())}>選択解除</Button>}
        </div>
      </div>
      <p className="mb-3 text-[12px] text-[var(--admin-text-muted)]">{STORE_TIME_NOTE}</p>
      <DataTable paginated className="dashboard-session-correction-table">
        <THead>
          <TR>
            <TH className="w-11"><input type="checkbox" aria-label="稼働時間修正申請を選択（最大25件）" checked={allCorrectionsChecked}
              disabled={approvalDisabled || sessionCorrections.length === 0}
              onChange={() => setSelectedCorrections(allCorrectionsChecked ? new Set() : new Set(sessionCorrections.slice(0, MAX_BULK_APPROVAL).map((request) => request.id)))} /></TH>
            <TH>プレイヤー</TH>
            <TH>店舗・テーブル</TH>
            <TH column="datetime">開始時刻</TH>
            {/* 日時が入るので datetime 扱い。既定の default だと幅が残らず潰れる */}
            <TH column="datetime">現在の記録</TH>
            <TH column="wide">申請内容</TH>
            <TH column="wide">申請理由</TH>
            <TH column="datetime">申請日時</TH>
            <TH className="text-right">操作</TH>
          </TR>
        </THead>
        <TBody>
          {sessionCorrections.length === 0 && (
            <EmptyRow colSpan={9}>承認待ちの稼働時間修正申請はありません</EmptyRow>
          )}
          {sessionCorrections.map((request) => (
            <TR key={request.id}>
              <TD><input type="checkbox" aria-label={`${request.player.screenName}の稼働時間修正申請を選択`} checked={selectedCorrections.has(request.id)}
                disabled={approvalDisabled || (selectedCorrectionRows.length >= MAX_BULK_APPROVAL && !selectedCorrections.has(request.id))}
                onChange={() => toggleCorrection(request.id)} /></TD>
              <TD>
                <div className="font-bold text-[color:var(--ink-1)]">
                  {request.player.screenName}
                </div>
                <div>{request.player.realNameAlpha || "-"}</div>
                <div className="text-[11px] text-[var(--admin-text-muted)]">
                  {request.player.email}
                </div>
              </TD>
              <TD>
                <div className="font-bold text-[color:var(--ink-1)]">{request.room.name}</div>
                <div className="text-[11px] text-[var(--admin-text-muted)]">
                  {request.table?.name ?? "テーブル未設定"}
                  {request.seatNo ? ` / 席 #${request.seatNo}` : ""}
                </div>
              </TD>
              <TD className="whitespace-nowrap">{formatStoreDateTimeYmd(request.startedAt, request.roomTimezone)}</TD>
              <TD>
                <div className="whitespace-nowrap">
                  終了 {formatStoreDateTimeYmd(request.currentEndedAt, request.roomTimezone)}
                </div>
                <div className="mt-1 font-bold tabular-nums text-[color:var(--ink-1)]">
                  稼働 {formatPlayMinutes(request.currentPlayMinutes)}
                </div>
              </TD>
              <TD>
                <div className="whitespace-nowrap font-bold text-[color:var(--tone-warning-ink)]">
                  終了 {formatStoreDateTimeYmd(request.requestedEndedAt, request.roomTimezone)}
                </div>
                <div className="mt-1 font-bold tabular-nums text-[color:var(--ink-1)]">
                  稼働 {formatPlayMinutes(request.requestedPlayMinutes)}
                </div>
                <div className="text-[11px] font-bold text-[color:var(--tone-warning-ink)]">
                  {formatPlayDifference(request.playMinutesDifference)}
                </div>
              </TD>
              <TD>{request.reason}</TD>
              <TD className="whitespace-nowrap">{formatStoreDateTimeYmd(request.requestedAt, request.roomTimezone)}</TD>
              <TD className="text-right">
                <div className="flex flex-col items-end gap-1">
                  <Link
                    href="/admin/session-corrections"
                    className="whitespace-nowrap text-[13px] font-bold text-[var(--admin-accent-text)] hover:underline"
                  >
                    確認・承認 →
                  </Link>
                  <PlayerDetailLink playerId={request.player.id} />
                  <Button size="sm" variant="danger" disabled={approvalDisabled} onClick={() => onRejectCorrection(request)}>
                    却下
                  </Button>
                </div>
              </TD>
            </TR>
          ))}
        </TBody>
      </DataTable>
      </>
    );
  }

  if (detailKey === "pending-promos") {
    return (
      <PromoDetailTable
        promos={pendingPromos}
        emptyText="承認待ちのプロモ申込はありません"
        onApprove={onApprovePromo}
      />
    );
  }

  if (detailKey === "today-purchases") {
    return (
      <><p className="mb-3 text-[12px] text-[var(--admin-text-muted)]">{STORE_TIME_NOTE}</p>
      <DataTable paginated>
        <THead>
          <TR>
            <TH>利用日時</TH>
            <TH>プレイヤー</TH>
            <TH>店舗</TH>
            <TH>商品・サービス</TH>
            <TH className="text-right">利用ポイント</TH>
            <TH className="text-right">操作</TH>
          </TR>
        </THead>
        <TBody>
          {todayPurchases.length === 0 && <EmptyRow colSpan={6}>本日のポイント利用はありません</EmptyRow>}
          {todayPurchases.map((purchase) => (
            <TR key={purchase.id}>
              <TD className="whitespace-nowrap">{formatStoreDateTimeYmd(toIso(purchase.purchasedAt), purchase.room.country.timezone)}</TD>
              <TD>
                <div className="font-bold text-[color:var(--ink-1)]">{purchase.player.screenName}</div>
                <div className="text-[11px] text-[var(--admin-text-muted)]">{purchase.player.email}</div>
              </TD>
              <TD>{purchase.room.name}</TD>
              <TD>
                <div className="font-bold text-[color:var(--ink-1)]">{purchase.productName}</div>
                <div className="text-[11px] text-[var(--admin-text-muted)]">{purchase.productCategory}</div>
              </TD>
              <TD className="text-right font-bold tabular-nums text-[color:var(--ink-1)]">
                {purchase.pointsUsed.toLocaleString()}pt
              </TD>
              <TD className="text-right">
                <PlayerDetailLink playerId={purchase.player.id} />
              </TD>
            </TR>
          ))}
        </TBody>
      </DataTable></>
    );
  }

  const entries =
    detailKey === "today-grants" ? todayPendingEntries : pendingPoints;
  return (
    <PointDetailTable
      entries={entries}
      buyins={detailKey === "pending-points" ? pendingBuyins : []}
      promos={detailKey === "today-grants" ? promos : []}
      showPromotionDetails={detailKey === "today-grants"}
      onApprove={detailKey === "pending-points" ? onApprovePoint : undefined}
      onApproveBuyin={detailKey === "pending-points" ? onApproveBuyin : undefined}
      onBulkApprove={detailKey === "pending-points" ? onBulkApprove : undefined}
      approvalDisabled={approvalDisabled}
      emptyText={
        detailKey === "today-grants"
          ? "本日作成された付与予定はありません"
          : "承認待ちのポイントはありません"
      }
    />
  );
}

function PromoDetailTable({
  promos,
  emptyText,
  onApprove,
}: {
  promos: PromoRow[];
  emptyText: string;
  onApprove: (row: PromoRow) => void;
}) {
  return (
    <DataTable paginated>
      <THead>
        <TR>
          <TH>プレイヤー</TH>
          <TH>プロモーション</TH>
          <TH>開催会場</TH>
          <TH>訪問予定</TH>
          <TH>申込日時</TH>
          <TH>状態</TH>
          <TH className="text-right">操作</TH>
        </TR>
      </THead>
      <TBody>
        {promos.length === 0 && <EmptyRow colSpan={7}>{emptyText}</EmptyRow>}
        {promos.map((promo) => (
          <TR key={promo.id}>
            <TD>
              <div className="font-bold text-[color:var(--ink-1)]">{promo.player.screenName}</div>
              <div>{promo.player.realNameAlpha || "-"}</div>
              <div className="text-[11px] text-[var(--admin-text-muted)]">{promo.player.email}</div>
            </TD>
            <TD className="font-bold text-[color:var(--ink-1)]">{promo.promotionTitle}</TD>
            <TD className="max-w-[240px] font-bold text-[color:var(--ink-1)]">
              {promo.promotionVenue ?? "会場未設定"}
            </TD>
            <TD>
              <DateRange start={formatJstDate(promo.visitStartDate)} end={formatJstDate(promo.visitEndDate)} />
            </TD>
            <TD className="whitespace-nowrap">{formatJst(promo.createdAt)}</TD>
            <TD>{promoStatusTag(promo.adminStatus)}</TD>
            <TD className="text-right">
              <div className="flex items-center justify-end gap-2">
                <PlayerDetailLink playerId={promo.playerId} />
                <Button size="sm" onClick={() => onApprove(promo)}>
                  承認
                </Button>
              </div>
            </TD>
          </TR>
        ))}
      </TBody>
    </DataTable>
  );
}

function PointDetailTable({
  entries,
  buyins = [],
  promos = [],
  showPromotionDetails = false,
  emptyText,
  onApprove,
  onApproveBuyin,
  onBulkApprove,
  approvalDisabled = false,
}: {
  entries: AdminPointEntry[];
  buyins?: AdminSessionBuyin[];
  promos?: PromoRow[];
  showPromotionDetails?: boolean;
  emptyText: string;
  onApprove?: (row: AdminPointEntry) => void;
  onApproveBuyin?: (row: AdminSessionBuyin) => void;
  onBulkApprove?: (rows: DashboardApprovalTarget[]) => void;
  approvalDisabled?: boolean;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const selectable: DashboardApprovalTarget[] = [
    ...buyins.filter((row) => row.status === "pending" && row.points !== null).map((row) => ({ kind: "buyin" as const, sourceId: row.id, playerName: row.player.screenName, points: row.points! })),
    ...entries.filter((row) => row.status === "pending").map((row) => ({ kind: "ledger" as const, sourceId: row.id, playerName: row.playerName, points: row.pointsDelta })),
  ];
  const selectedRows = selectable.filter((row) => selected.has(approvalKey(row)));
  const allChecked = selectable.length > 0 && selectable.slice(0, MAX_BULK_APPROVAL).every((row) => selected.has(approvalKey(row)));
  useEffect(() => {
    const validKeys = new Set([
      ...buyins.filter((row) => row.status === "pending" && row.points !== null).map((row) => `buyin:${row.id}`),
      ...entries.filter((row) => row.status === "pending").map((row) => `ledger:${row.id}`),
    ]);
    setSelected((previous) => {
      const next = new Set([...previous].filter((key) => validKeys.has(key)));
      return next.size === previous.size ? previous : next;
    });
  }, [buyins, entries]);

  function toggleSelection(key: string) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else if (next.size < MAX_BULK_APPROVAL) next.add(key);
      return next;
    });
  }

  return (
    <>
    {onBulkApprove && (
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-[3px] border border-[color:var(--line)] p-3">
        <span className="text-[13px]" role="status">
          {selectedRows.length > 0 ? `${selectedRows.length}件を選択中 / 合計 ${selectedRows.reduce((sum, row) => sum + row.points, 0).toLocaleString()}pt` : `チェックを入れると、まとめて承認できます（1回${MAX_BULK_APPROVAL}件まで）。`}
        </span>
        {selectedRows.length > 0 && <div className="flex gap-2">
          <Button size="sm" disabled={approvalDisabled} onClick={() => onBulkApprove(selectedRows)}>まとめて承認</Button>
          <Button size="sm" variant="ghost" disabled={approvalDisabled} onClick={() => setSelected(new Set())}>選択解除</Button>
        </div>}
      </div>
    )}
    <p className="mb-3 text-[12px] text-[var(--admin-text-muted)]">{POINT_TIME_NOTE}</p>
    <DataTable
      paginated
      wideScrollable={showPromotionDetails}
      className={showPromotionDetails ? "point-detail-table--promotion" : undefined}
    >
      <THead>
        <TR>
          {onBulkApprove && <TH className="w-11">
            <input type="checkbox" aria-label="承認待ち申請を選択（最大25件）" checked={allChecked} disabled={approvalDisabled || selectable.length === 0}
              onChange={() => setSelected(allChecked ? new Set() : new Set(selectable.slice(0, MAX_BULK_APPROVAL).map(approvalKey)))} />
          </TH>}
          <TH>プレイヤー</TH>
          <TH>店舗</TH>
          <TH>種別</TH>
          <TH column="amount" className="text-right">付与予定</TH>
          {showPromotionDetails && <TH className="text-right">現在残高</TH>}
          {showPromotionDetails && <TH>プロモ参加期限</TH>}
          <TH>作成日時</TH>
          <TH>反映予定</TH>
          <TH>備考</TH>
          <TH className="text-right">操作</TH>
        </TR>
      </THead>
      <TBody>
        {entries.length === 0 && buyins.length === 0 && <EmptyRow colSpan={(showPromotionDetails ? 10 : 8) + (onBulkApprove ? 1 : 0)}>{emptyText}</EmptyRow>}
        {buyins.map((buyin) => (
          <TR key={`buyin:${buyin.id}`}>
            {onBulkApprove && <TD><input type="checkbox" aria-label={`${buyin.player.screenName}のバイイン申請を選択`}
              checked={selected.has(`buyin:${buyin.id}`)} disabled={approvalDisabled || buyin.status !== "pending" || buyin.points === null || (selectedRows.length >= MAX_BULK_APPROVAL && !selected.has(`buyin:${buyin.id}`))}
              onChange={() => toggleSelection(`buyin:${buyin.id}`)} /></TD>}
            <TD>
              <div className="font-bold text-[color:var(--ink-1)]">{buyin.player.screenName}</div>
              <div className="text-[11px] text-[var(--admin-text-muted)]">{buyin.player.email}</div>
            </TD>
            <TD>{buyin.roomName}</TD>
            <TD>バイイン申請</TD>
            <TD className="whitespace-nowrap text-right font-bold tabular-nums text-[color:var(--ink-1)]">
              {buyin.points === null ? "設定を確認" : `${buyin.points.toLocaleString()}pt`}
            </TD>
            <TD className="whitespace-nowrap">{formatStoreDateTimeYmd(buyin.occurredAt, buyin.timezone)}</TD>
            <TD className="whitespace-nowrap">承認時</TD>
            <TD>{buyin.rateLabel ?? "-"}</TD>
            <TD className="text-right">
              {onApproveBuyin && (
                <Button size="sm" disabled={approvalDisabled || buyin.points === null} onClick={() => onApproveBuyin(buyin)}>
                  承認
                </Button>
              )}
            </TD>
          </TR>
        ))}
        {entries.map((entry) => {
          const promotion = showPromotionDetails ? promotionForPointEntry(entry, promos) : null;
          return (
          <TR key={entry.id}>
            {onBulkApprove && <TD><input type="checkbox" aria-label={`${entry.playerName}のポイント申請を選択`}
              checked={selected.has(`ledger:${entry.id}`)} disabled={approvalDisabled || entry.status !== "pending" || (selectedRows.length >= MAX_BULK_APPROVAL && !selected.has(`ledger:${entry.id}`))}
              onChange={() => toggleSelection(`ledger:${entry.id}`)} /></TD>}
            <TD>
              <div className="font-bold text-[color:var(--ink-1)]">{entry.playerName}</div>
              <div className="text-[11px] text-[var(--admin-text-muted)]">{entry.playerEmail}</div>
            </TD>
            <TD>{entry.roomName ?? "-"}</TD>
            <TD>{pointTypeLabel(entry.entryType)}</TD>
            <TD className="whitespace-nowrap text-right font-bold tabular-nums text-[color:var(--ink-1)]">
              {entry.pointsDelta.toLocaleString()}pt
            </TD>
            {showPromotionDetails && (
              <TD className="whitespace-nowrap text-right font-bold tabular-nums text-[color:var(--success-ink)]">
                {entry.currentBalance.toLocaleString()}pt
              </TD>
            )}
            {showPromotionDetails && (
              <TD>
                {promotion ? (
                  <>
                    <div className="font-bold text-[color:var(--ink-1)]">{promotion.promotionTitle}</div>
                    <div className="mt-1 whitespace-nowrap text-[11px] text-[color:var(--tone-warning-ink)]">
                      〜 {formatJstDate(promotion.visitEndDate)}
                    </div>
                  </>
                ) : (
                  <span className="text-[var(--admin-text-muted)]">対象プロモなし</span>
                )}
              </TD>
            )}
            <TD className="whitespace-nowrap">{formatStoreDateTimeYmd(entry.createdAt, entry.roomTimezone)}</TD>
            <TD className="whitespace-nowrap">{formatStoreDateTimeYmd(entry.effectiveAt, entry.roomTimezone)}</TD>
            <TD className="min-w-[180px]">{formatLedgerNoteForDisplay(entry.note)}</TD>
            <TD className="text-right">
              <div className="flex items-center justify-end gap-2">
                <PlayerDetailLink playerId={entry.playerId} />
                {onApprove && (
                  <Button size="sm" disabled={approvalDisabled} onClick={() => onApprove(entry)}>
                    承認
                  </Button>
                )}
              </div>
            </TD>
          </TR>
          );
        })}
      </TBody>
    </DataTable>
    </>
  );
}

function ConfirmRow({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className="grid grid-cols-[112px_minmax(0,1fr)] gap-3">
      <div className="text-[12px] font-bold text-[var(--admin-text-muted)]">{label}</div>
      <div className={`break-words font-bold ${accent ? "text-[color:var(--success-ink)]" : "text-[color:var(--ink-1)]"}`}>
        {value}
      </div>
    </div>
  );
}

function PlayerDetailLink({ playerId }: { playerId: string }) {
  return (
    <Link
      href={`/admin/players/${playerId}`}
      className="whitespace-nowrap text-[13px] font-bold text-[color:var(--info-ink)] hover:underline"
    >
      詳細 →
    </Link>
  );
}

function UnavailablePanel({ label }: { label: string }) {
  return (
    <div className="mb-8 rounded-[4px] border border-[color:var(--danger-ink)] px-4 py-10 text-center text-[13px] text-[color:var(--tone-danger-ink)]">
      {label}を取得できませんでした。上部の「再試行」から再取得してください。
    </div>
  );
}

function StatCard({
  label,
  value,
  suffix,
  tone,
  pending = false,
  unavailable = false,
  onClick,
  "data-primary-metric": primaryMetric,
}: {
  label: string;
  value: number | string;
  suffix?: string;
  tone: "info" | "warning" | "danger" | "success" | "neutral";
  pending?: boolean;
  unavailable?: boolean;
  onClick: () => void;
  "data-primary-metric"?: "true";
}) {
  const color =
    tone === "info"
      ? "text-[color:var(--info-ink)]"
      : tone === "warning"
        ? "text-[color:var(--tone-warning-ink)]"
        : tone === "danger"
          ? "text-[var(--admin-accent-text)]"
          : tone === "success"
            ? "text-[color:var(--success-ink)]"
            : "text-[color:var(--ink-3)]";

  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      data-primary-metric={primaryMetric}
      className="group min-h-[104px] border-b border-[color:var(--line-strong)] bg-transparent p-4 text-left transition-colors last:border-b-0 hover:bg-[color:var(--surface-3)] focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[color:var(--accent)] sm:border-b-0"
    >
      <div className="text-[11px] font-bold text-[color:var(--ink-3)]">{label}</div>
      <div
        className={`mt-1 font-bold tabular-nums ${
          pending
            ? "text-[16px] text-[color:var(--ink-3)]"
            : unavailable
              ? "text-[16px] text-[color:var(--tone-danger-ink)]"
              : `text-[28px] ${color}`
        }`}
      >
        {pending
          ? "読込中..."
          : unavailable
          ? "取得失敗"
          : typeof value === "number"
            ? value.toLocaleString()
            : value}
        {!pending && !unavailable && suffix && (
          <span className="ml-1 text-[11px] text-[var(--admin-text-muted)]">{suffix}</span>
        )}
      </div>
      <div className="mt-2 text-[10px] font-bold text-[var(--admin-text-muted)] transition-colors group-hover:text-[color:var(--ink-1)]">
        {pending
          ? "データ取得中"
          : unavailable
            ? "再試行してください"
            : "一覧を見る →"}
      </div>
    </button>
  );
}

function LiveMetric({
  label,
  value,
  suffix,
  pending,
  unavailable,
  onClick,
}: {
  label: string;
  value: number;
  suffix: string;
  pending: boolean;
  unavailable: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onClick}
      className="flex min-h-[72px] items-center justify-between gap-3 border-b border-[color:var(--line-strong)] px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-[color:var(--surface-1)] focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[color:var(--accent)] lg:border-b-0"
    >
      <span className="text-[12px] font-bold text-[var(--admin-text-muted)]">{label}</span>
      <span className="whitespace-nowrap text-[20px] font-bold tabular-nums text-[color:var(--ink-1)]">
        {pending ? "読込中" : unavailable ? "取得失敗" : value.toLocaleString()}
        {!pending && !unavailable && (
          <span className="ml-1 text-[11px] text-[var(--admin-text-muted)]">{suffix}</span>
        )}
      </span>
    </button>
  );
}
