"use client";

import Link from "next/link";
import { use, useCallback, useEffect, useState, useTransition } from "react";
import { staffForceEnd } from "@/lib/actions/sessions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmModal } from "@/components/ui/modal";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { StatusTag, type StatusTone } from "@/components/ui/status-tag";
import { toast } from "@/components/ui/toaster";
import { useI18n } from "@/lib/i18n";
import { formatLedgerNoteForDisplay } from "@/lib/points/ledger-note";
import { FALLBACK_TIMEZONE, localParts } from "@/lib/time/zoned-date";

type PlayerDetail = {
  id: string;
  screenName: string;
  realNameAlpha: string;
  email: string;
  phone: string | null;
  dateOfBirth: string;
  registrationStage: string;
  status: string;
};

type SessionDetail = {
  id: string;
  playerId: string;
  player: PlayerDetail;
  roomName: string;
  roomTimezone?: string | null;
  status: string;
  startedAt: string;
  endedAt: string | null;
  totalPlayMinutes: number;
  totalBreakMinutes: number;
  currentTableName: string | null;
  currentRateLabel: string | null;
  currentRateAmountMinor: number | null;
  currentCurrencyCode: string | null;
  currentSeatNo: number | null;
  endedByActorType: string | null;
  updatedAt: string;
};

type SessionEvent = {
  id: string;
  eventType: string;
  occurredAt: string;
  tableName: string | null;
  rateLabel: string | null;
  rateAmountMinor: number | null;
  currencyCode: string | null;
  seatNo: number | null;
  performedByActorType: string;
  editedAt: string | null;
  note: string | null;
};

type PointLedgerItem = {
  id: string;
  entryType: string;
  pointsDelta: number;
  status: string;
  note: string | null;
  createdAt: string;
};

type DetailResponse = {
  session: SessionDetail;
  events: SessionEvent[];
  sessionLedger?: PointLedgerItem[];
  playerPointHistory?: PointLedgerItem[];
};

const statusLabel: Record<string, string> = {
  active: "稼働中",
  on_break: "休憩中",
  completed: "完了",
  force_closed: "強制終了",
  voided: "取消",
};

const statusTone: Record<string, StatusTone> = {
  active: "info",
  on_break: "warning",
  completed: "success",
  force_closed: "danger",
};

const eventLabel: Record<string, string> = {
  scheduled_end: "自動終了予定",
  start: "開始",
  break: "休憩",
  resume: "復帰",
  seat_change: "席変更",
  transfer: "テーブル移動",
  end: "終了",
  force_end: "強制終了",
  void: "取消",
  promo_assign: "計上する特典を指定",
  end_request: "開始・休憩・終了時刻修正依頼",
  end_request_approved: "時刻修正承認",
  seat_conflict_report: "席の重複報告",
};

const actorLabel: Record<string, string> = {
  system: "システム（自動処理）",
  player: "プレイヤー",
  shop_staff: "店舗スタッフ",
  admin: "管理者",
};

const registrationLabel: Record<string, string> = {
  tier1: "基本登録",
  tier2_applied: "本人確認申請中",
  tier2_approved: "本人確認済み",
  tier3: "本登録完了",
};

const playerStatusLabel: Record<string, string> = {
  active: "有効",
  suspended: "停止中",
  deleted: "削除済み",
};

// 店舗スタッフは店舗の国にいるため、日本時間ではなく店舗の国の時刻で表示する。
function formatDateTime(value: string | null, timezone: string | null | undefined): string {
  if (!value) return "-";
  const ms = new Date(value).getTime();
  if (Number.isNaN(ms)) return "-";
  const p = localParts(ms, timezone || FALLBACK_TIMEZONE);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}/${pad(p.month)}/${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}`;
}

function formatMinutes(minutes: number): string {
  const safeMinutes = Math.max(0, Math.floor(minutes));
  const hours = Math.floor(safeMinutes / 60);
  const remainder = safeMinutes % 60;
  return hours > 0 ? `${hours}時間 ${remainder}分` : `${remainder}分`;
}

function DetailItem({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-[3px] border border-[color:var(--line)] px-3 py-2.5">
      <dt className="text-[11px] font-bold text-[color:var(--ink-4)]">{label}</dt>
      <dd className="mt-1 break-words text-[13px] font-bold text-[color:var(--ink-1)]">{value}</dd>
    </div>
  );
}

const ledgerStatus: Record<string, { label: string; tone: StatusTone }> = {
  approved: { label: "承認済み", tone: "success" },
  applied: { label: "反映済み", tone: "success" },
  pending: { label: "承認待ち", tone: "warning" },
  rejected: { label: "却下", tone: "neutral" },
};

function LedgerRows({ items, history = false, timezone }: { items: PointLedgerItem[]; history?: boolean; timezone: string | null | undefined }) {
  const { locale } = useI18n();
  return (
    <div className="space-y-2">
      {items.map((item) => {
        // 「却下」は却下ボタンと共有の辞書語で英語が動詞 "Reject" になるため、状態表示だけ形容詞にする。
        const status = item.status === "rejected" && locale === "en"
          ? { label: "Rejected", tone: "neutral" as const }
          : ledgerStatus[item.status] ?? { label: item.status, tone: "neutral" as const };
        return (
          <div key={item.id} className="grid min-w-0 grid-cols-1 gap-2 rounded-[4px] border border-[color:var(--line)] px-3.5 py-2.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-3">
            <div className="min-w-0 break-words">
              <div className="text-[13px] font-bold text-[color:var(--ink-1)]">
                {item.entryType === "grant" ? (history ? "稼働付与" : "通常プレイ稼働付与") : item.entryType === "grant_bonus" ? "達成ボーナス" : item.entryType === "point2_activate" ? "P2ポイント確定" : item.entryType === "adjust" ? "ポイント調整" : item.entryType}
              </div>
              <div className="text-[11px] text-[color:var(--ink-4)]">{formatDateTime(item.createdAt, timezone)} {formatLedgerNoteForDisplay(item.note) !== "-" ? `／ ${formatLedgerNoteForDisplay(item.note)}` : ""}</div>
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
              <span className={`shrink-0 whitespace-nowrap text-[15px] font-bold tabular-nums ${item.pointsDelta < 0 ? "text-[color:var(--danger-ink)]" : "text-[color:var(--info-ink)]"}`}>
                {item.pointsDelta > 0 ? "+" : ""}{item.pointsDelta.toLocaleString()} pt
              </span>
              <StatusTag tone={status.tone}>{status.label}</StatusTag>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function ShopSessionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [data, setData] = useState<DetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [endOpen, setEndOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/sessions/shop-detail?id=${encodeURIComponent(id)}`, {
        cache: "no-store",
      });
      if (!response.ok) {
        setData(null);
        setError(
          response.status === 404
            ? "このセッションは存在しないか、自店舗のセッションではありません。"
            : "セッション詳細を読み込めませんでした。",
        );
        return;
      }
      setData((await response.json()) as DetailResponse);
    } catch {
      setData(null);
      setError("通信エラーでセッション詳細を読み込めませんでした。");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  function forceEnd() {
    startTransition(async () => {
      const result = await staffForceEnd(id);
      if (!result.success) {
        toast(result.error ?? "セッションを強制終了できませんでした", "danger");
        return;
      }
      toast("セッションを強制終了しました", "success");
      setEndOpen(false);
      await loadDetail();
    });
  }

  if (loading) {
    return (
      <PageContainer>
        <PageHeader title="セッション詳細" />
        <p className="py-10 text-center text-[13px] text-[color:var(--ink-3)]" role="status">
          読み込み中...
        </p>
      </PageContainer>
    );
  }

  if (error || !data) {
    return (
      <PageContainer>
        <PageHeader title="セッション詳細" />
        <Alert tone="danger" title="セッション詳細を表示できません">
          {error ?? "セッションが見つかりません。"}
        </Alert>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => void loadDetail()}>再試行</Button>
          <Link href="/shop/sessions">
            <Button variant="ghost">一覧へ戻る</Button>
          </Link>
        </div>
      </PageContainer>
    );
  }

  const { session, events } = data;
  const isActive = session.status === "active" || session.status === "on_break";
  const tz = session.roomTimezone ?? null;

  return (
    <PageContainer>
      <PageHeader
        title="セッション詳細"
        description={`ID: ${session.id}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/shop/sessions">
              <Button variant="ghost" size="sm">一覧へ戻る</Button>
            </Link>
            {isActive && (
              <Button
                variant="danger"
                size="sm"
                onClick={() => setEndOpen(true)}
                disabled={isPending}
              >
                強制終了
              </Button>
            )}
          </div>
        }
      />

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Card className="border-[color:var(--line)] !p-4">
          <p className="text-[11px] font-bold text-[color:var(--ink-4)]">ステータス</p>
          <div className="mt-2">
            <StatusTag tone={statusTone[session.status] ?? "neutral"}>
              {statusLabel[session.status] ?? session.status}
            </StatusTag>
          </div>
          <p className="mt-3 text-[12px] text-[color:var(--ink-3)]">
            最終更新: {formatDateTime(session.updatedAt, tz)}
          </p>
        </Card>
        <Card className="border-[color:var(--line)] !p-4">
          <p className="text-[11px] font-bold text-[color:var(--ink-4)]">稼働時間</p>
          <p className="mt-1 text-[18px] font-black tabular-nums text-[color:var(--ink-1)]">
            {formatMinutes(session.totalPlayMinutes)}
          </p>
          <p className="mt-1 text-[12px] text-[color:var(--ink-3)]">
            休憩 {formatMinutes(session.totalBreakMinutes)}
          </p>
        </Card>
        <Card className="border-[color:var(--line)] !p-4 sm:col-span-2 lg:col-span-1">
          <p className="text-[11px] font-bold text-[color:var(--ink-4)]">現在／終了時の座席</p>
          <p className="mt-1 text-[16px] font-black text-[color:var(--ink-1)]">
            {session.currentTableName ?? "テーブル未設定"}
            {session.currentSeatNo !== null ? `・席 #${session.currentSeatNo}` : ""}
          </p>
          <p className="mt-1 text-[12px] text-[color:var(--info-ink)]">
            {session.currentRateLabel ?? "レート未設定"}
            {session.currentRateAmountMinor !== null
              ? ` ／ ${session.currentRateAmountMinor.toLocaleString()} ${session.currentCurrencyCode ?? ""}`
              : ""}
          </p>
        </Card>
      </div>

      <Card className="mb-4 border-[color:var(--line)]">
        <h2 className="mb-1 text-[16px] font-bold text-[color:var(--ink-1)]">稼働情報</h2>
        <p className="mb-3 text-[11px] text-[color:var(--ink-4)]">日時はすべて店舗の現地時刻です</p>
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <DetailItem label="店舗" value={session.roomName} />
          <DetailItem label="開始日時" value={formatDateTime(session.startedAt, tz)} />
          <DetailItem label="終了日時" value={formatDateTime(session.endedAt, tz)} />
          <DetailItem
            label="終了処理者"
            value={session.endedByActorType ? (actorLabel[session.endedByActorType] ?? session.endedByActorType) : "-"}
          />
        </dl>
      </Card>

      <Card className="mb-4 border-[color:var(--line)]">
        <h2 className="mb-3 text-[16px] font-bold text-[color:var(--ink-1)]">プレイヤー情報</h2>
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <DetailItem label="スクリーンネーム" value={session.player.screenName} />
          <DetailItem label="本名（英字）" value={session.player.realNameAlpha} />
          <DetailItem label="プレイヤーID" value={session.player.id} />
          <DetailItem
            label="アカウント状態"
            value={playerStatusLabel[session.player.status] ?? session.player.status}
          />
          <DetailItem label="メールアドレス" value={session.player.email} />
          <DetailItem label="電話番号" value={session.player.phone ?? "未登録"} />
          <DetailItem label="生年月日" value={session.player.dateOfBirth} />
          <DetailItem
            label="登録状況"
            value={registrationLabel[session.player.registrationStage] ?? session.player.registrationStage}
          />
        </dl>
      </Card>

      <Card className="mb-4 border-[color:var(--line)]">
        <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-[16px] font-bold text-[color:var(--ink-1)]">タイムライン</h2>
          <p className="text-[11px] text-[color:var(--ink-4)]">セッションログは閲覧専用です</p>
        </div>
        <ol className="relative ml-1 space-y-4 border-l-2 border-[color:var(--line)] pl-5">
          {events.length === 0 && (
            <li className="text-[13px] text-[color:var(--ink-4)]">イベントはありません</li>
          )}
          {events.map((event) => (
            <li key={event.id} className="relative min-w-0">
              <span
                className="absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 border-[color:var(--canvas)] bg-[#3B72E8]"
                aria-hidden="true"
              />
              <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-3">
                <span className="font-bold text-[color:var(--ink-1)]">
                  {eventLabel[event.eventType] ?? event.eventType}
                </span>
                <time className="text-[12px] tabular-nums text-[color:var(--ink-3)]">
                  {formatDateTime(event.occurredAt, tz)}
                </time>
              </div>
              <p className="mt-1 break-words text-[12px] leading-5 text-[color:var(--ink-3)]">
                {event.tableName ? `テーブル: ${event.tableName}` : ""}
                {event.seatNo !== null ? ` ／ 席 #${event.seatNo}` : ""}
                {event.rateLabel ? ` ／ ${event.rateLabel}` : ""}
                {event.rateAmountMinor !== null
                  ? ` ${event.rateAmountMinor.toLocaleString()} ${event.currencyCode ?? ""}`
                  : ""}
                {event.note ? ` ／ 備考: ${event.note}` : ""}
              </p>
              <p className="mt-0.5 text-[11px] text-[color:var(--ink-4)]">
                操作者: {actorLabel[event.performedByActorType] ?? event.performedByActorType}
                {event.editedAt ? ` ／ 編集済み ${formatDateTime(event.editedAt, tz)}` : ""}
              </p>
            </li>
          ))}
        </ol>
      </Card>

      {/* このセッションでの獲得ポイント */}
      <Card className="mb-4 border-[color:var(--line)]">
        <h2 className="mb-3 text-[16px] font-bold text-[color:var(--ink-1)]">このセッションのポイント付与情報</h2>
        {!data?.sessionLedger || data.sessionLedger.length === 0 ? (
          <p className="text-[13px] text-[color:var(--ink-4)]">このセッションに紐づくポイント付与データはありません。</p>
        ) : (
          <LedgerRows items={data.sessionLedger} timezone={tz} />
        )}
      </Card>

      {/* プレイヤーの過去のポイント付与履歴 */}
      <Card className="border-[color:var(--line)]">
        <h2 className="mb-3 text-[16px] font-bold text-[color:var(--ink-1)]">このプレイヤーの過去のポイント付与履歴</h2>
        {!data?.playerPointHistory || data.playerPointHistory.length === 0 ? (
          <p className="text-[13px] text-[color:var(--ink-4)]">過去のポイント付与履歴はありません。</p>
        ) : (
          <LedgerRows items={data.playerPointHistory} history timezone={tz} />
        )}
      </Card>

      <ConfirmModal
        open={endOpen}
        onClose={() => {
          if (!isPending) setEndOpen(false);
        }}
        onConfirm={forceEnd}
        title="セッションを強制終了しますか？"
        description="強制終了は取り消せません。稼働時間と休憩時間は現在時刻で確定します。"
        confirmLabel={isPending ? "終了中..." : "強制終了"}
        confirmVariant="danger"
      />
    </PageContainer>
  );
}
