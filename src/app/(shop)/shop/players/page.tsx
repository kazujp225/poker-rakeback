"use client";

import { useEffect, useMemo, useState } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { StatusTag } from "@/components/ui/status-tag";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { formatJst, formatJstDate, getRoomById } from "@/lib/mock-store/selectors";
import type { RegistrationStage, TimeSlot } from "@/lib/mock-store/types";

const stageTone: Record<RegistrationStage, "neutral" | "info" | "success" | "warning"> = {
  tier1: "neutral",
  tier2_applied: "warning",
  tier2_approved: "info",
  tier3: "success",
};

const stageLabel: Record<RegistrationStage, string> = {
  tier1: "Tier1 未申請",
  tier2_applied: "Tier2 申請中",
  tier2_approved: "Tier2 承認済",
  tier3: "Tier3 登録完了",
};

const SLOT_LABEL: Record<TimeSlot, string> = {
  morning: "午前",
  afternoon: "午後",
  evening: "夜間",
  night: "深夜",
};

type PlayerRow = {
  id: string;
  email: string;
  realNameAlpha: string;
  screenName: string;
  status: string;
  registrationStage: string;
  lastActiveAt: string | null;
};

export default function ShopPlayersPage() {
  const { state } = useMockStore();
  const [query, setQuery] = useState("");
  const [dbPlayers, setDbPlayers] = useState<PlayerRow[]>([]);
  const [availabilities, setAvailabilities] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  if (state.auth.role !== "shop_staff") return null;
  const roomId = state.auth.roomId;
  const room = getRoomById(state, roomId);
  const shopCountryId = room?.countryId;

  useEffect(() => {
    fetch("/api/players/shop-list")
      .then((res) => res.json())
      .then((data) => {
        if (data?.players) setDbPlayers(data.players);
        if (data?.availabilities) setAvailabilities(data.availabilities);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return dbPlayers;
    return dbPlayers.filter((p) =>
      [p.screenName, p.realNameAlpha, p.email].some((v) => v.toLowerCase().includes(q))
    );
  }, [dbPlayers, query]);

  return (
    <PageContainer>
      <PageHeader
        title="プレイヤー"
        description="自店舗で稼働履歴のある、または店舗認証リクエストのあるプレイヤーを表示します"
      />

      <Card className="mb-4 !p-3">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="スクリーンネーム / 実名 / メールアドレスで検索"
        />
      </Card>

      {loading ? (
        <p className="text-[13px] text-[#6B7280] py-8 text-center">読み込み中...</p>
      ) : (
        <DataTable>
          <THead>
            <TR>
              <TH>スクリーンネーム</TH>
              <TH>実名 (アルファベット)</TH>
              <TH>稼働予定</TH>
              <TH>登録ステージ</TH>
              <TH>最終活動</TH>
            </TR>
          </THead>
          <TBody>
            {filtered.length === 0 && (
              <EmptyRow colSpan={5}>該当するプレイヤーがいません</EmptyRow>
            )}
            {filtered.map((p) => {
              const avails = availabilities
                .filter((a) => a.playerId === p.id && (!shopCountryId || a.countryId === shopCountryId))
                .sort((a, b) => (a.startDate > b.startDate ? -1 : 1));
              const upcoming = avails.filter((a) => a.endDate >= new Date().toISOString().slice(0, 10));
              const stage = p.registrationStage as RegistrationStage;
              return (
                <TR key={p.id}>
                  <TD>
                    <div className="font-bold text-[#E5E7EB]">{p.screenName}</div>
                    <div className="text-[11px] text-[#6B7280]">{p.realNameAlpha}</div>
                  </TD>
                  <TD>{p.email}</TD>
                  <TD>
                    {upcoming.length === 0 ? (
                      <span className="text-[12px] text-[#6B7280]">-</span>
                    ) : (
                      <div className="space-y-1.5">
                        {upcoming.slice(0, 2).map((a) => (
                          <div key={a.id} className="text-[11px] flex items-center flex-wrap gap-1">
                            <span className="text-[#E5E7EB] shrink-0">
                              {formatJstDate(a.startDate)}〜{formatJstDate(a.endDate)}
                            </span>
                            <div className="flex flex-wrap gap-1">
                              {(a.timeSlots || []).map((slot: string) => (
                                <StatusTag key={slot} tone="info">
                                  {SLOT_LABEL[slot as TimeSlot] ?? slot}
                                </StatusTag>
                              ))}
                            </div>
                          </div>
                        ))}
                        {upcoming.length > 2 && (
                          <span className="text-[11px] text-[#6B7280] block">他{upcoming.length - 2}件</span>
                        )}
                      </div>
                    )}
                  </TD>
                  <TD>
                    <StatusTag tone={stageTone[stage] ?? "neutral"}>
                      {stageLabel[stage] ?? stage}
                    </StatusTag>
                  </TD>
                  <TD>{p.lastActiveAt ? formatJst(p.lastActiveAt) : "-"}</TD>
                </TR>
              );
            })}
          </TBody>
        </DataTable>
      )}
    </PageContainer>
  );
}
