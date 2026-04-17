"use client";

import { useState } from "react";
import { nanoid } from "nanoid";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { FieldLabel, FormRow, Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { toast } from "@/components/ui/toaster";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { getCountryById, formatJstDate } from "@/lib/mock-store/selectors";
import type { TimeSlot } from "@/lib/mock-store/types";

const SLOT_LABEL: Record<TimeSlot, string> = {
  morning: "午前",
  afternoon: "午後",
  evening: "夜間",
  night: "深夜",
};

export default function AvailabilityPage() {
  const { state, setState } = useMockStore();
  const { auth } = state;
  const [countryId, setCountryId] = useState("c-ph");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [slots, setSlots] = useState<Record<TimeSlot, boolean>>({ morning: false, afternoon: false, evening: true, night: false });

  if (auth.role !== "player") {
    return <PageContainer><Card>プレイヤーとしてログインしてください。</Card></PageContainer>;
  }
  const playerId = auth.playerId;
  const mine = state.availabilities.filter((a) => a.playerId === playerId);

  function add(e: React.FormEvent) {
    e.preventDefault();
    if (!startDate || !endDate) {
      toast("日付を入力してください", "danger");
      return;
    }
    const selected = (Object.keys(slots) as TimeSlot[]).filter((k) => slots[k]);
    if (selected.length === 0) {
      toast("時間帯を1つ以上選択してください", "danger");
      return;
    }
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      availabilities: [
        ...prev.availabilities,
        ...selected.map((slot) => ({
          id: `av-${nanoid(8)}`,
          playerId,
          countryId,
          startDate,
          endDate,
          timeSlot: slot,
          createdAt: now,
        })),
      ],
    }));
    setStartDate("");
    setEndDate("");
    toast("稼働可能日を登録しました", "success");
  }

  function remove(id: string) {
    setState((prev) => ({ ...prev, availabilities: prev.availabilities.filter((a) => a.id !== id) }));
    toast("削除しました", "info");
  }

  return (
    <PageContainer>
      <PageHeader title="稼働可能日" description="訪問予定の日程と時間帯を登録" />

      <Card className="mb-6 max-w-[640px]">
        <form onSubmit={add}>
          <FormRow>
            <FieldLabel required>訪問国</FieldLabel>
            <Select value={countryId} onChange={(e) => setCountryId(e.target.value)}>
              {state.countries.filter((c) => c.status === "active").map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          </FormRow>
          <div className="grid grid-cols-2 gap-3">
            <FormRow>
              <FieldLabel required>開始日</FieldLabel>
              <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </FormRow>
            <FormRow>
              <FieldLabel required>終了日</FieldLabel>
              <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </FormRow>
          </div>
          <FormRow>
            <FieldLabel required>時間帯（複数選択可）</FieldLabel>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(SLOT_LABEL) as TimeSlot[]).map((s) => (
                <label key={s} className={"inline-flex items-center gap-1 px-3 h-10 rounded-[8px] border cursor-pointer " + (slots[s] ? "border-[#2864f0] bg-[#e3ecfd] text-[#1e46aa] font-bold" : "border-[#d6d6d6] text-[#595959]")}>
                  <input
                    type="checkbox"
                    checked={slots[s]}
                    onChange={(e) => setSlots((prev) => ({ ...prev, [s]: e.target.checked }))}
                    className="sr-only"
                  />
                  <span>{SLOT_LABEL[s]}</span>
                </label>
              ))}
            </div>
          </FormRow>
          <Button type="submit">追加する</Button>
        </form>
      </Card>

      <DataTable>
        <THead>
          <TR>
            <TH>国</TH>
            <TH>期間</TH>
            <TH>時間帯</TH>
            <TH className="text-right">操作</TH>
          </TR>
        </THead>
        <TBody>
          {mine.length === 0 && <EmptyRow colSpan={4}>まだ登録がありません</EmptyRow>}
          {mine.map((a) => (
            <TR key={a.id}>
              <TD>{getCountryById(state, a.countryId)?.name ?? "-"}</TD>
              <TD>{formatJstDate(a.startDate)} 〜 {formatJstDate(a.endDate)}</TD>
              <TD><StatusTag tone="info">{SLOT_LABEL[a.timeSlot]}</StatusTag></TD>
              <TD className="text-right">
                <Button size="sm" variant="ghost" onClick={() => remove(a.id)}>削除</Button>
              </TD>
            </TR>
          ))}
        </TBody>
      </DataTable>
    </PageContainer>
  );
}
