"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Input, Select } from "@/components/ui/input";
import { fetchJson } from "@/lib/api/fetch-json";
import { TERMS_PATH } from "@/lib/terms/banana-point";

type Promotion = { id: string; kind: string; title: string; targetAllRooms: boolean; targetRooms: { countryId: string }[]; requiresPassport?: boolean; requiresFlightTicket?: boolean };
type Country = { id: string; name: string; status: string };

export function AdminProxyApplication({ playerId, playerName, realName, onCreated }: {
  playerId: string; playerName: string; realName: string; onCreated: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [countries, setCountries] = useState<Country[]>([]);
  const [promotionId, setPromotionId] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const selected = promotions.find((item) => item.id === promotionId);
  const eligibleCountries = countries.filter((country) => country.status === "active" && selected && (
    selected.targetAllRooms || selected.targetRooms.some((room) => room.countryId === country.id)
  ));

  async function show() {
    setOpen(true); setError(""); setPromotionId(""); setLoading(true);
    try {
      const [items, countryData] = await Promise.all([
        fetchJson<Promotion[]>("/api/content/published"),
        fetchJson<{ countries: Country[] }>("/api/countries/list"),
      ]);
      setPromotions(items.filter((item) => item.kind === "promo"));
      setCountries(countryData.countries);
    } catch { setError("特典・国の一覧を取得できませんでした。閉じて再度お試しください。"); }
    finally { setLoading(false); }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true; setSaving(true); setError("");
    const form = new FormData(event.currentTarget);
    form.set("playerId", playerId);
    try {
      const response = await fetch("/api/promo/submit", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || "代理申請に失敗しました");
      setOpen(false); onCreated();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "代理申請に失敗しました"); }
    finally { submitting.current = false; setSaving(false); }
  }

  return <>
    <Button onClick={() => void show()}>＋ 特典を代理申請</Button>
    <Modal open={open} onClose={() => { if (!saving) setOpen(false); }} title={`${playerName} の特典を代理申請`}>
      <p className="mb-4 text-sm">提出後は承認待ちになります。本人からの依頼・同意を確認して申請してください。</p>
      {error && <p role="alert" className="mb-4 text-sm text-[color:var(--tone-danger-ink)]">{error}</p>}
      {loading ? <p>読み込み中...</p> : <form onSubmit={(event) => void submit(event)}>
        <fieldset disabled={saving}>
          <FormRow>
            <FieldLabel htmlFor="proxy-promotion" required>特典</FieldLabel>
            <Select id="proxy-promotion" name="promotionId" required value={promotionId} onChange={(event) => setPromotionId(event.target.value)}>
              <option value="">選択してください</option>
              {promotions.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
            </Select>
          </FormRow>
          {selected && <p className="mb-4 text-sm"><a className="underline" href={`/promotions/${selected.id}`} target="_blank" rel="noreferrer">特典条件を確認</a> ／ <a className="underline" href={TERMS_PATH} target="_blank" rel="noreferrer">利用規約を確認</a></p>}
          <FormRow>
            <FieldLabel htmlFor="proxy-name" required>本名（パスポート表記・英字）</FieldLabel>
            <Input id="proxy-name" name="realName" required defaultValue={realName} placeholder="TARO YAMADA" />
          </FormRow>
          <FormRow>
            <FieldLabel htmlFor="proxy-country" required>訪問国</FieldLabel>
            <Select key={promotionId} id="proxy-country" name="countryId" required defaultValue="">
              <option value="">選択してください</option>
              {eligibleCountries.map((country) => <option key={country.id} value={country.id}>{country.name}</option>)}
            </Select>
          </FormRow>
          <FormRow><FieldLabel htmlFor="proxy-start" required>訪問開始日</FieldLabel><Input id="proxy-start" name="visitStartDate" type="date" required /><p className="mt-1 text-[11px] text-[color:var(--ink-3)]">すでに代行で稼働した日も含められるよう、過去の日付も指定できます（90日前まで）。稼働は店舗の現地時刻で始めた日が対象です。</p></FormRow>
          <FormRow><FieldLabel htmlFor="proxy-end" required>訪問終了日</FieldLabel><Input id="proxy-end" name="visitEndDate" type="date" required /></FormRow>
          <FormRow><FieldLabel htmlFor="proxy-passport" required={selected?.requiresPassport !== false}>パスポート画像{selected?.requiresPassport === false ? "（任意）" : ""}</FieldLabel><Input id="proxy-passport" name="passport" type="file" accept="image/jpeg,image/png,image/webp" required={selected?.requiresPassport !== false} /></FormRow>
          <FormRow><FieldLabel htmlFor="proxy-flight" required={selected?.requiresFlightTicket !== false}>航空券画像{selected?.requiresFlightTicket === false ? "（任意）" : ""}</FieldLabel><Input id="proxy-flight" name="flight" type="file" accept="image/jpeg,image/png,image/webp" required={selected?.requiresFlightTicket !== false} /></FormRow>
          <label className="my-4 flex items-start gap-2 text-sm"><input name="proxyConfirmed" type="checkbox" value="true" required />本人から申請の依頼を受け、利用規約・特典条件への同意を確認しました。</label>
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>キャンセル</Button>
            <Button type="submit" disabled={!selected}>{saving ? "申請中..." : "承認待ちとして申請"}</Button>
          </div>
        </fieldset>
      </form>}
    </Modal>
  </>;
}
