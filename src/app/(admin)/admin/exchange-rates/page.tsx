"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader, SectionHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Input, Select } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatJst } from "@/lib/time/format";
import type { Country, ExchangeRate } from "@/generated/prisma/client";
import { getExchangeRates, createExchangeRate } from "@/lib/actions/exchange-rates";
import { getCountries } from "@/lib/actions/master";

// Server Action 境界で Decimal は number へ変換して返る（W-17）。
type RateWithCountry = Omit<ExchangeRate, "pointsPerCurrencyUnit"> & {
  pointsPerCurrencyUnit: number;
  country?: Country;
};

export default function AdminExchangeRatesPage() {
  const { state } = useMockStore();
  const isAdmin = state.auth.role === "admin";

  const [rates, setRates] = useState<RateWithCountry[]>([]);
  const [countries, setCountries] = useState<Country[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const loadVersion = useRef(0);

  const [addOpen, setAddOpen] = useState(false);
  const [countryId, setCountryId] = useState<string>("");
  const [rate, setRate] = useState<number>(1);

  const loadData = useCallback(async () => {
    const version = ++loadVersion.current;
    setIsLoading(true);
    setLoadError(null);
    try {
      const [rateData, countryData] = await Promise.all([
        getExchangeRates(),
        getCountries(),
      ]);
      if (version !== loadVersion.current) return;
      setRates(rateData);
      setCountries(countryData);
      setCountryId((prev) => countryData.some((country) => country.id === prev)
        ? prev : (countryData[0]?.id ?? ""));
    } catch {
      if (version === loadVersion.current) setLoadError("データの読み込みに失敗しました");
    } finally {
      if (version === loadVersion.current) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    void loadData();
    return () => { loadVersion.current += 1; };
  }, [isAdmin, loadData]);

  const activeCountries = useMemo(() => {
    return countries.filter((c) => c.status === "active");
  }, [countries]);

  const currentRates = useMemo(() => {
    return activeCountries.map((c) => {
      const latest = rates
        .filter((r) => r.countryId === c.id && !r.effectiveTo)
        .sort((a, b) => (new Date(a.effectiveFrom).getTime() < new Date(b.effectiveFrom).getTime() ? 1 : -1))[0];
      return { country: c, rate: latest };
    });
  }, [activeCountries, rates]);

  if (!isAdmin) return null;

  async function submitNewRate() {
    if (isLoading || loadError || isProcessing) return;
    if (!countryId) return;
    const country = countries.find((c) => c.id === countryId);
    if (!country) return;
    if (!rate || rate <= 0) {
      toast("レートは正の数を入力してください", "warning");
      return;
    }
    setIsProcessing(true);
    try {
      const result = await createExchangeRate({
        countryId,
        currencyCode: country.currencyCode,
        pointsPerCurrencyUnit: rate,
      });
      if (result.success) {
        toast("新しいレートを設定しました", "success");
        setAddOpen(false);
        await loadData();
      } else {
        toast(result.error || "設定に失敗しました", "danger");
      }
    } catch {
      toast("設定に失敗しました", "danger");
    } finally {
      setIsProcessing(false);
    }
  }

  return (
    <PageContainer>
      <PageHeader
        title="換算レート管理"
        description="国別の地域通貨→円建てポイントの換算レートを管理します"
        actions={<Button onClick={() => setAddOpen(true)} disabled={isLoading || !!loadError || isProcessing || activeCountries.length === 0}>＋ 新規レート設定</Button>}
      />

      <div
        role="note"
        className="mb-4 rounded-[3px] border border-[color:var(--tone-warning-line)] bg-[color:var(--tone-warning-bg)] px-4 py-3"
      >
        <p className="text-[13px] font-bold text-[color:var(--tone-warning-ink)]">
          現在の稼働ポイントの計算には、この換算レートは使われていません。
        </p>
        <p className="mt-1 text-[12px] text-[color:var(--ink-3)]">
          稼働で付くポイントは、会員限定特典ごとの付与方式（コンテンツ管理で設定）で決まります。
        </p>
      </div>

      {loadError ? (
        <Card role="alert">
          <p className="text-[14px] text-[color:var(--ink-2)]">{loadError}</p>
          <Button className="mt-3" onClick={() => void loadData()} disabled={isLoading || isProcessing}>再試行</Button>
        </Card>
      ) : (
      <>
      <SectionHeader title="現行レート" />
      {isLoading ? (
        <p className="text-[13px] text-[color:var(--ink-4)] py-8 text-center">読み込み中...</p>
      ) : activeCountries.length === 0 ? (
        <p className="text-[13px] text-[color:var(--ink-4)] py-8 text-center">有効な国がありません。国・ルーム管理で国を追加してください。</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-3 mb-8">
          {currentRates.map(({ country, rate }) => (
            <Card key={country.id}>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-[16px] font-bold text-[color:var(--ink-1)]">{country.name}</h3>
                <StatusTag tone="info">{country.currencyCode}</StatusTag>
              </div>
              {rate ? (
                <>
                  <p className="text-[24px] font-bold tabular-nums">
                    1 {country.currencyCode} = {rate.pointsPerCurrencyUnit}pt
                  </p>
                  <p className="text-[12px] text-[color:var(--ink-4)] mt-1">
                    有効開始: {formatJst(new Date(rate.effectiveFrom).toISOString())}
                  </p>
                </>
              ) : (
                <p className="text-[14px] text-[color:var(--ink-4)]">未設定</p>
              )}
            </Card>
          ))}
        </div>
      )}

      <SectionHeader title="レート履歴" />
      <DataTable paginated>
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
          {isLoading ? (
            <EmptyRow colSpan={6}>読み込み中...</EmptyRow>
          ) : rates.length === 0 ? (
            <EmptyRow colSpan={6} />
          ) : (
            [...rates]
              .sort((a, b) => (new Date(a.effectiveFrom).getTime() < new Date(b.effectiveFrom).getTime() ? 1 : -1))
              .map((r) => {
                const country = countries.find((c) => c.id === r.countryId);
                return (
                  <TR key={r.id}>
                    <TD>{country?.name ?? "-"}</TD>
                    <TD>{r.currencyCode}</TD>
                    <TD className="text-right tabular-nums font-bold">
                      {r.pointsPerCurrencyUnit}
                    </TD>
                    <TD className="text-[12px]">{formatJst(new Date(r.effectiveFrom).toISOString())}</TD>
                    <TD className="text-[12px]">
                      {r.effectiveTo ? (
                        formatJst(new Date(r.effectiveTo).toISOString())
                      ) : (
                        <StatusTag tone="success">現行</StatusTag>
                      )}
                    </TD>
                    <TD className="text-[12px]">{r.createdByAdminId}</TD>
                  </TR>
                );
              })
          )}
        </TBody>
      </DataTable>
      </>
      )}

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="新しいレートを設定"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddOpen(false)} disabled={isProcessing}>
              キャンセル
            </Button>
            <Button onClick={submitNewRate} disabled={isProcessing}>設定（即時反映）</Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel required>国</FieldLabel>
          <Select value={countryId} onChange={(e) => setCountryId(e.target.value)} disabled={isProcessing}>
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
            disabled={isProcessing}
          />
        </FormRow>
        <p className="text-[12px] text-[color:var(--ink-4)]">
          新しいレートを設定すると、同じ国の現行レートは effective_to を現在時刻でクローズします。既存台帳は applied_exchange_rate にスナップ済なので影響しません。
        </p>
      </Modal>
    </PageContainer>
  );
}
