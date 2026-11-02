"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Input, FieldLabel, FormRow } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { StatusTag } from "@/components/ui/status-tag";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatJst , withJstLabel } from "@/lib/time/format";
import { fetchJson } from "@/lib/api/fetch-json";
import { LoadErrorBanner } from "@/components/ui/load-error-banner";
import { createManagedPlayer } from "@/lib/actions/admin-players";

type PlayerRow = {
  id: string;
  screenName: string;
  realNameAlpha: string;
  email: string | null;
  accountType: string;
  status: string;
  registrationStage: string;
  usedStores: string[];
  balance: number;
  exchangeHistoryCount: number;
  promoHistoryCount: number;
  lastActiveAt: string | null;
  createdAt: string;
};

type PlayerListResponse = { players?: PlayerRow[]; total?: number; nextCursor?: string | null };

const EMPTY_CREATE_FORM = {
  accountType: "self" as "self" | "managed",
  password: "",
  screenName: "",
  realNameAlpha: "",
  email: "",
  phone: "",
  dateOfBirth: "",
};

export default function AdminPlayersPage() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState(EMPTY_CREATE_FORM);
  const [showPassword, setShowPassword] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, startCreate] = useTransition();
  // 入力そのままで叩くと1文字ごとにリクエストが飛ぶため、確定値を別に持つ。
  const [appliedKeyword, setAppliedKeyword] = useState("");
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [total, setTotal] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  // 検索語を変えた後に古い検索の応答が届いても一覧を混ぜないための世代番号。
  const requestGeneration = useRef(0);

  // 検索はサーバー側で行う。APIは既定50件しか返さないため、
  // 受け取った1ページ目だけをクライアントで絞り込むと
  // 51人目以降が検索しても永久にヒットしない（静かな欠落）。
  const fetchData = useCallback(() => {
    const generation = ++requestGeneration.current;
    setLoading(true);
    setLoadError(null);
    setLoadMoreError(null);
    const query = appliedKeyword ? `?q=${encodeURIComponent(appliedKeyword)}` : "";
    fetchJson<PlayerListResponse>(`/api/players/list${query}`)
      .then((data) => {
        if (generation !== requestGeneration.current) return;
        setPlayers(data?.players ?? []);
        setTotal(data?.total ?? 0);
        setNextCursor(data?.nextCursor ?? null);
      })
      .catch((error: unknown) => {
        if (generation !== requestGeneration.current) return;
        setLoadError(error instanceof Error ? error.message : "読み込みに失敗しました");
      })
      .finally(() => {
        if (generation === requestGeneration.current) setLoading(false);
      });
  }, [appliedKeyword]);

  // 51人目以降は「さらに読み込む」で次のページを足していく。
  const loadMore = useCallback(() => {
    if (!nextCursor || loadingMore) return;
    const generation = requestGeneration.current;
    setLoadingMore(true);
    setLoadMoreError(null);
    const params = new URLSearchParams({ cursor: nextCursor });
    if (appliedKeyword) params.set("q", appliedKeyword);
    fetchJson<PlayerListResponse>(`/api/players/list?${params.toString()}`)
      .then((data) => {
        if (generation !== requestGeneration.current) return;
        const more = data?.players ?? [];
        setPlayers((current) => {
          const seen = new Set(current.map((p) => p.id));
          return [...current, ...more.filter((p) => !seen.has(p.id))];
        });
        setTotal(data?.total ?? 0);
        setNextCursor(data?.nextCursor ?? null);
      })
      .catch((error: unknown) => {
        if (generation !== requestGeneration.current) return;
        setLoadMoreError(error instanceof Error ? error.message : "読み込みに失敗しました");
      })
      .finally(() => {
        if (generation === requestGeneration.current) setLoadingMore(false);
      });
  }, [appliedKeyword, loadingMore, nextCursor]);

  useEffect(() => { fetchData(); }, [fetchData]);

  useEffect(() => {
    const timer = window.setTimeout(() => setAppliedKeyword(q.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [q]);

  const openCreate = () => {
    setShowPassword(false);
    setCreateForm(EMPTY_CREATE_FORM);
    setCreateError(null);
    setCreateOpen(true);
  };

  const handleCreate = () => {
    setCreateError(null);
    startCreate(async () => {
      try {
        const res = await createManagedPlayer({
          accountType: createForm.accountType,
          password: createForm.accountType === "self" ? createForm.password : undefined,
          screenName: createForm.screenName,
          realNameAlpha: createForm.realNameAlpha,
          email: createForm.email,
          phone: createForm.phone,
          dateOfBirth: createForm.dateOfBirth,
        });
        if (res.success) {
          setCreateForm(EMPTY_CREATE_FORM);
          setCreateOpen(false);
          // 作成したプレイヤーの詳細ページへ遷移する。
          router.push(`/admin/players/${res.data.playerId}`);
        } else {
          setCreateError(res.error);
        }
      } catch {
        setCreateError("プレイヤーの作成に失敗しました。再度お試しください。");
      }
    });
  };

  return (
    <PageContainer>
      <PageHeader
        title="プレイヤー管理"
        description="全プレイヤー横断で検索・詳細を閲覧します"
        actions={
          <div className="flex w-full flex-col gap-2 md:w-auto md:flex-row md:items-center">
            <div className="w-full md:w-80">
              <Input
                placeholder="スクリーンネーム・本名・メールで検索"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <Button onClick={openCreate} className="whitespace-nowrap">
              ＋ プレイヤー作成
            </Button>
          </div>
        }
      />

      {loadError && (
        <LoadErrorBanner message={loadError} onRetry={fetchData} disabled={loading} />
      )}

      {!loading && !loadError && (
        <p className="mb-3 text-[12px] text-[color:var(--ink-4)]">
          {appliedKeyword
            ? `「${appliedKeyword}」に一致: ${total}件`
            : `全${total}件`}
          {nextCursor && (
            <span className="ml-2 text-[color:var(--tone-warning-ink)]">
              {`（${players.length}件を表示中。残りは一覧の下の「さらに読み込む」で表示できます）`}
            </span>
          )}
        </p>
      )}

      {loading ? (
        <p className="text-[13px] text-[color:var(--ink-4)] py-8 text-center">読み込み中...</p>
      ) : (
        <DataTable paginated stickyActions>
          <THead>
            <TR>
              <TH>名前</TH>
              <TH>メールアドレス</TH>
              <TH>利用店舗</TH>
              <TH className="text-right">保有ポイント</TH>
              <TH>交換履歴</TH>
              <TH>プロモ参加履歴</TH>
              <TH>最終利用日</TH>
              <TH className="text-right">操作</TH>
            </TR>
          </THead>
          <TBody>
            {players.length === 0 && <EmptyRow colSpan={8}>該当プレイヤーがいません</EmptyRow>}
            {players.map((p) => (
              <TR key={p.id}>
                <TD>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[color:var(--ink-1)]">
                      {p.realNameAlpha || p.screenName}
                    </span>
                    {p.accountType === "managed" && (
                      <StatusTag tone="info">代行</StatusTag>
                    )}
                  </div>
                  <div className="text-[11px] text-[color:var(--ink-4)]">{p.screenName}</div>
                </TD>
                <TD className="text-[12px]">{p.email ?? "-"}</TD>
                <TD>
                  {p.usedStores.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {p.usedStores.map((store) => (
                        <StatusTag key={store} tone="neutral">{store}</StatusTag>
                      ))}
                    </div>
                  ) : (
                    <span className="text-[color:var(--ink-4)]">-</span>
                  )}
                </TD>
                <TD className="text-right font-bold tabular-nums text-[color:var(--ink-1)]">
                  {p.balance.toLocaleString()}pt
                </TD>
                <TD className="tabular-nums">{`${p.exchangeHistoryCount}件`}</TD>
                <TD className="tabular-nums">{`${p.promoHistoryCount}件`}</TD>
                <TD className="text-[12px]">{withJstLabel(formatJst(p.lastActiveAt ?? undefined))}</TD>
                <TD className="text-right">
                  <Link
                    href={`/admin/players/${p.id}`}
                    className="text-[color:var(--info-ink)] text-[13px] font-bold hover:underline"
                  >
                    詳細 →
                  </Link>
                </TD>
              </TR>
            ))}
          </TBody>
        </DataTable>
      )}

      {!loading && !loadError && nextCursor && (
        <div className="mt-4 flex flex-col items-center gap-2">
          {loadMoreError && (
            <LoadErrorBanner message={loadMoreError} onRetry={loadMore} disabled={loadingMore} />
          )}
          <Button variant="ghost" onClick={loadMore} disabled={loadingMore}>
            {loadingMore
              ? "読み込み中..."
              : `さらに読み込む（残り${Math.max(total - players.length, 0)}件）`}
          </Button>
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => { if (!isCreating) { setCreateOpen(false); setCreateForm(EMPTY_CREATE_FORM); } }}
        title="プレイヤーアカウントを作成"
        footer={
          <>
            <Button variant="ghost" onClick={() => { setCreateOpen(false); setCreateForm(EMPTY_CREATE_FORM); }} disabled={isCreating}>
              キャンセル
            </Button>
            <Button onClick={handleCreate} disabled={isCreating}>
              {isCreating ? "作成中..." : "作成する"}
            </Button>
          </>
        }
      >
        <p className="mb-3 text-[12px] text-[color:var(--ink-4)]">
          {createForm.accountType === "self"
            ? "メールアドレスと初期パスワードで本人がログインできます。初期パスワードは作成後に再表示されません。"
            : "本人のログインを必要としない代行型プレイヤーを作成します。メール・生年月日は任意です。"}
        </p>
        <fieldset disabled={isCreating}>
        <FormRow>
          <label htmlFor="create-player-type">アカウントの種類</label>
          <select id="create-player-type" className="w-full rounded border border-[color:var(--border)] bg-[color:var(--surface-2)] p-3" value={createForm.accountType}
            onChange={(e) => setCreateForm((f) => ({ ...f, accountType: e.target.value as "self" | "managed", password: "" }))}>
            <option value="self">本人がログインする</option>
            <option value="managed">管理者が代行する（ログインなし）</option>
          </select>
        </FormRow>
        {createError && (
          <div className="mb-3 rounded-md bg-[color:var(--tone-danger-bg)] px-3 py-2 text-[12px] text-[color:var(--tone-danger-ink)]">
            {createError}
          </div>
        )}
        <FormRow>
          <FieldLabel required>スクリーンネーム</FieldLabel>
          <Input
            value={createForm.screenName}
            onChange={(e) => setCreateForm((f) => ({ ...f, screenName: e.target.value }))}
            placeholder="表示名（2〜30文字）"
          />
        </FormRow>
        <FormRow>
          <FieldLabel>本名（英字・パスポート表記）</FieldLabel>
          <Input
            value={createForm.realNameAlpha}
            onChange={(e) => setCreateForm((f) => ({ ...f, realNameAlpha: e.target.value }))}
            placeholder="TARO YAMADA"
          />
        </FormRow>
        <FormRow>
          <FieldLabel required={createForm.accountType === "self"}>メールアドレス{createForm.accountType === "managed" ? "（任意）" : ""}</FieldLabel>
          <Input
            type="email"
            value={createForm.email}
            onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))}
            placeholder={createForm.accountType === "self" ? "player@example.com" : "未入力可"}
            autoComplete="off"
          />
        </FormRow>
        {createForm.accountType === "self" && (
          <FormRow>
            <label htmlFor="create-player-password">初期パスワード（必須・6文字以上）</label>
            <div className="flex items-center gap-2">
              <Input id="create-player-password" type={showPassword ? "text" : "password"} autoComplete="new-password" minLength={6} maxLength={72}
                value={createForm.password} onChange={(e) => setCreateForm((f) => ({ ...f, password: e.target.value }))} />
              <Button type="button" variant="ghost" className="shrink-0" aria-controls="create-player-password" aria-pressed={showPassword}
                onClick={() => setShowPassword((current) => !current)}>
                {showPassword ? "非表示" : "表示"}
              </Button>
            </div>
          </FormRow>
        )}
        <FormRow>
          <FieldLabel>電話番号（任意）</FieldLabel>
          <Input
            value={createForm.phone}
            onChange={(e) => setCreateForm((f) => ({ ...f, phone: e.target.value }))}
            placeholder="未入力可"
          />
        </FormRow>
        <FormRow>
          <FieldLabel>生年月日（任意）</FieldLabel>
          <Input
            type="date"
            value={createForm.dateOfBirth}
            onChange={(e) => setCreateForm((f) => ({ ...f, dateOfBirth: e.target.value }))}
          />
        </FormRow>
        </fieldset>
      </Modal>
    </PageContainer>
  );
}
