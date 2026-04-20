"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { nanoid } from "nanoid";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FieldHelp, FieldLabel, FormRow, Input, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { toast } from "@/components/ui/toaster";
import { z } from "zod";
import {
  zRateAmount,
  zRateLabel,
  zSeatNo,
} from "@/lib/validations/common";
import {
  getActiveSessionOfPlayer,
  getApprovedRoomsForPlayer,
  getRoomsInCountry,
  getTablesInRoom,
} from "@/lib/mock-store/selectors";

const startSessionSchema = z.object({
  roomId: z.string().min(1, "ルームを選択"),
  tableId: z.string().min(1, "テーブルを選択"),
  seatNo: zSeatNo,
  rateLabel: zRateLabel,
  rateAmount: zRateAmount,
});

export default function SessionStartPage() {
  const router = useRouter();
  const { state, setState } = useMockStore();
  const { auth } = state;

  const approvedRooms = auth.role === "player" ? getApprovedRoomsForPlayer(state, auth.playerId) : [];
  const active = auth.role === "player" ? getActiveSessionOfPlayer(state, auth.playerId) : undefined;

  // 承認済の中から選択。デフォルトは最初の1つ
  const defaultCountry = approvedRooms[0]
    ? state.rooms.find((r) => r.id === approvedRooms[0].id)?.countryId ?? ""
    : "";
  const [countryId, setCountryId] = useState(defaultCountry);
  const [roomId, setRoomId] = useState(approvedRooms[0]?.id ?? "");
  const [tableId, setTableId] = useState("");
  const [seatNo, setSeatNo] = useState<number>(1);
  const [rateLabel, setRateLabel] = useState("1/2 NL");
  const [rateAmount, setRateAmount] = useState<number>(200);

  const selectableRooms = useMemo(
    () => getRoomsInCountry(state, countryId).filter((r) => approvedRooms.some((ar) => ar.id === r.id)),
    [state, countryId, approvedRooms]
  );
  const selectableTables = useMemo(() => (roomId ? getTablesInRoom(state, roomId) : []), [state, roomId]);
  const room = state.rooms.find((r) => r.id === roomId);
  const country = state.countries.find((c) => c.id === (room?.countryId ?? countryId));

  if (auth.role !== "player") {
    return <PageContainer><Card>プレイヤーとしてログインしてください。</Card></PageContainer>;
  }

  if (approvedRooms.length === 0) {
    return (
      <PageContainer>
        <PageHeader title="稼働を開始" />
        <Alert tone="warning" title="承認済みの店舗がありません">
          プロモ申込を送信し、管理者承認と店舗認証を受けてください。
        </Alert>
      </PageContainer>
    );
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (active) {
      toast("既にアクティブなセッションがあります", "danger");
      return;
    }
    const parsed = startSessionSchema.safeParse({
      roomId,
      tableId,
      seatNo,
      rateLabel,
      rateAmount,
    });
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      toast(first?.message ?? "入力内容に不備があります", "danger");
      return;
    }
    const now = new Date().toISOString();
    const sessionId = `ses-${nanoid(8)}`;
    if (auth.role !== "player") return;
    const playerId = auth.playerId;
    setState((prev) => ({
      ...prev,
      sessions: [
        ...prev.sessions,
        {
          id: sessionId,
          playerId,
          roomId,
          status: "active",
          startedAt: now,
          currentTableId: tableId,
          currentRateLabel: rateLabel,
          currentRateAmountMinor: rateAmount,
          currentCurrencyCode: country?.currencyCode,
          currentSeatNo: seatNo,
          createdAt: now,
        },
      ],
      sessionEvents: [
        ...prev.sessionEvents,
        {
          id: `se-${nanoid(8)}`,
          sessionId,
          eventType: "start",
          occurredAt: now,
          tableId,
          rateLabel,
          rateAmountMinor: rateAmount,
          currencyCode: country?.currencyCode,
          seatNo,
          performedByActorType: "player",
          performedByActorId: playerId,
        },
      ],
    }));
    toast("稼働を開始しました", "success");
    router.push("/player/session/active");
  }

  return (
    <PageContainer>
      <PageHeader title="稼働を開始" description="店舗・テーブル・レート・席を入力" />
      <Card className="max-w-[560px]">
        <form onSubmit={submit}>
          <FormRow>
            <FieldLabel required>訪問国</FieldLabel>
            <Select value={countryId} onChange={(e) => { setCountryId(e.target.value); setRoomId(""); setTableId(""); }}>
              <option value="">選択してください</option>
              {state.countries.filter((c) => c.status === "active").map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          </FormRow>
          <FormRow>
            <FieldLabel required>ポーカールーム（承認済のみ）</FieldLabel>
            <Select value={roomId} onChange={(e) => { setRoomId(e.target.value); setTableId(""); }}>
              <option value="">選択してください</option>
              {selectableRooms.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </Select>
            {selectableRooms.length === 0 && countryId && (
              <FieldHelp error>この国に承認済みの店舗がありません</FieldHelp>
            )}
          </FormRow>
          <FormRow>
            <FieldLabel required>テーブル</FieldLabel>
            <Select value={tableId} onChange={(e) => setTableId(e.target.value)} disabled={!roomId}>
              <option value="">選択してください</option>
              {selectableTables.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </Select>
          </FormRow>
          <div className="grid grid-cols-2 gap-3">
            <FormRow>
              <FieldLabel required>席番号</FieldLabel>
              <Input type="number" min={1} max={10} value={seatNo} onChange={(e) => setSeatNo(Number(e.target.value))} />
            </FormRow>
            <FormRow>
              <FieldLabel required>レート名</FieldLabel>
              <Input value={rateLabel} onChange={(e) => setRateLabel(e.target.value)} placeholder="1/2 NL" />
            </FormRow>
          </div>
          <FormRow>
            <FieldLabel required>レート基準額（{country?.currencyCode ?? "通貨"}、最小単位）</FieldLabel>
            <Input
              type="number"
              min={0}
              value={rateAmount}
              onChange={(e) => setRateAmount(Number(e.target.value))}
            />
            <FieldHelp>店舗側の集計に使われる地域通貨での時間あたりの目安額</FieldHelp>
          </FormRow>
          <Button type="submit" size="lg" fullWidth>稼働を開始する</Button>
        </form>
      </Card>
    </PageContainer>
  );
}
