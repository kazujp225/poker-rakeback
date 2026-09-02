"use client";

import { useState, useEffect } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { INK, PINK, BORDER, inputCls, DARK, ACCENT } from "@/lib/theme";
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

  return (
    <div
      className="rounded-[6px] border px-5 py-5 mb-6"
      style={{ borderColor: `${BORDER}66`, background: "transparent" }}
    >
      <div className="flex items-center justify-between gap-3 mb-2">
        <p className="text-[10px] font-black tracking-[0.16em]" style={{ color: PINK }}>STEP 2</p>
        <span
          className="inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold"
          style={{ borderColor: `${BORDER}99`, color: `color-mix(in srgb, var(--ink) 60%, transparent)` }}
        >
          特典利用時
        </span>
      </div>
      <h3 className="text-[15px] font-bold mb-1">利用登録（プレイヤーズカード番号）</h3>
      <p className="text-[12px] opacity-50 mb-4">
        店舗承認後、特典を利用する店舗のカード番号を登録してください。
      </p>

      {!canRegister ? (
        <div
          className="rounded-[3px] border px-3 py-2.5"
          style={{ borderColor: `${BORDER}33`, background: "transparent" }}
        >
          <p className="text-[12px] opacity-55">店舗承認後に、必要に応じて登録できます。</p>
        </div>
      ) : (
        <div className="space-y-2.5">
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
      className="rounded-[3px] border px-3 py-3"
      style={{ borderColor: `${BORDER}33`, background: "transparent" }}
    >
      <div className="flex items-center justify-between mb-2.5">
        <span className="text-[13px] font-bold">{room.name}</span>
        {existing && (
          <span
            className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold"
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
          className="shrink-0 rounded-full border px-4 py-2.5 text-[12px] font-bold transition-opacity hover:opacity-80 disabled:opacity-40"
          style={{ borderColor: BORDER, background: ACCENT, color: DARK }}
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
