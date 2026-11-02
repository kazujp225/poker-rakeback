"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import {
  forceEndSession,
  getAdminActiveSessions,
} from "@/lib/actions/sessions";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldHelp, FieldLabel, Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { StatusTag } from "@/components/ui/status-tag";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { toast } from "@/components/ui/toaster";
import { formatStoreDateTimeYmd } from "@/lib/time/store-time";

type ActiveSession = Awaited<ReturnType<typeof getAdminActiveSessions>>[number];

function formatElapsed(startedAt: string, now: number) {
  const elapsedMinutes = Math.max(
    0,
    Math.floor((now - new Date(startedAt).getTime()) / 60_000),
  );
  const days = Math.floor(elapsedMinutes / (24 * 60));
  const hours = Math.floor((elapsedMinutes % (24 * 60)) / 60);
  const minutes = elapsedMinutes % 60;
  return `${days > 0 ? `${days}日 ` : ""}${hours}時間${minutes}分`;
}

export default function AdminActiveSessionsPage() {
  const [sessions, setSessions] = useState<ActiveSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [now, setNow] = useState(Date.now());
  const [target, setTarget] = useState<ActiveSession | null>(null);
  const [reason, setReason] = useState("");
  const [isPending, startTransition] = useTransition();

  const loadSessions = useCallback(async () => {
    try {
      const rows = await getAdminActiveSessions();
      setSessions(rows);
    } catch {
      toast("稼働中セッションの読み込みに失敗しました", "danger");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const filteredSessions = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return sessions;
    return sessions.filter((session) =>
      [
        session.player.screenName,
        session.player.realNameAlpha,
        session.player.email,
        session.room.name,
        session.table?.name,
        session.rateLabel,
      ].some((value) => value?.toLowerCase().includes(keyword)),
    );
  }, [query, sessions]);

  function openForceEnd(session: ActiveSession) {
    setTarget(session);
    setReason("");
  }

  function closeForceEnd() {
    if (isPending) return;
    setTarget(null);
    setReason("");
  }

  function confirmForceEnd() {
    if (!target || isPending) return;
    const trimmedReason = reason.trim();
    if (trimmedReason.length < 5) {
      toast("強制終了の理由を5文字以上で入力してください", "danger");
      return;
    }

    const closingSession = target;
    startTransition(async () => {
      const result = await forceEndSession(
        closingSession.id,
        `管理者による強制終了: ${trimmedReason}`,
      );
      if (!result.success) {
        toast(result.error, "danger");
        await loadSessions();
        return;
      }

      setSessions((current) =>
        current.filter((session) => session.id !== closingSession.id),
      );
      setTarget(null);
      setReason("");
      toast(`${closingSession.player.screenName} の稼働を強制終了しました`, "success");
    });
  }

  return (
    <PageContainer>
      <PageHeader
        title="稼動の強制終了"
        description="誤って稼働中になっているプレイヤーのセッションを管理者権限で強制終了します"
        actions={
          <>
            <StatusTag tone={sessions.length > 0 ? "warning" : "success"}>
              {`稼働中・休憩中 ${sessions.length}件`}
            </StatusTag>
            <Button size="sm" variant="ghost" onClick={() => void loadSessions()} disabled={loading}>
              再読み込み
            </Button>
          </>
        }
      />

      <Alert tone="danger" title="強制終了は取り消せません">
        終了時刻は実行時刻で確定し、記録された稼働時間をもとにポイント処理が行われます。対象プレイヤーと店舗を必ず確認してください。
      </Alert>

      <div className="my-4 max-w-xl">
        <Input
          type="search"
          aria-label="稼働中セッションを検索"
          placeholder="プレイヤー名・メール・店舗・テーブルで検索"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      {loading ? (
        <p className="py-10 text-center text-[13px] text-[color:var(--ink-4)]">読み込み中...</p>
      ) : (
        <DataTable paginated stickyActions>
          <THead>
            <TR>
              <TH>プレイヤー</TH>
              <TH>店舗・テーブル</TH>
              <TH>席</TH>
              <TH>レート</TH>
              <TH>状態</TH>
              <TH>開始時刻<span className="block text-[10px] font-normal text-[var(--admin-text-muted)]">店舗の現地時刻</span></TH>
              {/* 既定の default 列だと 76px まで潰れて経過時間が3行に折り返す */}
              <TH column="datetime">経過時間</TH>
              <TH className="text-right">操作</TH>
            </TR>
          </THead>
          <TBody>
            {filteredSessions.length === 0 && (
              <EmptyRow colSpan={8}>
                {sessions.length === 0
                  ? "現在、稼働中または休憩中のセッションはありません"
                  : "検索条件に一致するセッションはありません"}
              </EmptyRow>
            )}
            {filteredSessions.map((session) => (
              <TR key={session.id}>
                <TD>
                  <div className="font-bold text-[color:var(--ink-1)]">{session.player.screenName}</div>
                  <div>{session.player.realNameAlpha || "-"}</div>
                  <div className="text-[11px] text-[color:var(--ink-4)]">{session.player.email}</div>
                </TD>
                <TD>
                  <div className="font-bold text-[color:var(--ink-1)]">{session.room.name}</div>
                  <div className="text-[11px] text-[color:var(--ink-4)]">
                    {session.table?.name ?? "テーブル未設定"}
                  </div>
                </TD>
                <TD className="font-bold tabular-nums">
                  {session.seatNo ? `#${session.seatNo}` : "-"}
                </TD>
                <TD>
                  <div className="font-bold text-[color:var(--ink-1)]">{session.rateLabel ?? "-"}</div>
                  <div className="text-[11px] text-[color:var(--ink-4)]">
                    {session.rateAmountMinor?.toLocaleString() ?? "-"} {session.currencyCode ?? ""}
                  </div>
                </TD>
                <TD>
                  <StatusTag tone={session.status === "active" ? "success" : "warning"}>
                    {session.status === "active" ? "稼働中" : "休憩中"}
                  </StatusTag>
                </TD>
                <TD className="whitespace-nowrap">{formatStoreDateTimeYmd(session.startedAt, session.roomTimezone)}</TD>
                <TD className="whitespace-nowrap font-bold tabular-nums text-[color:var(--ink-1)]">
                  {formatElapsed(session.startedAt, now)}
                </TD>
                <TD className="text-right">
                  <div className="flex items-center justify-end gap-2">
                    <Link href={`/admin/players/${session.player.id}`}>
                      <Button size="sm" variant="ghost">詳細</Button>
                    </Link>
                    <Button size="sm" variant="danger" onClick={() => openForceEnd(session)}>
                      強制終了
                    </Button>
                  </div>
                </TD>
              </TR>
            ))}
          </TBody>
        </DataTable>
      )}

      <Modal
        open={target !== null}
        onClose={closeForceEnd}
        title="セッションを強制終了"
        footer={
          <>
            <Button variant="ghost" onClick={closeForceEnd} disabled={isPending}>
              キャンセル
            </Button>
            <Button variant="danger" onClick={confirmForceEnd} disabled={isPending}>
              {isPending ? "終了処理中..." : "強制終了を実行"}
            </Button>
          </>
        }
      >
        {target && (
          <div className="space-y-4 pb-3">
            <div className="rounded-[3px] border border-[color:var(--surface-5)] p-4">
              <div className="font-bold text-[color:var(--ink-1)]">{target.player.screenName}</div>
              <div className="mt-1 text-[12px]">{target.player.realNameAlpha || "-"} / {target.player.email}</div>
              <div className="mt-3 border-t border-[color:var(--line)] pt-3 font-bold text-[color:var(--ink-1)]">
                {target.room.name} / {target.table?.name ?? "テーブル未設定"}
                {target.seatNo ? ` / 席 #${target.seatNo}` : ""}
              </div>
              <div className="mt-1 text-[12px]">
                開始 {formatStoreDateTimeYmd(target.startedAt, target.roomTimezone)}（{formatElapsed(target.startedAt, now)}経過）
              </div>
              <div className="mt-1 text-[11px] text-[color:var(--ink-4)]">時刻は店舗の現地時刻です</div>
            </div>

            <Alert tone="danger">
              この操作は取り消せません。実行時刻までの稼働時間でセッションとポイント処理が確定します。
            </Alert>

            <div>
              <FieldLabel required>強制終了の理由</FieldLabel>
              <Textarea
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="例：プレイヤーが誤って稼働を開始したため"
                maxLength={500}
                disabled={isPending}
              />
              <FieldHelp>監査ログに記録されます（5〜500文字）</FieldHelp>
            </div>
          </div>
        )}
      </Modal>
    </PageContainer>
  );
}
