"use client";

import { useRef, useState } from "react";
import { deductPointsFromPlayer } from "@/lib/actions/deduct-points";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FieldLabel, FormRow, Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";

export function AdminDeductPoints({ playerId, playerName, onDeducted }: { playerId: string; playerName: string; onDeducted: () => void }) {
  const [points, setPoints] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const key = useRef("");
  const inFlight = useRef(false);

  async function deduct() {
    if (inFlight.current) return;
    inFlight.current = true; setSaving(true); setMessage("");
    key.current ||= crypto.randomUUID();
    try {
      const result = await deductPointsFromPlayer({ playerId, points: Number(points), note, idempotencyKey: key.current });
      if (!result.success) { setMessage(result.error); return; }
      setMessage(`${Number(points).toLocaleString()}ptを減算しました。残高：${result.data.balanceAfter.toLocaleString()}pt`);
      setPoints(""); setNote(""); key.current = ""; setConfirm(false); onDeducted();
    } catch { setMessage("結果を確認できませんでした。入力を変えずに再試行してください。"); }
    finally { inFlight.current = false; setSaving(false); }
  }

  return <Card className="mb-8 max-w-xl">
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); setMessage(""); setConfirm(true); }}>
      {message && <p role="status" className="text-sm">{message}</p>}
      <fieldset disabled={saving || confirm} className="space-y-4">
        <FormRow><FieldLabel htmlFor="deduct-points" required>減算ポイント（pt）</FieldLabel>
          <Input id="deduct-points" type="number" min={1} max={2147483647} step={1} required value={points} onChange={(e) => { setPoints(e.target.value); key.current = ""; }} />
        </FormRow>
        <FormRow><FieldLabel htmlFor="deduct-note" required>減算理由</FieldLabel>
          <Textarea id="deduct-note" required maxLength={300} value={note} onChange={(e) => { setNote(e.target.value); key.current = ""; }} placeholder="例：誤付与分の訂正" />
        </FormRow>
        <Button type="submit">残高から減算する</Button>
      </fieldset>
    </form>
    <Modal open={confirm} onClose={() => { if (!saving) setConfirm(false); }} title="ポイント減算を確認"
      footer={<><Button variant="ghost" disabled={saving} onClick={() => setConfirm(false)}>キャンセル</Button><Button disabled={saving} onClick={() => void deduct()}>{saving ? "減算中..." : "減算を確定する"}</Button></>}>
      <p>{playerName} の残高から {Number(points).toLocaleString()}pt を減算します。</p>
      <p className="mt-3 whitespace-pre-wrap">理由：{note}</p>
      {message && <p role="alert" className="mt-3">{message}</p>}
    </Modal>
  </Card>;
}
