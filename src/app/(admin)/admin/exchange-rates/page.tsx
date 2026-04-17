"use client";

import { useState } from "react";
import { nanoid } from "nanoid";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader, SectionHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Input, Select } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatJst, getCountryById } from "@/lib/mock-store/selectors";
import type { ExchangeRate } from "@/lib/mock-store/types";

export default function AdminExchangeRatesPage() {
  const { state, setState } = useMockStore();
  if (state.auth.role !== "admin") return null;
  const adminId = state.auth.adminId;

  const [addOpen, setAddOpen] = useState(false);
  const [countryId, setCountryId] = useState<string>(state.countries[0]?.id ?? "");
  const [rate, setRate] = useState<number>(1);

  const activeCountries = state.countries.filter((c) => c.status === "active");

  const currentRates = activeCountries.map((c) => {
    const latest = state.exchangeRates
      .filter((r) => r.countryId === c.id && !r.effectiveTo)
      .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1))[0];
    return { country: c, rate: latest };
  });

  function submitNewRate() {
    if (!countryId) return;
    const country = state.countries.find((c) => c.id === countryId);
    if (!country) return;
    if (!rate || rate <= 0) {
      toast("レートは正の数を入力してください", "warning");
      return;
    }
    const now = new Date().toISOString();
    const newRate: ExchangeRate = {
      id: `er-${nanoid(8)}`,
      countryId,
      currencyCode: country.currencyCode,
      pointsPerCurrencyUnit: rate,
      effectiveFrom: now,
      createdByAdminId: adminId,
      createdAt: now,
    };
    setState((prev) => ({
      ...prev,
      exchangeRates: [
        ...prev.exchangeRates.map((r) =>
          r.countryId === countryId && !r.effectiveTo
            ? { ...r, effectiveTo: now }
            : r
        ),
        newRate,
      ],
    }));
    toast("新しいレートを設定しました", "success");
    setAddOpen(false);
  }

  return (
    <PageContainer className="max-w-none px-4 md:px-6">
      <PageHeader
        title="換算レート管理"
        description="国別の地域通貨→円建てポイントの換算レートを管理します"
        actions={<Button onClick={() => setAddOpen(true)}>＋ 新規レート設定</Button>}
      />

      <SectionHeader title="現行レート" />
      <div className="grid gap-3 md:grid-cols-3 mb-8">
        {currentRates.map(({ country, rate }) => (
          <Card key={country.id}>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-[16px] font-bold text-[#323232]">{country.name}</h3>
              <StatusTag tone="info">{country.currencyCode}</StatusTag>
            </div>
            {rate ? (
              <>
                <p className="text-[24px] font-bold tabular-nums">
                  1 {country.currencyCode} = {rate.pointsPerCurrencyUnit}pt
                </p>
                <p className="text-[12px] text-[#8c8989] mt-1">
                  有効開始: {formatJst(rate.effectiveFrom)}
                </p>
              </>
            ) : (
              <p className="text-[14px] text-[#8c8989]">未設定</p>
            )}
          </Card>
        ))}
      </div>

      <SectionHeader title="レート履歴" />
      <DataTable>
        <THead>
          <TR>
            <TH>国</TH>
            <TH>通貨</TH>
            <TH className="text-right">レート</TH>
            <TH>有効開始</TH>
            <TH>有効終了</TH>
            <TH>設定者</TH>
          </TR>
        </THead>
        <TBody>
          {state.exchangeRates.length === 0 && <EmptyRow colSpan={6} />}
          {[...state.exchangeRates]
            .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1))
            .map((r) => {
              const country = getCountryById(state, r.countryId);
              return (
                <TR key={r.id}>
                  <TD>{country?.name ?? "-"}</TD>
                  <TD>{r.currencyCode}</TD>
                  <TD className="text-right tabular-nums font-bold">
                    {r.pointsPerCurrencyUnit}
                  </TD>
                  <TD className="text-[12px]">{formatJst(r.effectiveFrom)}</TD>
                  <TD className="text-[12px]">
                    {r.effectiveTo ? formatJst(r.effectiveTo) : <StatusTag tone="success">現行</StatusTag>}
                  </TD>
                  <TD className="text-[12px]">{r.createdByAdminId}</TD>
                </TR>
              );
            })}
        </TBody>
      </DataTable>

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="新しいレートを設定"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddOpen(false)}>
              キャンセル
            </Button>
            <Button onClick={submitNewRate}>設定（即時反映）</Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel required>国</FieldLabel>
          <Select value={countryId} onChange={(e) => setCountryId(e.target.value)}>
            {activeCountries.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}（{c.currencyCode}）
              </option>
            ))}
          </Select>
        </FormRow>
        <FormRow>
          <FieldLabel required>レート（1通貨 = ?pt）</FieldLabel>
          <Input
            type="number"
            step="0.01"
            min="0"
            value={rate}
            onChange={(e) => setRate(Number(e.target.value))}
          />
        </FormRow>
        <p className="text-[12px] text-[#8c8989]">
          新しいレートを設定すると、同じ国の現行レートは effective_to を現在時刻でクローズします。既存台帳は applied_exchange_rate にスナップ済なので影響しません。
        </p>
      </Modal>
    </PageContainer>
  );
}
