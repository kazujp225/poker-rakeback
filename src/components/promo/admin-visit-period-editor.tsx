"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Input } from "@/components/ui/input";
import {
  updatePromoApplicationVisitPeriod,
  type NewlyCoveredSession,
} from "@/lib/actions/promo-application-period";
import { formatStoreDateTimeYmd } from "@/lib/time/store-time";

/**
 * 管理者が特典申込の訪問期間を変更するボタンとダイアログ。
 * 開始日を過去にずらすと、その日に始めた終了済みの稼働が稼働レポートの対象になる。
 * ポイントは自動では付け直さないので、対象になった稼働を一覧で示し、再計算の手順を案内する。
 */
export function AdminVisitPeriodEditor({
  applicationId,
  visitStartDate,
  visitEndDate,
  onSaved,
}: {
  applicationId: string;
  visitStartDate: string;
  visitEndDate: string;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState(visitStartDate);
  const [end, setEnd] = useState(visitEndDate);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [covered, setCovered] = useState<NewlyCoveredSession[] | null>(null);

  function show() {
    setStart(visitStartDate);
    setEnd(visitEndDate);
    setReason("");
    setError(null);
    setCovered(null);
    setOpen(true);
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const result = await updatePromoApplicationVisitPeriod({
        applicationId,
        visitStartDate: start,
        visitEndDate: end,
        expectedStartDate: visitStartDate,
        expectedEndDate: visitEndDate,
        reason,
      });
      if (!result.success) {
        setError(result.error);
        return;
      }
      setCovered(result.data.newlyCoveredSessions);
      onSaved();
    } catch {
      setError("訪問期間を変更できませんでした。画面を読み込み直して確認してください");
    } finally {
      setSaving(false);
    }
  }

  const done = covered !== null;

  return (
    <>
      <Button size="sm" variant="ghost" onClick={show}>期間を変更</Button>
      <Modal
        open={open}
        onClose={() => { if (!saving) setOpen(false); }}
        title="訪問期間を変更"
        footer={done ? (
          <Button onClick={() => setOpen(false)}>閉じる</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={saving}>キャンセル</Button>
            <Button onClick={() => void save()} disabled={saving || !reason.trim() || !start || !end}>
              {saving ? "変更中..." : "変更する"}
            </Button>
          </>
        )}
      >
        {done ? (
          <div className="space-y-3 text-[13px]">
            <p className="font-bold">{`訪問期間を ${start} 〜 ${end} に変更しました。`}</p>
            {covered.length === 0 ? (
              <p className="text-[color:var(--ink-3)]">新たに対象になった終了済みの稼働はありません。</p>
            ) : (
              <>
                <p>新たに対象になった稼働です。稼働レポートには反映されます。特典ポイントを付けるには、下の「稼働セッション」で該当の稼働の「編集」を開き、「保存（再計算）」を押してください。</p>
                <ul className="space-y-1 text-[12px] tabular-nums">
                  {covered.map((session) => (
                    <li key={session.id}>
                      {`${session.roomName}：${formatStoreDateTimeYmd(session.startedAt, session.roomTimezone)} 〜 ${formatStoreDateTimeYmd(session.endedAt, session.roomTimezone)}（店舗の現地時刻）`}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        ) : (
          <fieldset disabled={saving}>
            <p className="mb-3 text-[12px] text-[color:var(--ink-3)]">
              訪問期間は訪問国の日付です。稼働レポートとポイントは、店舗の現地時刻で稼働を始めた日がこの期間に入る稼働が対象になります。過去の日付も指定できます。
            </p>
            {error && (
              <p role="alert" className="mb-3 rounded-[6px] border px-3 py-2 text-[12px] font-bold text-[color:var(--tone-danger-ink)]" style={{ borderColor: "var(--tone-danger-ink)" }}>
                {error}
              </p>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormRow>
                <FieldLabel required>開始日</FieldLabel>
                <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
              </FormRow>
              <FormRow>
                <FieldLabel required>終了日</FieldLabel>
                <Input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
              </FormRow>
            </div>
            <FormRow>
              <FieldLabel required>変更理由</FieldLabel>
              <Input value={reason} maxLength={500} placeholder="例: 11/01 深夜から稼働していたため" onChange={(e) => setReason(e.target.value)} />
            </FormRow>
          </fieldset>
        )}
      </Modal>
    </>
  );
}
