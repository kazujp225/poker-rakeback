"use client";

import Link from "next/link";
import { use, useCallback, useEffect, useState, useTransition } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader, SectionHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { StatusTag } from "@/components/ui/status-tag";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { StageTag } from "@/components/ui/stage-tag";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Textarea, Input, Select } from "@/components/ui/input";
import { getCountryById } from "@/lib/mock-store/selectors";
import { formatJst, formatJstDate , withJstLabel } from "@/lib/time/format";
import { formatStoreDateTimeYmd, toStoreDateTimeInput } from "@/lib/time/store-time";
import { FALLBACK_TIMEZONE } from "@/lib/time/zoned-date";
import { parseStoreEndTime } from "@/lib/sessions/scheduled-end";
import type { RegistrationStage } from "@/lib/mock-store/types";
import { approvePromoApplication, rejectPromoApplication } from "@/lib/actions/promo-applications";
import { PromoApplicationDocuments } from "@/components/promo/application-documents";
import { grantPointsToPlayer } from "@/lib/actions/grant-points";
import { assignSessionPromo, listSessionPromoRows, previewRemoveSessionFromPromo, removeSessionFromPromo, updateSessionLog, voidSession } from "@/lib/actions/sessions";
import { AdminSessionControl } from "./admin-session-control";
import { AdminPointUse } from "./admin-point-use";
import { registerPlayerCard } from "@/lib/actions/player-cards";
import { nanoid } from "nanoid";
import { buildSessionEndUpdates } from "@/lib/points/calculate";
import { PlayerPlayTimeSummary } from "@/components/player/player-play-time-summary";
import { DateRange } from "@/components/ui/date-range";
import { AdminProxyApplication } from "@/components/promo/admin-proxy-application";
import { AdminVisitPeriodEditor } from "@/components/promo/admin-visit-period-editor";
import { AdminDeductPoints } from "@/components/player/admin-deduct-points";
import { AdminPlayerNote } from "@/components/player/admin-player-note";

type PlayerDetail = {
  id: string;
  email: string;
  realNameAlpha: string;
  screenName: string;
  status: string;
  registrationStage: string;
  // self: 本人登録 / managed: 管理者が代行で操作する（ログイン不可）
  accountType?: string;
  lastActiveAt: string | null;
  createdAt: string;
  onboardingAnswers?: {
    favoriteBuyinRanges?: string[];
    frequentRegions?: string[];
    answeredAt?: string;
  } | null;
};

type RoomOption = { id: string; name: string };

type PromoRow = {
  hasPassport?: boolean;
  hasFlightTicket?: boolean;
  id: string;
  promotionTitle: string;
  countryId: string;
  visitStartDate: string;
  visitEndDate: string;
  adminStatus: string;
  adminRejectReason?: string;
  createdAt: string;
  reviewedAt: string | null;
  shopApprovals: {
    id: string;
    roomId: string;
    shopStatus: string;
  }[];
};

type SessionRow = {
  id: string;
  roomName: string;
  // 稼働の時刻は店舗の国の現地時刻で表示・入力する。
  roomTimezone?: string | null;
  status: string;
  currentRateLabel: string | null;
  currentRateAmountMinor: number | null;
  currentCurrencyCode: string | null;
  startedAt: string;
  endedAt: string | null;
  totalPlayMinutes: number | null;
  totalBreakMinutes: number | null;
  promoApplicationId?: string | null;
  promoTitle?: string | null;
  tableName?: string | null;
  seatNo?: number | null;
  endRequestAt: string | null;
};

type LedgerRow = { id: string; entryType: string; pointsDelta: number; balanceAfter: number; status: string; createdAt: string };

type ExchangeRequestRow = {
  id: string;
  menuName: string;
  pointsUsed: number;
  status: string;
  verificationCode: string | null;
  requestedAt: string;
  processedAt: string | null;
  note: string | null;
};

type PointPurchaseRow = {
  pointsDelta?: number;
  note?: string | null;
  id: string;
  roomName: string;
  roomTimezone?: string | null;
  productName: string;
  productCategory: string;
  pointsUsed: number;
  status: string;
  purchasedAt: string;
  voidedAt: string | null;
  voidReason: string | null;
};

type TermsConsentRow = {
  id: string;
  termsVersion: string;
  context: string;
  agreedItems: { key: string; text: string }[];
  promotionId: string | null;
  promoApplicationId: string | null;
  pointPurchaseId: string | null;
  conditionsSnapshot: string | null;
  ipAddress: string | null;
  createdAt: string;
};

const CONSENT_CONTEXT_LABEL: Record<string, string> = {
  admin_proxy: "管理者による代理申請（本人からの依頼・同意を確認）",
  signup: "会員登録（重要事項）",
  promo_application_key: "特典申し込み（重要事項）",
  promo_application: "特典申し込み",
  point_request: "ポイント利用申請",
};

// ─── 却下理由入力モーダル ─────────────────────────────────────────────────────

function RejectModal({
  open,
  title,
  onClose,
  onConfirm,
  isPending,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  onConfirm: (reason: string) => void;
  isPending: boolean;
}) {
  const [reason, setReason] = useState("");
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>キャンセル</Button>
          <Button variant="danger" disabled={isPending} onClick={() => onConfirm(reason)}>
            {isPending ? "処理中..." : "却下する"}
          </Button>
        </>
      }
    >
      <FormRow>
        <FieldLabel>却下理由（任意）</FieldLabel>
        <Textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="理由を入力してください..."
        />
      </FormRow>
    </Modal>
  );
}

// ─── メインページ ─────────────────────────────────────────────────────────────

export default function AdminPlayerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { state, setState } = useMockStore();

  const [player, setPlayer] = useState<PlayerDetail | null>(null);
  const [playerCards, setPlayerCards] = useState<any[]>([]);
  const [rooms, setRooms] = useState<RoomOption[]>([]);
  const [promos, setPromos] = useState<PromoRow[]>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [availableBalance, setAvailableBalance] = useState(0);
  const [exchangeRequests, setExchangeRequests] = useState<ExchangeRequestRow[]>([]);
  const [pointPurchases, setPointPurchases] = useState<PointPurchaseRow[]>([]);
  const [pointHistory, setPointHistory] = useState<PointPurchaseRow[]>([]);
  const [termsConsents, setTermsConsents] = useState<TermsConsentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // 却下モーダル管理
  const [rejectPromoTarget, setRejectPromoTarget] = useState<string | null>(null);

  const [availabilities, setAvailabilities] = useState<any[]>([]);

  const [directPointsInput, setDirectPointsInput] = useState("");
  const [directGrantNote, setDirectGrantNote] = useState("");
  const [directGrantKey, setDirectGrantKey] = useState("");
  const [directGrantMessage, setDirectGrantMessage] = useState<{
    tone: "success" | "danger";
    text: string;
  } | null>(null);

  // ログ編集用ステート
  const [logEditOpen, setLogEditOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<SessionRow | null>(null);
  const [startedAtInput, setStartedAtInput] = useState("");
  const [endedAtInput, setEndedAtInput] = useState("");
  const [rateLabelInput, setRateLabelInput] = useState("");
  const [rateAmountInput, setRateAmountInput] = useState(0);
  const [currencyCodeInput, setCurrencyCodeInput] = useState("PHP");
  const [playMinInput, setPlayMinInput] = useState(0);
  const [breakMinInput, setBreakMinInput] = useState(0);
  const [voidTarget, setVoidTarget] = useState<SessionRow | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [assignTarget, setAssignTarget] = useState<SessionRow | null>(null);
  const [assignApplicationId, setAssignApplicationId] = useState("");
  const [reverseOtherConfirmed, setReverseOtherConfirmed] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [promoRows, setPromoRows] = useState<Array<{ promotionId: string; promoTitle: string; willVoid: boolean; pendingPoints: number; confirmedPoints: number; unlinkedKeptPoints: number }>>([]);
  const [promoRowSession, setPromoRowSession] = useState<SessionRow | null>(null);
  const [promoRowTarget, setPromoRowTarget] = useState<(typeof promoRows)[number] | null>(null);

  const openLogEdit = (s: SessionRow) => {
    setEditingSession(s);
    // 管理者の端末の時刻ではなく、店舗の国の現地時刻で入力してもらう。
    setStartedAtInput(toStoreDateTimeInput(s.startedAt, s.roomTimezone));
    const end = s.endRequestAt ?? s.endedAt;
    setEndedAtInput(end ? toStoreDateTimeInput(end, s.roomTimezone) : "");
    setRateLabelInput(s.currentRateLabel ?? "");
    setRateAmountInput(s.currentRateAmountMinor ?? 0);
    setCurrencyCodeInput(s.currentCurrencyCode ?? "PHP");
    setPlayMinInput(s.totalPlayMinutes ?? 0);
    setBreakMinInput(s.totalBreakMinutes ?? 0);
    setLogEditOpen(true);
  };

  const handleSaveLog = () => {
    if (!editingSession) return;
    const timezone = editingSession.roomTimezone || FALLBACK_TIMEZONE;
    const start = parseStoreEndTime(startedAtInput, timezone);
    const end = endedAtInput ? parseStoreEndTime(endedAtInput, timezone) : new Date();
    if (!start || !end) {
      alert("開始・終了日時を確認してください");
      return;
    }
    const startIso = start.toISOString();
    const endIso = end.toISOString();

    startTransition(async () => {
      const res = await updateSessionLog({
        sessionId: editingSession.id,
        startedAt: startIso,
        endedAt: endIso,
        rateLabel: rateLabelInput,
        rateAmountMinor: rateAmountInput,
        currencyCode: currencyCodeInput,
        totalPlayMinutes: playMinInput,
        totalBreakMinutes: breakMinInput,
      });

      if (res.success) {
        // モックストアの同期
        setState((prev) => {
          const previousPlayMinutes = editingSession.totalPlayMinutes ?? 0;
          const revertedAllocations = prev.unapprovedPointAllocations.map((a) => {
            if (a.playerId === id && (a.status === "active" || a.status === "completed")) {
              const elapsedHours = previousPlayMinutes / 60;
              return {
                ...a,
                completedHours: Math.max(0, a.completedHours - elapsedHours),
                status: "active" as const,
              };
            }
            return a;
          });

          const clearedLedger = prev.ledger.filter((e) => e.relatedSessionId !== editingSession.id);

          const updatedSessions = prev.sessions.map((s) =>
            s.id === editingSession.id
              ? {
                  ...s,
                  startedAt: startIso,
                  endedAt: endIso,
                  currentRateLabel: rateLabelInput,
                  currentRateAmountMinor: rateAmountInput,
                  currentCurrencyCode: currencyCodeInput,
                  totalPlayMinutes: playMinInput,
                  totalBreakMinutes: breakMinInput,
                }
              : s
          );

          const newEvent = {
            id: `se-${nanoid(8)}`,
            sessionId: editingSession.id,
            eventType: "seat_change" as const,
            occurredAt: new Date().toISOString(),
            performedByActorType: "admin" as const,
            performedByActorId: state.auth.role === "admin" ? state.auth.adminId : "admin",
            note: `セッションログ編集 (稼働:${playMinInput}分, レート:${rateLabelInput})`,
          };

          const tempState = {
            ...prev,
            sessions: updatedSessions,
            unapprovedPointAllocations: revertedAllocations,
            ledger: clearedLedger,
          };

          const { newLedger, newAllocations } = buildSessionEndUpdates(tempState, {
            playerId: id,
            sessionId: editingSession.id,
            now: new Date().toISOString(),
          });

          return {
            ...prev,
            sessions: updatedSessions,
            sessionEvents: [...prev.sessionEvents, newEvent],
            ledger: newLedger,
            unapprovedPointAllocations: newAllocations,
          };
        });

        setLogEditOpen(false);
        fetchData(); // 画面の表示を最新の DB の値と同期
      } else {
        alert(res.error || "更新に失敗しました");
      }
    });
  };

  const assignablePromos = promos.filter(
    (promo) => promo.adminStatus === "approved" || promo.adminStatus === "ended",
  );

  const sessionResultMessage = (
    action: string,
    data: { rejectedPending: number; keptConfirmed: number; countedOnPromo?: boolean },
  ) => {
    const kept = data.keptConfirmed > 0
      ? `確定済みの付与 ${data.keptConfirmed} 件はそのまま残しています。取り消す場合はポイントの減算で調整してください。`
      : "確定済みの付与はありません。";
    const coverage = data.countedOnPromo === false
      ? "指定した特典の訪問期間または対象店舗に含まれないため、特典レポートには出ません。"
      : "";
    return `${action}保留中の付与 ${data.rejectedPending} 件を却下しました。${kept}${coverage}`;
  };

  const handleVoidSession = () => {
    if (!voidTarget || !voidReason.trim()) return;
    const target = voidTarget;
    startTransition(async () => {
      const res = await voidSession({ sessionId: target.id, reason: voidReason.trim() });
      if (!res.success) {
        alert(res.error || "取り消しに失敗しました");
        return;
      }
      setVoidTarget(null);
      setVoidReason("");
      setSessionNotice(sessionResultMessage("稼働を取り消しました。", res.data));
      fetchData();
    });
  };

  const handleAssignPromo = () => {
    if (!assignTarget || !assignApplicationId) return;
    const target = assignTarget;
    startTransition(async () => {
      const res = await assignSessionPromo({
        sessionId: target.id,
        promoApplicationId: assignApplicationId,
        reverseOtherConfirmed,
      });
      if (!res.success) {
        alert(res.error || "特典の指定に失敗しました");
        return;
      }
      setAssignTarget(null);
      setSessionNotice(sessionResultMessage("この特典だけに計上するよう変更しました。", res.data));
      fetchData();
    });
  };

  const fetchData = useCallback(() => {
    fetch(`/api/players/detail?id=${encodeURIComponent(id)}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.player) setPlayer(data.player);
        if (data.promos) setPromos(data.promos);
        if (data.sessions) setSessions(data.sessions);
        if (data.ledger) setLedger(data.ledger);
        if (typeof data.balance === "number") setAvailableBalance(data.balance);
        if (data.availabilities) setAvailabilities(data.availabilities);
        if (data.playerCards) setPlayerCards(data.playerCards);
        if (data.exchangeRequests) setExchangeRequests(data.exchangeRequests);
        if (data.pointPurchases) setPointPurchases(data.pointPurchases);
        if (data.pointHistory || data.pointPurchases) setPointHistory(data.pointHistory ?? data.pointPurchases);
        if (data.termsConsents) setTermsConsents(data.termsConsents);
      })
      .catch((error: unknown) => {
        setLoadError(error instanceof Error ? error.message : "読み込みに失敗しました");
      })
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // 未承認ポイントの対象プロモは実在するIDしか受け付けないため、
  // 自由入力ではなくDBのプロモ一覧から選ばせる。
  // 店舗一覧はモックストアではなくDBから引く。モックだと本番に存在しない店舗が
  // 並び、カード番号を保存しても外部キーで必ず失敗する。
  useEffect(() => {
    let aborted = false;
    fetch("/api/rooms/list")
      .then((res) => (res.ok ? res.json() : { rooms: [] }))
      .then((data) => {
        if (aborted) return;
        setRooms(Array.isArray(data.rooms) ? data.rooms : []);
      })
      .catch(() => {
        if (!aborted) setRooms([]);
      });
    return () => {
      aborted = true;
    };
  }, []);

  const handleDirectGrant = (e: React.FormEvent) => {
    e.preventDefault();
    const points = Number(directPointsInput);
    if (!Number.isInteger(points) || points <= 0) {
      setDirectGrantMessage({
        tone: "danger",
        text: "付与ポイントは1以上の整数で入力してください",
      });
      return;
    }
    if (!directGrantNote.trim()) {
      setDirectGrantMessage({
        tone: "danger",
        text: "監査のため付与理由を入力してください",
      });
      return;
    }

    setDirectGrantMessage(null);
    const idempotencyKey =
      directGrantKey || globalThis.crypto.randomUUID();
    if (!directGrantKey) setDirectGrantKey(idempotencyKey);
    startTransition(async () => {
      const result = await grantPointsToPlayer({
        playerId: id,
        points,
        note: directGrantNote.trim(),
        idempotencyKey,
      });
      if (!result.success) {
        setDirectGrantMessage({
          tone: "danger",
          text: result.error || "ポイント付与に失敗しました",
        });
        return;
      }
      setDirectGrantMessage({
        tone: "success",
        text: `${points.toLocaleString()}ptを残高へ付与しました`,
      });
      setDirectPointsInput("");
      setDirectGrantNote("");
      setDirectGrantKey("");
      await fetchData();
    });
  };

  if (loading) {
    return <PageContainer><p className="text-[13px] text-[color:var(--ink-4)] py-8 text-center">読み込み中...</p></PageContainer>;
  }

  if (!player) {
    return (
      <PageContainer>
        <Card>
          <p className="mb-2">該当するプレイヤーが見つかりません。</p>
          <Link href="/admin/players" className="text-[color:var(--info-ink)] underline">一覧へ戻る</Link>
        </Card>
      </PageContainer>
    );
  }

  const balance = availableBalance;
  const surveyAnswers = player.onboardingAnswers ?? null;
  const surveyBuyinRanges = Array.isArray(surveyAnswers?.favoriteBuyinRanges)
    ? surveyAnswers.favoriteBuyinRanges
    : [];
  const surveyRegions = Array.isArray(surveyAnswers?.frequentRegions)
    ? surveyAnswers.frequentRegions
    : [];
  const pendingPts = ledger
    .filter((e) => e.status === "pending" && e.entryType === "grant")
    .reduce((sum, e) => sum + e.pointsDelta, 0);
  const usedStores = [
    ...new Set([
      ...playerCards
        .filter((card) => card.cardNumber)
        .map((card) => rooms.find((room) => room.id === card.roomId)?.name)
        .filter((name): name is string => Boolean(name)),
      ...sessions.map((session) => session.roomName),
      ...promos.flatMap((promo) =>
        promo.shopApprovals
          .filter((approval) => approval.shopStatus === "approved")
          .map(
            (approval) =>
              rooms.find((room) => room.id === approval.roomId)?.name,
          )
          .filter((name): name is string => Boolean(name)),
      ),
    ]),
  ];

  // ─── プロモ申込承認 ──────────────────────────────────────────────────────────

  function handleApprovePromo(promoId: string) {
    startTransition(async () => {
      const r = await approvePromoApplication(promoId);
      if (r.success) fetchData();
    });
  }

  function handleRejectPromo(promoId: string, reason: string) {
    startTransition(async () => {
      const r = await rejectPromoApplication(promoId, reason);
      if (r.success) { setRejectPromoTarget(null); fetchData(); }
    });
  }

  return (
    <PageContainer>
      <PageHeader
        title={player.screenName}
        description={[player.realNameAlpha, player.email].filter(Boolean).join(" / ")}
        actions={
          <Link href="/admin/players" className="text-[color:var(--info-ink)] text-[13px] font-bold hover:underline">
            ← 一覧へ戻る
          </Link>
        }
      />

      {loadError && (
        <p role="alert" className="mb-4 text-[13px] font-bold text-[color:var(--tone-danger-ink)]">
          {loadError}
        </p>
      )}

      <Card className="mb-6">
        <SectionHeader
          title="プレイヤー情報"
          description="登録情報・利用状況・各履歴をまとめて確認できます"
        />
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-[11px] font-bold text-[color:var(--ink-4)]">名前</dt>
            <dd className="mt-1 font-bold text-[color:var(--ink-1)]">{player.realNameAlpha}</dd>
            <dd className="text-[11px] text-[color:var(--ink-4)]">{player.screenName}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-bold text-[color:var(--ink-4)]">メールアドレス</dt>
            <dd className="mt-1 break-all text-[13px] text-[color:var(--ink-1)]">{player.email ?? "-"}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-bold text-[color:var(--ink-4)]">利用店舗</dt>
            <dd className="mt-1">
              {usedStores.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {usedStores.map((store) => (
                    <StatusTag key={store} tone="neutral">{store}</StatusTag>
                  ))}
                </div>
              ) : (
                <span className="text-[13px] text-[color:var(--ink-4)]">-</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-bold text-[color:var(--ink-4)]">保有ポイント</dt>
            <dd className="mt-1 text-[20px] font-bold tabular-nums text-[color:var(--ink-1)]">
              {balance.toLocaleString()}pt
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-bold text-[color:var(--ink-4)]">交換履歴</dt>
            <dd className="mt-1 font-bold tabular-nums text-[color:var(--ink-1)]">
              {`${exchangeRequests.length + pointPurchases.length}件`}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-bold text-[color:var(--ink-4)]">プロモ参加履歴</dt>
            <dd className="mt-1 font-bold tabular-nums text-[color:var(--ink-1)]">
              {`${promos.length}件`}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-bold text-[color:var(--ink-4)]">最終利用日</dt>
            <dd className="mt-1 font-bold text-[color:var(--ink-1)]">
              {withJstLabel(formatJst(player.lastActiveAt ?? undefined))}
            </dd>
          </div>
          {/* アンケート回答（好み・プレイ傾向） */}
          <div className="col-span-full border-t pt-4 mt-2 border-[color:rgba(var(--overlay-rgb),0.1)]">
            <dt className="text-[11px] font-black text-[color:var(--accent-ink)] mb-2">📋 初期アンケート結果（プレイ傾向・好み）</dt>
            <dd className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="bg-[color:rgba(var(--overlay-rgb),0.05)] p-3 rounded-xl border border-[color:rgba(var(--overlay-rgb),0.1)]">
                <span className="text-[color:var(--ink-3)] block font-bold mb-1.5">よく参加するバイイン帯</span>
                <div className="flex flex-wrap gap-1.5">
                  {surveyBuyinRanges.length === 0 ? (
                    <span className="text-[11px] text-[color:var(--ink-3)]">未回答</span>
                  ) : (
                    surveyBuyinRanges.map((b) => (
                      <span key={b} className="rounded-full bg-yellow-400/20 text-[color:var(--accent-ink)] border border-yellow-400/40 px-3 py-1 text-[11px] font-extrabold">
                        {b}
                      </span>
                    ))
                  )}
                </div>
              </div>
              <div className="bg-[color:rgba(var(--overlay-rgb),0.05)] p-3 rounded-xl border border-[color:rgba(var(--overlay-rgb),0.1)]">
                <span className="text-[color:var(--ink-3)] block font-bold mb-1.5">よく行く地域</span>
                <div className="flex flex-wrap gap-1.5">
                  {surveyRegions.length === 0 ? (
                    <span className="text-[11px] text-[color:var(--ink-3)]">未回答</span>
                  ) : (
                    surveyRegions.map((r) => (
                      <span key={r} className="rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-3 py-1 text-[11px] font-extrabold">
                        {r}
                      </span>
                    ))
                  )}
                </div>
              </div>
            </dd>
          </div>
        </dl>
      </Card>

      <AdminPlayerNote key={`note-${player.id}`} playerId={player.id} />

      <div className="grid gap-4 md:grid-cols-4 mb-6">
        <Card>
          <p className="text-[12px] text-[color:var(--ink-4)] mb-1">登録ステータス</p>
          <StageTag stage={player.registrationStage as RegistrationStage} />
        </Card>
        <Card>
          <p className="text-[12px] text-[color:var(--ink-4)] mb-1">保有ポイント</p>
          <p className="text-[24px] font-bold tabular-nums">{balance.toLocaleString()}pt</p>
          {pendingPts > 0 && (
            <p className="text-[12px] text-[color:var(--ink-3)] mt-1">承認待ち +{pendingPts.toLocaleString()}pt</p>
          )}
        </Card>
        <Card>
          <p className="text-[12px] text-[color:var(--ink-4)] mb-1">セッション件数</p>
          <p className="text-[24px] font-bold tabular-nums">{sessions.length}</p>
        </Card>
        <Card>
          <p className="text-[12px] text-[color:var(--ink-4)] mb-1">最終利用日</p>
          <p className="text-[14px] font-bold">{withJstLabel(formatJst(player.lastActiveAt ?? undefined))}</p>
        </Card>
      </div>

      {/* Promo applications */}
      <SectionHeader title="プロモ参加履歴" />
      <div className="mb-4"><AdminProxyApplication playerId={player.id} playerName={player.screenName} realName={player.realNameAlpha} onCreated={fetchData} /></div>
      <div className="mb-8">
        <DataTable>
          <THead>
            <TR>
              <TH>プロモーション</TH>
              {/* 他の列は幅が決まっているので、国の列にも幅を与えないと0幅に潰れて隣の列に重なる */}
              <TH style={{ width: "5.5rem", minWidth: "5.5rem" }}>国</TH>
              <TH>訪問予定</TH>
              <TH>提出書類</TH>
              <TH style={{ width: "10rem", whiteSpace: "normal", overflowWrap: "anywhere" }}>管理者ステータス</TH>
              <TH>申込日</TH>
              <TH column="datetime">レビュー日</TH>
              <TH className="text-right">操作</TH>
            </TR>
          </THead>
          <TBody>
            {promos.length === 0 && <EmptyRow colSpan={8} />}
            {promos.map((a) => {
              const country = getCountryById(state, a.countryId);
              return (
                <TR key={a.id}>
                  <TD className="font-bold text-[color:var(--ink-1)]">
                    {a.promotionTitle}
                  </TD>
                  <TD style={{ width: "5.5rem", minWidth: "5.5rem" }}>{country?.name ?? a.countryId}</TD>
                  <TD className="text-[12px]"><DateRange start={formatJstDate(a.visitStartDate)} end={formatJstDate(a.visitEndDate)} /></TD>
                  <TD>
                    <PromoApplicationDocuments applicationId={a.id} playerName={player?.screenName ?? "プレイヤー"} hasPassport={a.hasPassport} hasFlightTicket={a.hasFlightTicket} />
                  </TD>
                  <TD>
                    {a.adminStatus === "pending" && <StatusTag tone="warning">承認待ち</StatusTag>}
                    {a.adminStatus === "approved" && <StatusTag tone="success">承認済</StatusTag>}
                    {a.adminStatus === "rejected" && <StatusTag tone="danger">却下</StatusTag>}
                    {a.adminStatus === "ended" && <StatusTag tone="neutral">期間終了</StatusTag>}
                  </TD>
                  <TD className="text-[12px]">{formatJst(a.createdAt)}</TD>
                  <TD column="datetime" className="text-[12px]">{a.reviewedAt ? formatJst(a.reviewedAt) : "-"}</TD>
                  <TD className="text-right">
                    {(a.adminStatus === "approved" || a.adminStatus === "pending") && (
                      <div className="mb-2 flex justify-end">
                        <AdminVisitPeriodEditor
                          key={a.id}
                          applicationId={a.id}
                          visitStartDate={a.visitStartDate}
                          visitEndDate={a.visitEndDate}
                          onSaved={fetchData}
                        />
                      </div>
                    )}
                    {a.adminStatus === "pending" && (
                      <div className="flex justify-end gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={isPending}
                          onClick={() => setRejectPromoTarget(a.id)}
                        >
                          却下
                        </Button>
                        <Button
                          size="sm"
                          disabled={isPending}
                          onClick={() => handleApprovePromo(a.id)}
                        >
                          承認
                        </Button>
                      </div>
                    )}
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </DataTable>
      </div>

      <PlayerPlayTimeSummary playerId={id} className="mb-8" />

      {/* Players Cards */}
      <SectionHeader title="プレイヤーズカード番号" />
      <div className="mb-8">
        <DataTable>
          <THead>
            <TR>
              <TH>店舗名</TH>
              <TH>カード番号</TH>
              <TH>登録者ロール</TH>
              <TH>登録日</TH>
              <TH className="text-right">操作</TH>
            </TR>
          </THead>
          <TBody>
            {rooms.length === 0 && <EmptyRow colSpan={5}>登録されている店舗がありません</EmptyRow>}
            {rooms.map((room) => {
              const card = playerCards.find((c) => c.roomId === room.id);
              return (
                <PlayerCardEditRow
                  key={room.id}
                  room={room}
                  card={card}
                  playerId={id}
                  onSave={async (cardNumber) => {
                    const res = await registerPlayerCard(id, room.id, cardNumber);
                    if (res.success) {
                      // モックストアの同期
                      setState((prev) => {
                        const exists = prev.playerCards.some(
                          (c) => c.playerId === id && c.roomId === room.id
                        );
                        const newCard = {
                          id: res.data?.cardId || `card-${id}-${room.id}`,
                          playerId: id,
                          roomId: room.id,
                          cardNumber,
                          registeredByActorType: "admin" as const,
                          registeredByActorId: state.auth.role === "admin" ? state.auth.adminId : "admin",
                          createdAt: new Date().toISOString(),
                        };
                        const updatedCards = exists
                          ? prev.playerCards.map((c) =>
                              c.playerId === id && c.roomId === room.id ? newCard : c
                            )
                          : [...prev.playerCards, newCard];

                        return {
                          ...prev,
                          playerCards: updatedCards,
                        };
                      });
                      fetchData();
                    } else {
                      alert(res.error || "保存に失敗しました");
                    }
                  }}
                />
              );
            })}
          </TBody>
        </DataTable>
      </div>

      {/* Availability */}
      <SectionHeader title="稼働予定" />
      <div className="mb-8">
        <DataTable>
          <THead>
            <TR><TH>訪問国</TH><TH>期間</TH><TH>時間帯</TH><TH>登録日</TH></TR>
          </THead>
          <TBody>
            {availabilities.length === 0 && <EmptyRow colSpan={4}>稼働予定の登録がありません</EmptyRow>}
            {availabilities.map((a) => {
              const country = getCountryById(state, a.countryId);
              return (
                <TR key={a.id}>
                  <TD>{country?.name ?? "-"}</TD>
                  <TD className="text-[12px]"><DateRange start={formatJstDate(a.startDate)} end={formatJstDate(a.endDate)} /></TD>
                  <TD>
                    <div className="flex flex-wrap gap-1">
                      {(a.timeSlots || []).map((slot: string) => {
                        const label = slot === "morning" ? "午前" : slot === "afternoon" ? "午後" : slot === "evening" ? "夜間" : "深夜";
                        return (
                          <StatusTag key={slot} tone="info">
                            {label}
                          </StatusTag>
                        );
                      })}
                    </div>
                  </TD>
                  <TD className="text-[12px]">{formatJst(a.createdAt)}</TD>
                </TR>
              );
            })}
          </TBody>
        </DataTable>
      </div>

      {/* 管理者による稼働代行操作 */}
      <div className="mb-8">
        <AdminSessionControl
          playerId={id}
          promos={assignablePromos.map((promo) => ({ id: promo.id, promotionTitle: promo.promotionTitle }))}
        />
      </div>

      {/* 代行プレイヤーのポイントを管理者が使う */}
      {player.accountType === "managed" && (
        <div className="mb-8">
          <AdminPointUse
            playerId={id}
            playerName={player.screenName || player.realNameAlpha}
            balance={balance}
            onPurchased={fetchData}
          />
        </div>
      )}

      {/* Sessions */}
      <SectionHeader title="稼働セッション" description="開始・終了は店舗の国の現地時刻です" />
      <div className="mb-8">
        {sessionNotice && (
          <div className="mb-3 rounded-md bg-[color:var(--tone-info-bg)] px-3 py-2 text-[12px] text-[color:var(--info-ink)]">
            {sessionNotice}
          </div>
        )}
        <DataTable>
          <THead>
            <TR><TH>店舗</TH><TH>ステータス</TH><TH className="hidden sm:table-cell">レート</TH><TH>テーブル</TH><TH className="text-right">席</TH><TH>開始</TH><TH className="hidden sm:table-cell">終了</TH><TH className="text-right">稼働(分)</TH><TH className="text-right">操作</TH></TR>
          </THead>
          <TBody>
            {sessions.length === 0 && <EmptyRow colSpan={9} />}
            {sessions.map((s) => (
              <TR key={s.id}>
                <TD>
                  {s.roomName}
                  <div className="text-[10px] text-[color:var(--ink-4)]">{s.promoTitle || "特典未指定"}</div>
                </TD>
                <TD>
                  {s.status === "active" && <StatusTag tone="info">稼働中</StatusTag>}
                  {s.status === "on_break" && <StatusTag tone="warning">休憩中</StatusTag>}
                  {s.status === "completed" && <StatusTag tone="success">完了</StatusTag>}
                  {s.status === "force_closed" && <StatusTag tone="danger">強制終了</StatusTag>}
                  {s.status === "voided" && <StatusTag tone="neutral">取消</StatusTag>}
                  {s.endRequestAt && (
                    <div className="mt-1 text-[10px] font-bold text-[#D97706]">
                      時刻修正依頼: {formatStoreDateTimeYmd(s.endRequestAt, s.roomTimezone)}
                    </div>
                  )}
                </TD>
                <TD className="hidden sm:table-cell">{s.currentRateLabel ?? "-"}</TD>
                <TD>{s.tableName || "-"}</TD>
                <TD className="text-right tabular-nums">{s.seatNo ?? "-"}</TD>
                <TD>{formatStoreDateTimeYmd(s.startedAt, s.roomTimezone)}</TD>
                <TD className="hidden sm:table-cell">{formatStoreDateTimeYmd(s.endedAt, s.roomTimezone)}</TD>
                <TD className="text-right tabular-nums">{s.totalPlayMinutes ?? "-"}</TD>
                <TD className="text-right">
                  <div className="flex flex-wrap justify-end gap-1">
                    {s.status !== "voided" && (!["active", "on_break"].includes(s.status) || s.endRequestAt) && (
                      <Button size="sm" onClick={() => openLogEdit(s)}>
                        編集
                      </Button>
                    )}
                    {s.status !== "voided" && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setAssignTarget(s);
                          setAssignApplicationId(s.promoApplicationId ?? assignablePromos[0]?.id ?? "");
                        }}
                      >
                        特典を指定
                      </Button>
                    )}
                    {s.status !== "voided" && (
                      <Button size="sm" variant="danger" onClick={() => { setVoidTarget(s); setVoidReason(""); }}>
                        取り消し
                      </Button>
                    )}
                    {s.status !== "voided" && (
                      <Button size="sm" variant="danger" onClick={() => {
                        setPromoRowSession(s);
                        setPromoRows([]);
                        void listSessionPromoRows(s.id).then((result) => {
                          if (!result.success) {
                            alert(result.error);
                            setPromoRowSession(null);
                            return;
                          }
                          setPromoRows(result.data);
                        });
                      }}>
                        行を削除
                      </Button>
                    )}
                  </div>
                </TD>
              </TR>
            ))}
          </TBody>
        </DataTable>
      </div>

      <SectionHeader
        title="通常ポイントを付与"
        description="管理者からプレイヤーの利用可能残高へ即時反映します"
      />
      <Card className="mb-8 max-w-xl">
        <form onSubmit={handleDirectGrant} className="space-y-4">
          {directGrantMessage && (
            <div
              className={`rounded border p-3 text-[13px] ${
                directGrantMessage.tone === "success"
                  ? "border-[#00772f]/30 bg-[#00772f]/10 text-[color:var(--success-ink)]"
                  : "border-[#dc1e32]/30 bg-[#dc1e32]/10 text-[color:var(--tone-danger-ink)]"
              }`}
            >
              {directGrantMessage.text}
            </div>
          )}
          <FormRow>
            <FieldLabel required>付与ポイント（pt）</FieldLabel>
            <Input
              type="number"
              min={1}
              step={1}
              inputMode="numeric"
              value={directPointsInput}
              onChange={(event) => {
                setDirectPointsInput(event.target.value);
                setDirectGrantKey("");
              }}
              placeholder="例: 1,000"
              required
            />
          </FormRow>
          <FormRow>
            <FieldLabel required>付与理由</FieldLabel>
            <Textarea
              value={directGrantNote}
              onChange={(event) => {
                setDirectGrantNote(event.target.value);
                setDirectGrantKey("");
              }}
              placeholder="例: 来店キャンペーン"
              maxLength={300}
              required
            />
          </FormRow>
          <Button type="submit" disabled={isPending}>
            {isPending ? "付与中..." : "残高へ付与する"}
          </Button>
        </form>
      </Card>

      <SectionHeader title="通常ポイントを減算" description="減算理由を記録し、利用可能残高から差し引きます" />
      <AdminDeductPoints key={player.id} playerId={player.id} playerName={player.screenName} onDeducted={fetchData} />

      <SectionHeader
        title="ポイント決済履歴"
        description="店舗でのポイント決済と、管理者による付与・減算を確認できます。利用日時は店舗の現地時刻です（管理者の付与・減算は日本時間）"
      />
      <div className="mb-8">
        <DataTable paginated>
          <THead>
            <TR>
              <TH>利用日時</TH>
              <TH>店舗</TH>
              <TH>商品</TH>
              <TH className="text-right">増減pt</TH>
              <TH>ステータス</TH>
              <TH>理由・取消理由</TH>
            </TR>
          </THead>
          <TBody>
            {pointHistory.length === 0 && (
              <EmptyRow colSpan={6}>ポイント決済履歴はありません</EmptyRow>
            )}
            {pointHistory.map((purchase) => (
              <TR key={purchase.id}>
                <TD className="text-[12px] whitespace-nowrap">{purchase.roomTimezone ? formatStoreDateTimeYmd(purchase.purchasedAt, purchase.roomTimezone) : `${formatJst(purchase.purchasedAt)}（日本時間）`}</TD>
                <TD className="font-bold text-[color:var(--ink-1)]">{purchase.roomName}</TD>
                <TD>{purchase.productName}</TD>
                <TD className="text-right tabular-nums font-bold">
                  {purchase.pointsDelta !== undefined
                    ? `${purchase.pointsDelta > 0 ? "+" : ""}${purchase.pointsDelta.toLocaleString()}`
                    : `-${purchase.pointsUsed.toLocaleString()}`}
                </TD>
                <TD>
                  <StatusTag tone={purchase.status === "completed" ? "success" : purchase.status === "requested" ? "warning" : "neutral"}>
                    {purchase.status === "completed" ? "完了" : purchase.status === "requested" ? "申請中" : "取消"}
                  </StatusTag>
                </TD>
                <TD className="text-[12px]">{purchase.note ?? purchase.voidReason ?? "-"}</TD>
              </TR>
            ))}
          </TBody>
        </DataTable>
      </div>

      <SectionHeader
        title="利用規約への同意履歴"
        description="会員登録・特典申し込み・ポイント利用申請のときに同意した内容（規約の版・項目・条件）を確認できます"
      />
      <div className="mb-8">
        <DataTable paginated>
          <THead>
            <TR>
              <TH>同意日時</TH>
              <TH>場面</TH>
              <TH>規約の版</TH>
              <TH>同意した項目</TH>
              <TH>申し込み内容</TH>
            </TR>
          </THead>
          <TBody>
            {termsConsents.length === 0 && (
              <EmptyRow colSpan={5}>同意の記録はありません</EmptyRow>
            )}
            {termsConsents.map((consent) => (
              <TR key={consent.id}>
                <TD className="text-[12px] whitespace-nowrap">{formatJst(consent.createdAt)}</TD>
                <TD className="font-bold text-[color:var(--ink-1)]">
                  {CONSENT_CONTEXT_LABEL[consent.context] ?? consent.context}
                </TD>
                <TD className="text-[12px] tabular-nums">{consent.termsVersion}</TD>
                <TD>
                  <details className="text-[12px]">
                    <summary className="cursor-pointer font-bold">{`${consent.agreedItems.length}項目に同意`}</summary>
                    <ul className="mt-1 list-disc space-y-1 pl-4 text-[11px] leading-5 text-[color:var(--ink-3)]">
                      {consent.agreedItems.map((item) => (
                        <li key={item.key}>{item.text}</li>
                      ))}
                    </ul>
                  </details>
                </TD>
                <TD className="text-[12px] whitespace-pre-line">{consent.conditionsSnapshot ?? "-"}</TD>
              </TR>
            ))}
          </TBody>
        </DataTable>
      </div>

      <SectionHeader
        title="旧ポイント交換履歴"
        description="制度変更前の交換申請を参照用に表示しています"
      />
      <div className="mb-8">
        <DataTable paginated>
          <THead>
            <TR>
              <TH>申請日時</TH><TH>旧交換メニュー</TH><TH className="text-right">消費pt</TH><TH>ステータス</TH><TH>処理日時</TH><TH>照合コード</TH>
            </TR>
          </THead>
          <TBody>
            {exchangeRequests.length === 0 && <EmptyRow colSpan={6}>旧交換履歴はありません</EmptyRow>}
            {exchangeRequests.map((request) => (
              <TR key={request.id}>
                <TD className="text-[12px] whitespace-nowrap">{formatJst(request.requestedAt)}</TD>
                <TD className="font-bold text-[color:var(--ink-1)]">{request.menuName}</TD>
                <TD className="text-right tabular-nums font-bold">{request.pointsUsed.toLocaleString()}</TD>
                <TD>
                  {request.status === "requested" && <StatusTag tone="warning">申請中</StatusTag>}
                  {request.status === "approved" && <StatusTag tone="info">承認済</StatusTag>}
                  {request.status === "rejected" && <StatusTag tone="danger">却下</StatusTag>}
                  {request.status === "completed" && <StatusTag tone="success">使用済</StatusTag>}
                  {request.status === "cancelled" && <StatusTag tone="neutral">キャンセル</StatusTag>}
                </TD>
                <TD className="text-[12px] whitespace-nowrap">{request.processedAt ? formatJst(request.processedAt) : "-"}</TD>
                <TD className="font-mono font-bold text-[color:var(--ink-1)]">{request.verificationCode ?? "-"}</TD>
              </TR>
            ))}
          </TBody>
        </DataTable>
      </div>

      {/* プロモ却下モーダル */}
      <RejectModal
        open={rejectPromoTarget !== null}
        title="プロモ申込を却下しますか？"
        onClose={() => setRejectPromoTarget(null)}
        onConfirm={(reason) => rejectPromoTarget && handleRejectPromo(rejectPromoTarget, reason)}
        isPending={isPending}
      />

      <Modal
        open={voidTarget !== null}
        onClose={() => setVoidTarget(null)}
        title="稼働を取り消しますか？"
        footer={
          <>
            <Button variant="ghost" onClick={() => setVoidTarget(null)}>キャンセル</Button>
            <Button variant="danger" disabled={isPending || !voidReason.trim()} onClick={handleVoidSession}>
              {isPending ? "処理中..." : "取り消す"}
            </Button>
          </>
        }
      >
        <p className="mb-3 text-[12px] text-[color:var(--ink-3)]">
          この稼働は特典レポートと今後のポイント計算から外れます。保留中の付与は却下します。承認済み・適用済みの付与は残ります。行自体は削除しません。
        </p>
        <FormRow>
          <FieldLabel required>取り消し理由</FieldLabel>
          <Textarea value={voidReason} onChange={(event) => setVoidReason(event.target.value)} maxLength={500} />
        </FormRow>
      </Modal>

      <Modal
        open={assignTarget !== null}
        onClose={() => setAssignTarget(null)}
        title="この稼働を1つの特典だけに計上"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAssignTarget(null)}>キャンセル</Button>
            <Button disabled={isPending || !assignApplicationId} onClick={handleAssignPromo}>
              {isPending ? "処理中..." : "この特典だけにする"}
            </Button>
          </>
        }
      >
        <p className="mb-3 text-[12px] text-[color:var(--ink-3)]">
          特典を指定していなかった稼働は、期間が重なる特典すべてのレポートに出ます。ここで1つに固定すると、他の特典レポートからは外れます。他特典向けの保留付与は却下します。下のチェックを入れると、確定済みのポイントも残高から戻します。
        </p>
        <FormRow>
          <FieldLabel required>特典</FieldLabel>
          <label className="mb-3 flex items-start gap-2 text-[12px] text-[color:var(--ink-2)]">
            <input type="checkbox" checked={reverseOtherConfirmed} onChange={(event) => setReverseOtherConfirmed(event.target.checked)} />
            他の特典で確定済みのポイントも残高から戻す
          </label>
          <Select value={assignApplicationId} onChange={(event) => setAssignApplicationId(event.target.value)}>
            <option value="">選択してください</option>
            {assignablePromos.map((promo) => (
              <option key={promo.id} value={promo.id}>{promo.promotionTitle}</option>
            ))}
          </Select>
        </FormRow>
      </Modal>

      <Modal
        open={promoRowSession !== null}
        onClose={() => { setPromoRowSession(null); setPromoRowTarget(null); }}
        title="特典の行を削除"
        footer={
          promoRowTarget ? (
            <>
              <Button variant="ghost" onClick={() => setPromoRowTarget(null)}>戻る</Button>
              <Button variant="danger" disabled={isPending} onClick={() => {
                if (!promoRowSession) return;
                startTransition(async () => {
                  const result = await removeSessionFromPromo({ sessionId: promoRowSession.id, promotionId: promoRowTarget.promotionId });
                  if (!result.success) {
                    alert(result.error);
                    return;
                  }
                  setPromoRowSession(null);
                  setPromoRowTarget(null);
                  setSessionNotice(result.data.voided
                    ? `稼働を取り消しました。確定ポイント ${result.data.reversedPoints.toLocaleString()} pt を戻しました。`
                    : `この特典の行を削除しました。確定ポイント ${result.data.reversedPoints.toLocaleString()} pt を戻しました。`);
                  fetchData();
                });
              }}>{isPending ? "削除中..." : "削除する"}</Button>
            </>
          ) : (
            <Button variant="ghost" onClick={() => setPromoRowSession(null)}>閉じる</Button>
          )
        }
      >
        {promoRowTarget ? (
          <div className="space-y-2 text-[13px] leading-6">
            <p>「{promoRowTarget.promoTitle}」からこの稼働を外します。{promoRowTarget.willVoid ? "これが最後の特典なので、稼働全体を取り消します。" : "他の特典の行は残します。"}</p>
            <p>戻す確定ポイント: {promoRowTarget.confirmedPoints.toLocaleString()} pt</p>
            <p>却下する保留ポイント: {promoRowTarget.pendingPoints.toLocaleString()} pt</p>
            {!promoRowTarget.willVoid && promoRowTarget.unlinkedKeptPoints > 0 && (
              <p className="text-[12px] text-[color:var(--ink-3)]">特典が分からない付与 {promoRowTarget.unlinkedKeptPoints.toLocaleString()} pt は残します。</p>
            )}
          </div>
        ) : promoRows.length === 0 ? (
          <p className="text-[13px]">この稼働が載っている特典はありません。</p>
        ) : (
          <div className="space-y-2">
            {promoRows.map((row) => (
              <div key={row.promotionId} className="flex items-center justify-between gap-3">
                <span className="text-[13px]">{row.promoTitle}</span>
                <Button size="sm" variant="danger" onClick={() => setPromoRowTarget(row)}>削除</Button>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* ─── セッションログ編集モーダル ────────────────────────────────── */}
      <Modal
        open={logEditOpen}
        onClose={() => setLogEditOpen(false)}
        title="セッションログを編集"
        footer={
          <>
            <Button variant="ghost" onClick={() => setLogEditOpen(false)}>キャンセル</Button>
            <Button onClick={handleSaveLog} disabled={isPending}>
              {isPending ? "保存中..." : "保存（再計算）"}
            </Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel required>開始日時（店舗の現地時刻）</FieldLabel>
          <Input
            type="datetime-local"
            value={startedAtInput}
            onChange={(e) => setStartedAtInput(e.target.value)}
            disabled={isPending}
          />
        </FormRow>
        <FormRow>
          <FieldLabel required>終了日時（店舗の現地時刻）</FieldLabel>
          <Input
            type="datetime-local"
            value={endedAtInput}
            onChange={(e) => setEndedAtInput(e.target.value)}
            disabled={isPending}
          />
        </FormRow>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormRow>
            <FieldLabel required>稼働時間 (分)</FieldLabel>
            <Input
              type="number"
              min={0}
              value={playMinInput}
              onChange={(e) => setPlayMinInput(Number(e.target.value))}
              disabled={isPending}
            />
          </FormRow>
          <FormRow>
            <FieldLabel required>休憩時間 (分)</FieldLabel>
            <Input
              type="number"
              min={0}
              value={breakMinInput}
              onChange={(e) => setBreakMinInput(Number(e.target.value))}
              disabled={isPending}
            />
          </FormRow>
        </div>
        <FormRow>
          <FieldLabel required>レート名</FieldLabel>
          <Input
            value={rateLabelInput}
            onChange={(e) => setRateLabelInput(e.target.value)}
            disabled={isPending}
          />
        </FormRow>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormRow>
            <FieldLabel required>基準額（最小単位）</FieldLabel>
            <Input
              type="number"
              min={0}
              value={rateAmountInput}
              onChange={(e) => setRateAmountInput(Number(e.target.value))}
              disabled={isPending}
            />
          </FormRow>
          <FormRow>
            <FieldLabel required>通貨コード</FieldLabel>
            <Input
              maxLength={3}
              value={currencyCodeInput}
              onChange={(e) => setCurrencyCodeInput(e.target.value.toUpperCase())}
              disabled={isPending}
            />
          </FormRow>
        </div>
      </Modal>
    </PageContainer>
  );
}

function PlayerCardEditRow({
  room,
  card,
  playerId,
  onSave,
}: {
  room: any;
  card: any;
  playerId: string;
  onSave: (cardNumber: string) => Promise<void>;
}) {
  const [inputVal, setInputVal] = useState(card?.cardNumber ?? "");
  const [isPending, setIsPending] = useState(false);

  // card自体ではなくcardNumberの値で見る: fetchData()はページ内の無関係な操作
  // (ポイント付与・プロモ承認等)のたびに新しいオブジェクト参照を返すため、
  // 参照比較だと値が変わっていなくても発火し、入力中のテキストを消してしまう。
  useEffect(() => {
    setInputVal(card?.cardNumber ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card?.cardNumber]);

  const hasChanged = inputVal !== (card?.cardNumber ?? "");

  const handleSave = async () => {
    if (!inputVal.trim()) return;
    setIsPending(true);
    try {
      await onSave(inputVal);
    } finally {
      setIsPending(false);
    }
  };

  const actorLabel: Record<string, string> = {
    player: "プレイヤー",
    shop_staff: "店舗スタッフ",
    admin: "管理者",
  };

  // DataTable が data-label / data-column-kind を注入するのは TR 直下の TD だけ。
  // この行は独自コンポーネントなので注入対象外になり、狭幅のカード表示で
  // 「登録者ロール」「登録日」の見出しが消えていた。ここで明示する。
  return (
    <TR>
      <TD data-label="店舗名" column="identity" className="font-bold text-[color:var(--ink-1)]">{room.name}</TD>
      <TD data-label="カード番号">
        <Input
          value={inputVal}
          onChange={(e) => setInputVal(e.target.value)}
          placeholder="カード番号を入力"
          disabled={isPending}
          className="max-w-[200px]"
        />
      </TD>
      <TD data-label="登録者ロール">{card ? (actorLabel[card.registeredByActorType] ?? card.registeredByActorType) : "-"}</TD>
      <TD data-label="登録日" column="datetime" className="text-[12px]">{card ? formatJst(card.createdAt) : "-"}</TD>
      <TD data-label="操作" column="action">
        <Button
          size="sm"
          disabled={!hasChanged || !inputVal.trim() || isPending}
          onClick={handleSave}
        >
          {isPending ? "保存中..." : "保存"}
        </Button>
      </TD>
    </TR>
  );
}
