"use client";

import { useState, useEffect } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { INK, PINK, BORDER, inputCls } from "@/lib/theme";
import { toast } from "@/components/ui/toaster";
import { zCardNumber } from "@/lib/validations/common";
import { getPlayerCardForRoom } from "@/lib/mock-store/selectors";

export function PlayerCardsCard({
  playerId,
  approvedRooms,
  onRegister,
}: {
  playerId: string;
  approvedRooms: Array<{ id: string; name: string }>;
  onRegister: (roomId: string, cardNumber: string) => void;
}) {
  const canRegister = approvedRooms.length > 0;

  const statusBadge = canRegister
    ? { text: "登録可", bg: PINK, fg: "#fff" }
    : { text: "STEP 2 承認後に利用可", bg: "#22262E", fg: "#999" };

  return (
    <div
      className="rounded-[6px] border px-6 py-6 mb-6"
      style={{ borderColor: BORDER, background: "transparent" }}
    >
      <div className="flex items-center justify-between mb-1">
        <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>STEP 3</p>
        <span
          className="inline-block rounded-full px-3 py-0.5 text-[10px] font-black tracking-[0.18em]"
          style={{ background: statusBadge.bg, color: statusBadge.fg }}
        >
          {statusBadge.text}
        </span>
      </div>
      <h3 className="text-[18px] font-bold mb-1">プレイヤーズカード番号</h3>
      <p className="text-[13px] opacity-50 mb-4">承認された店舗ごとにカード番号を登録</p>

      {!canRegister ? (
        <div
          className="rounded-[3px] border px-4 py-3"
          style={{ borderColor: BORDER + "30", background: "transparent" }}
        >
          <p className="text-[13px]">まだ承認された店舗がありません。プロモ申込の承認が完了するとこの項目が有効になります。</p>
        </div>
      ) : (
        <div className="space-y-3">
          {approvedRooms.map((room) => (
            <PlayerCardRow
              key={room.id}
              room={room}
              playerId={playerId}
              onRegister={onRegister}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function PlayerCardRow({
  room,
  playerId,
  onRegister,
}: {
  room: { id: string; name: string };
  playerId: string;
  onRegister: (roomId: string, cardNumber: string) => void;
}) {
  const { state } = useMockStore();
  const existing = getPlayerCardForRoom(state, playerId, room.id);
  const [cardNumber, setCardNumber] = useState(existing?.cardNumber ?? "");

  useEffect(() => {
    setCardNumber(existing?.cardNumber ?? "");
  }, [existing?.cardNumber]);

  return (
    <div
      className="rounded-[3px] border px-4 py-4"
      style={{ borderColor: BORDER + "30", background: "transparent" }}
    >
      <div className="flex items-center justify-between mb-3">
        <span className="text-[14px] font-bold">{room.name}</span>
        {existing && (
          <span
            className="inline-block rounded-full px-3 py-0.5 text-[10px] font-black tracking-[0.18em]"
            style={{ background: "#e6f9ec", color: "#00772f" }}
          >
            登録済
          </span>
        )}
      </div>
      <div className="flex gap-2">
        <input
          placeholder="12345678"
          className={inputCls}
          style={{ borderColor: BORDER, background: "transparent", color: INK }}
          value={cardNumber}
          onChange={(e) => setCardNumber(e.target.value)}
        />
        <button
          className="shrink-0 rounded-full border-2 px-5 py-3 text-[13px] font-bold transition-opacity hover:opacity-80 disabled:opacity-40"
          style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
          onClick={() => {
            const parsed = zCardNumber.safeParse(cardNumber);
            if (!parsed.success) {
              toast(parsed.error.issues[0]?.message ?? "カード番号が不正です", "danger");
              return;
            }
            onRegister(room.id, parsed.data);
          }}
          disabled={cardNumber.trim().length === 0 || cardNumber.trim() === existing?.cardNumber}
        >
          保存
        </button>
      </div>
    </div>
  );
}
