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
import { formatJst, formatJstDate } from "@/lib/time/format";
import type { RegistrationStage } from "@/lib/mock-store/types";
import { approvePromoApplication, rejectPromoApplication } from "@/lib/actions/promo-applications";
import { createUnapprovedPointAllocation } from "@/lib/actions/points";
import { grantPointsToPlayer } from "@/lib/actions/grant-points";
import { updateSessionLog } from "@/lib/actions/sessions";
import { AdminSessionControl } from "./admin-session-control";
import { registerPlayerCard } from "@/lib/actions/player-cards";
import { getAdminContent } from "@/lib/actions/content";
import { nanoid } from "nanoid";
import { buildSessionEndUpdates } from "@/lib/points/calculate";
import { PlayerPlayTimeSummary } from "@/components/player/player-play-time-summary";

type PlayerDetail = {
  id: string;
  email: string;
  realNameAlpha: string;
  screenName: string;
  status: string;
  registrationStage: string;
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
  status: string;
  currentRateLabel: string | null;
  currentRateAmountMinor: number | null;
  currentCurrencyCode: string | null;
  startedAt: string;
  endedAt: string | null;
  totalPlayMinutes: number | null;
  totalBreakMinutes: number | null;
  endRequestAt: string | null;
};

// ISO → datetime-local の value（"YYYY-MM-DDTHH:mm"）。ローカル時刻ベースで扱う
function isoToLocalInput(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function localInputToIso(v: string): string {
  // "YYYY-MM-DDTHH:mm" を new Date() で解釈（ローカル扱い）→ ISO
  return new Date(v).toISOString();
}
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
  id: string;
  roomName: string;
  productName: string;
  productCategory: string;
  pointsUsed: number;
  status: string;
  purchasedAt: string;
  voidedAt: string | null;
  voidReason: string | null;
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
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // 却下モーダル管理
  const [rejectPromoTarget, setRejectPromoTarget] = useState<string | null>(null);

  const [availabilities, setAvailabilities] = useState<any[]>([]);
  const [allocations, setAllocations] = useState<any[]>([]);

  // 新規未承認ポイントフォームの状態
  const [promoOptions, setPromoOptions] = useState<{ id: string; title: string }[]>([]);
  const [promoIdInput, setPromoIdInput] = useState("");
  const [totalPointsInput, setTotalPointsInput] = useState("4000");
  const [requiredHoursInput, setRequiredHoursInput] = useState("40");
  const [pointsPerHourInput, setPointsPerHourInput] = useState("100");
  const [formError, setFormError] = useState("");
  const [formSuccess, setFormSuccess] = useState("");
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

  const openLogEdit = (s: SessionRow) => {
    setEditingSession(s);
    setStartedAtInput(isoToLocalInput(s.startedAt));
    setEndedAtInput(s.endRequestAt ? isoToLocalInput(s.endRequestAt) : s.endedAt ? isoToLocalInput(s.endedAt) : "");
    setRateLabelInput(s.currentRateLabel ?? "");
    setRateAmountInput(s.currentRateAmountMinor ?? 0);
    setCurrencyCodeInput(s.currentCurrencyCode ?? "PHP");
    setPlayMinInput(s.totalPlayMinutes ?? 0);
    setBreakMinInput(s.totalBreakMinutes ?? 0);
    setLogEditOpen(true);
  };

  const handleSaveLog = () => {
    if (!editingSession) return;
    const startIso = localInputToIso(startedAtInput);
    const endIso = endedAtInput ? localInputToIso(endedAtInput) : new Date().toISOString();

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
        if (data.allocations) setAllocations(data.allocations);
        if (data.playerCards) setPlayerCards(data.playerCards);
        if (data.exchangeRequests) setExchangeRequests(data.exchangeRequests);
        if (data.pointPurchases) setPointPurchases(data.pointPurchases);
      })
      .catch((error: unknown) => {
        setLoadError(error instanceof Error ? error.message : "読み込みに失敗しました");
      })
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // 未承認ポイントの対象プロモは実在するIDしか受け付けないため、
  // 自由入力ではなくDBのプロモ一覧から選ばせる。
  useEffect(() => {
    let aborted = false;
    getAdminContent("all")
      .then((items) => {
        if (aborted) return;
        setPromoOptions(
          items
            .filter((item) => item.kind === "promo" && item.status !== "archived")
            .map((item) => ({ id: item.id, title: item.title })),
        );
      })
      .catch(() => {
        if (!aborted) setPromoOptions([]);
      });
    return () => {
      aborted = true;
    };
  }, []);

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

  // totalPoints と requiredHours が変わったら pointsPerHour を自動計算
  useEffect(() => {
    const total = parseInt(totalPointsInput, 10);
    const hours = parseInt(requiredHoursInput, 10);
    if (!isNaN(total) && !isNaN(hours) && hours > 0) {
      setPointsPerHourInput(Math.floor(total / hours).toString());
    }
  }, [totalPointsInput, requiredHoursInput]);

  const handleGrantUnapprovedPoints = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    setFormSuccess("");

    const totalPoints = parseInt(totalPointsInput, 10);
    const requiredHours = parseInt(requiredHoursInput, 10);
    const pointsPerHour = parseInt(pointsPerHourInput, 10);

    if (!promoIdInput.trim()) {
      setFormError("対象のプロモーションを選択してください");
      return;
    }
    if (isNaN(totalPoints) || totalPoints <= 0) {
      setFormError("付与ポイントは正の整数を入力してください");
      return;
    }
    if (isNaN(requiredHours) || requiredHours <= 0) {
      setFormError("必要稼働時間は正の整数を入力してください");
      return;
    }
    if (isNaN(pointsPerHour) || pointsPerHour <= 0) {
      setFormError("時間あたりポイントは正の整数を入力してください");
      return;
    }

    startTransition(async () => {
      const res = await createUnapprovedPointAllocation({
        playerId: id,
        promotionId: promoIdInput,
        totalPoints,
        requiredHours,
        pointsPerHour,
      });

      if (res.success) {
        setFormSuccess("未承認ポイントを付与しました");
        fetchData();
      } else {
        setFormError(res.error || "付与に失敗しました");
      }
    });
  };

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
              {formatJst(player.lastActiveAt ?? undefined)}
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
          <p className="text-[14px] font-bold">{formatJst(player.lastActiveAt ?? undefined)}</p>
        </Card>
      </div>

      {/* Promo applications */}
      <SectionHeader title="プロモ参加履歴" />
      <div className="mb-8">
        <DataTable>
          <THead>
            <TR>
              <TH>プロモーション</TH>
              <TH>国</TH>
              <TH>訪問予定</TH>
              <TH style={{ width: "10rem", whiteSpace: "normal", overflowWrap: "anywhere" }}>管理者ステータス</TH>
              <TH>申込日</TH>
              <TH>レビュー日</TH>
              <TH className="text-right">操作</TH>
            </TR>
          </THead>
          <TBody>
            {promos.length === 0 && <EmptyRow colSpan={7} />}
            {promos.map((a) => {
              const country = getCountryById(state, a.countryId);
              return (
                <TR key={a.id}>
                  <TD className="font-bold text-[color:var(--ink-1)]">
                    {a.promotionTitle}
                  </TD>
                  <TD>{country?.name ?? a.countryId}</TD>
                  <TD className="text-[12px]">{formatJstDate(a.visitStartDate)} 〜 {formatJstDate(a.visitEndDate)}</TD>
                  <TD>
                    {a.adminStatus === "pending" && <StatusTag tone="warning">承認待ち</StatusTag>}
                    {a.adminStatus === "approved" && <StatusTag tone="success">承認済</StatusTag>}
                    {a.adminStatus === "rejected" && <StatusTag tone="danger">却下</StatusTag>}
                  </TD>
                  <TD className="text-[12px]">{formatJst(a.createdAt)}</TD>
                  <TD className="text-[12px]">{a.reviewedAt ? formatJst(a.reviewedAt) : "-"}</TD>
                  <TD className="text-right">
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
                  <TD className="text-[12px]">{formatJstDate(a.startDate)} 〜 {formatJstDate(a.endDate)}</TD>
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
        <AdminSessionControl playerId={id} />
      </div>

      {/* Sessions */}
      <SectionHeader title="稼働セッション" />
      <div className="mb-8">
        <DataTable>
          <THead>
            <TR><TH>店舗</TH><TH>ステータス</TH><TH className="hidden sm:table-cell">レート</TH><TH>開始</TH><TH className="hidden sm:table-cell">終了</TH><TH className="text-right">稼働(分)</TH><TH className="text-right">操作</TH></TR>
          </THead>
          <TBody>
            {sessions.length === 0 && <EmptyRow colSpan={7} />}
            {sessions.map((s) => (
              <TR key={s.id}>
                <TD>{s.roomName}</TD>
                <TD>
                  {s.status === "active" && <StatusTag tone="info">稼働中</StatusTag>}
                  {s.status === "on_break" && <StatusTag tone="warning">休憩中</StatusTag>}
                  {s.status === "completed" && <StatusTag tone="success">完了</StatusTag>}
                  {s.status === "force_closed" && <StatusTag tone="danger">強制終了</StatusTag>}
                  {s.endRequestAt && (
                    <div className="mt-1 text-[10px] font-bold text-[#D97706]">
                      時刻修正依頼: {formatJst(s.endRequestAt)}
                    </div>
                  )}
                </TD>
                <TD className="hidden sm:table-cell">{s.currentRateLabel ?? "-"}</TD>
                <TD>{formatJst(s.startedAt)}</TD>
                <TD className="hidden sm:table-cell">{s.endedAt ? formatJst(s.endedAt) : "-"}</TD>
                <TD className="text-right tabular-nums">{s.totalPlayMinutes ?? "-"}</TD>
                <TD className="text-right">
                  {(!["active", "on_break"].includes(s.status) || s.endRequestAt) && (
                    <Button size="sm" onClick={() => openLogEdit(s)}>
                      編集
                    </Button>
                  )}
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

      {/* 未承認ポイント (事前配布プロモポイント) */}
      <SectionHeader title="未承認ポイント（事前配布プロモ）" />
      <div className="grid gap-6 lg:grid-cols-3 mb-8">
        {/* 一覧テーブル (左側 2カラム) */}
        <div className="lg:col-span-2">
          <DataTable>
            <THead>
              <TR>
                <TH>プロモーション</TH>
                <TH className="text-right">付与pt</TH>
                <TH className="text-right hidden sm:table-cell">必要時間</TH>
                <TH className="text-right hidden sm:table-cell">消化時間</TH>
                <TH className="text-right">残pt</TH>
                <TH>状態</TH>
                <TH className="hidden sm:table-cell">登録日</TH>
              </TR>
            </THead>
            <TBody>
              {allocations.length === 0 && <EmptyRow colSpan={7}>付与済みの未承認ポイントはありません</EmptyRow>}
              {allocations.map((a) => (
                <TR key={a.id}>
                  <TD>
                    {promoOptions.find((option) => option.id === a.promotionId)?.title ?? (
                      <span className="font-mono text-[11px] text-[color:var(--ink-3)]">{a.promotionId}</span>
                    )}
                  </TD>
                  <TD className="text-right tabular-nums">{a.totalPoints.toLocaleString()}</TD>
                  <TD className="text-right tabular-nums hidden sm:table-cell">{a.requiredHours}h</TD>
                  <TD className="text-right tabular-nums hidden sm:table-cell">{a.completedHours}h</TD>
                  <TD className="text-right tabular-nums font-bold text-[color:var(--ink-1)]">{a.remainingPoints.toLocaleString()}</TD>
                  <TD>
                    {a.status === "active" && <StatusTag tone="info">稼働</StatusTag>}
                    {a.status === "completed" && <StatusTag tone="success">完了</StatusTag>}
                    {a.status === "inactive" && <StatusTag tone="danger">停止</StatusTag>}
                  </TD>
                  <TD className="hidden sm:table-cell">{formatJstDate(a.createdAt)}</TD>
                </TR>
              ))}
            </TBody>
          </DataTable>
        </div>

        {/* 付与フォーム (右側 1カラム) */}
        <div>
          <Card>
            <h3 className="text-[15px] font-bold text-[color:var(--ink)] mb-4">新規ポイント付与</h3>
            {formError && (
              <div className="p-3 mb-4 text-[13px] text-[#dc1e32] bg-[#dc1e32]/10 border border-[#dc1e32]/20 rounded">
                {formError}
              </div>
            )}
            {formSuccess && (
              <div className="p-3 mb-4 text-[13px] text-[#00772f] bg-[#00772f]/10 border border-[#00772f]/20 rounded">
                {formSuccess}
              </div>
            )}
            <form onSubmit={handleGrantUnapprovedPoints}>
              <FormRow>
                <FieldLabel required>対象プロモーション</FieldLabel>
                <Select
                  value={promoIdInput}
                  onChange={(e) => setPromoIdInput(e.target.value)}
                  required
                >
                  <option value="">
                    {promoOptions.length === 0 ? "選択できるプロモーションがありません" : "選択してください"}
                  </option>
                  {promoOptions.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.title}
                    </option>
                  ))}
                </Select>
              </FormRow>
              <FormRow>
                <FieldLabel required>付与ポイント (pt)</FieldLabel>
                <Input
                  type="number"
                  value={totalPointsInput}
                  onChange={(e) => setTotalPointsInput(e.target.value)}
                  placeholder="例: 4000"
                  required
                />
              </FormRow>
              <FormRow>
                <FieldLabel required>必要稼働時間 (時間)</FieldLabel>
                <Input
                  type="number"
                  value={requiredHoursInput}
                  onChange={(e) => setRequiredHoursInput(e.target.value)}
                  placeholder="例: 40"
                  required
                />
              </FormRow>
              <FormRow>
                <FieldLabel required>時間あたりポイント (pt/時間)</FieldLabel>
                <Input
                  type="number"
                  value={pointsPerHourInput}
                  onChange={(e) => setPointsPerHourInput(e.target.value)}
                  placeholder="例: 100"
                  required
                />
                <span className="text-[11px] text-[color:var(--ink-4)] mt-1 block">※ 1時間稼働するごとに付与されるポイント数</span>
              </FormRow>
              <Button type="submit" className="w-full mt-2" disabled={isPending}>
                {isPending ? "処理中..." : "ポイントを付与する"}
              </Button>
            </form>
          </Card>
        </div>
      </div>

      <SectionHeader
        title="ポイント決済履歴"
        description="店舗で利用したポイント決済を確認できます"
      />
      <div className="mb-8">
        <DataTable paginated>
          <THead>
            <TR>
              <TH>利用日時</TH>
              <TH>店舗</TH>
              <TH>商品</TH>
              <TH className="text-right">消費pt</TH>
              <TH>ステータス</TH>
              <TH>取消理由</TH>
            </TR>
          </THead>
          <TBody>
            {pointPurchases.length === 0 && (
              <EmptyRow colSpan={6}>ポイント決済履歴はありません</EmptyRow>
            )}
            {pointPurchases.map((purchase) => (
              <TR key={purchase.id}>
                <TD className="text-[12px] whitespace-nowrap">{formatJst(purchase.purchasedAt)}</TD>
                <TD className="font-bold text-[color:var(--ink-1)]">{purchase.roomName}</TD>
                <TD>{purchase.productName}</TD>
                <TD className="text-right tabular-nums font-bold">
                  {purchase.pointsUsed.toLocaleString()}
                </TD>
                <TD>
                  <StatusTag tone={purchase.status === "completed" ? "success" : "neutral"}>
                    {purchase.status === "completed" ? "完了" : "取消"}
                  </StatusTag>
                </TD>
                <TD className="text-[12px]">{purchase.voidReason ?? "-"}</TD>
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
          <FieldLabel required>開始日時</FieldLabel>
          <Input
            type="datetime-local"
            value={startedAtInput}
            onChange={(e) => setStartedAtInput(e.target.value)}
            disabled={isPending}
          />
        </FormRow>
        <FormRow>
          <FieldLabel required>終了日時</FieldLabel>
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
