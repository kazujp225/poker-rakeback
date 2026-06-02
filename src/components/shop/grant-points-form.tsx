"use client";

import { useState } from "react";
import { useServerAction } from "@/lib/hooks/use-server-action";
import { grantPointsToPlayer } from "@/lib/actions/grant-points";
import { toast } from "@/components/ui/toaster";
import { PINK, BORDER, INK, inputCls } from "@/lib/theme";

export function GrantPointsForm() {
  const [playerId, setPlayerId] = useState("");
  const [points, setPoints] = useState("");
  const [note, setNote] = useState("");

  const { execute, isLoading } = useServerAction(grantPointsToPlayer);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!playerId || !points) return;

    const result = await execute({
      playerId,
      points: parseInt(points, 10),
      note,
    });

    if (result.success) {
      toast("ポイントの付与申請を作成しました", "success");
      // フォームをリセット
      setPlayerId("");
      setPoints("");
      setNote("");
    } else {
      toast(result.error, "danger");
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
          対象プレイヤーID <span className="text-[#c62828]">*</span>
        </label>
        <input
          type="text"
          required
          value={playerId}
          onChange={(e) => setPlayerId(e.target.value)}
          className={inputCls}
          style={{ borderColor: BORDER, background: "transparent", color: INK }}
          placeholder="pl_xxx..."
        />
      </div>

      <div>
        <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
          付与ポイント <span className="text-[#c62828]">*</span>
        </label>
        <input
          type="number"
          required
          min={1}
          value={points}
          onChange={(e) => setPoints(e.target.value)}
          className={inputCls}
          style={{ borderColor: BORDER, background: "transparent", color: INK }}
          placeholder="1000"
        />
      </div>

      <div>
        <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
          備考（任意）
        </label>
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className={inputCls}
          style={{ borderColor: BORDER, background: "transparent", color: INK }}
          placeholder="トーナメント入賞特典として"
        />
      </div>

      <button
        type="submit"
        disabled={isLoading || !playerId || !points}
        className="w-full mt-2 rounded-full border px-6 py-3 text-[14px] font-bold transition-opacity hover:opacity-80 disabled:opacity-50"
        style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
      >
        {isLoading ? "送信中..." : "ポイントを付与する"}
      </button>
    </form>
  );
}
