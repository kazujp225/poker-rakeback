"use client";

import { useCallback, useEffect, useState } from "react";
import { getPlayerAdminNote, savePlayerAdminNote } from "@/lib/actions/admin-player-notes";
import { PLAYER_ADMIN_NOTE_MAX_LENGTH } from "@/lib/player-admin-note";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { SectionHeader } from "@/components/ui/page";
import { Textarea } from "@/components/ui/input";
import { formatJst } from "@/lib/time/format";

// 管理者がプレイヤーごとに自由に書き込めるメモ。プレイヤー本人・店舗には表示されない。
export function AdminPlayerNote({ playerId }: { playerId: string }) {
  const [saved, setSaved] = useState<{ note: string; updatedAt: string | null; updatedByName: string | null } | null>(null);
  const [draft, setDraft] = useState("");
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const result = await getPlayerAdminNote(playerId);
      if (!result.success) { setLoadError(result.error); return; }
      setSaved(result.data);
      setDraft(result.data.note);
    } catch {
      setLoadError("メモを読み込めませんでした");
    }
  }, [playerId]);

  useEffect(() => { void load(); }, [load]);

  const dirty = saved !== null && draft !== saved.note;
  const tooLong = draft.length > PLAYER_ADMIN_NOTE_MAX_LENGTH;

  async function save() {
    if (!saved || saving || !dirty || tooLong) return;
    setSaving(true); setMessage(null);
    try {
      const result = await savePlayerAdminNote({ playerId, note: draft, expectedUpdatedAt: saved.updatedAt });
      if (!result.success) { setMessage({ tone: "error", text: result.error }); return; }
      setSaved(result.data);
      setDraft(result.data.note);
      setMessage({ tone: "ok", text: "メモを保存しました" });
    } catch {
      setMessage({ tone: "error", text: "保存結果を確認できませんでした。最新の内容を読み込んで確認してください" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="mb-6">
      <SectionHeader
        title="管理者メモ"
        description="管理者だけが見られるメモです。プレイヤー本人や店舗には表示されません。"
      />
      {loadError ? (
        <div role="alert" className="text-[13px] font-bold text-[color:var(--tone-danger-ink)]">
          <p>{loadError}</p>
          <Button type="button" variant="ghost" className="mt-2" onClick={() => void load()}>再読み込み</Button>
        </div>
      ) : saved === null ? (
        <p className="text-[13px] text-[color:var(--ink-4)]">読み込み中...</p>
      ) : (
        <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <label htmlFor={`admin-player-note-${playerId}`} className="sr-only">管理者メモ</label>
          <Textarea
            id={`admin-player-note-${playerId}`}
            rows={6}
            value={draft}
            disabled={saving}
            onChange={(event) => { setDraft(event.target.value); setMessage(null); }}
            placeholder="例：本人から電話あり。次回渡航は12月予定。"
            aria-describedby={`admin-player-note-${playerId}-meta`}
          />
          <div id={`admin-player-note-${playerId}-meta`} className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[color:var(--ink-4)]">
            <span>
              {saved.updatedAt
                ? `最終更新：${formatJst(saved.updatedAt)}${saved.updatedByName ? `（${saved.updatedByName}）` : ""}`
                : "まだメモはありません"}
            </span>
            <span className={tooLong ? "font-bold text-[color:var(--tone-danger-ink)]" : undefined}>
              {draft.length.toLocaleString()} / {PLAYER_ADMIN_NOTE_MAX_LENGTH.toLocaleString()}文字
            </span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={!dirty || tooLong || saving}>
              {saving ? "保存中..." : "メモを保存"}
            </Button>
            {dirty && !saving && (
              <Button type="button" variant="ghost" onClick={() => { setDraft(saved.note); setMessage(null); }}>
                変更を取り消す
              </Button>
            )}
            {dirty && !saving && <span className="text-[12px] font-bold text-[color:var(--accent-ink)]">未保存の変更があります</span>}
            {message && (
              <span role={message.tone === "error" ? "alert" : "status"} className={`text-[12px] font-bold ${message.tone === "error" ? "text-[color:var(--tone-danger-ink)]" : "text-[color:var(--ink-2)]"}`}>
                {message.text}
              </span>
            )}
          </div>
          {message?.tone === "error" && (
            <Button type="button" variant="ghost" className="mt-2" onClick={() => { setMessage(null); void load(); }}>
              最新の内容を読み込む（入力中の内容は消えます）
            </Button>
          )}
        </form>
      )}
    </Card>
  );
}
