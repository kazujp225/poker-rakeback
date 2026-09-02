"use client";

import { useServerAction } from "@/lib/hooks/use-server-action";
import { startSession, endSession } from "@/lib/actions/sessions";
import { toast } from "@/components/ui/toaster";
import { PINK, BORDER, INK, DARK, ACCENT } from "@/lib/theme";

interface SessionControlsProps {
  sessionId?: string;
  roomId?: string; // セッション開始時に必要
  tableId?: string; // セッション開始時に必要
  onSuccess?: () => void;
}

export function SessionControls({ sessionId, roomId, tableId, onSuccess }: SessionControlsProps) {
  const { execute: executeStart, isLoading: isStarting } = useServerAction(startSession);
  const { execute: executeEnd, isLoading: isEnding } = useServerAction(endSession);

  const handleStart = async () => {
    // レートはサーバー側でテーブルの固定レートから決定する。
    const result = await executeStart({
      roomId: roomId || "",
      tableId: tableId || "",
      seatNo: 1,
      startedAt: new Date().toISOString(),
    });

    if (result.success) {
      toast("稼働を開始しました", "success");
      onSuccess?.();
    } else {
      toast(result.error, "danger");
    }
  };

  const handleEnd = async () => {
    if (!sessionId) return;
    
    const result = await executeEnd(sessionId);
    if (result.success) {
      toast("稼働を終了しました", "success");
      onSuccess?.();
    } else {
      toast(result.error, "danger");
    }
  };

  const isLoading = isStarting || isEnding;

  if (sessionId) {
    return (
      <button
        onClick={handleEnd}
        disabled={isLoading}
        className="w-full rounded-full border px-6 py-4 text-[15px] font-bold transition-opacity hover:opacity-80 disabled:opacity-50"
        style={{ borderColor: "#c62828", background: "transparent", color: "#c62828" }}
      >
        {isEnding ? "処理中..." : "稼働を終了する"}
      </button>
    );
  }

  return (
    <button
      onClick={handleStart}
      disabled={isLoading || !roomId || !tableId}
      className="w-full rounded-full border px-6 py-4 text-[15px] font-bold transition-opacity hover:opacity-80 disabled:opacity-50"
      style={{ borderColor: BORDER, background: ACCENT, color: DARK }}
    >
      {isStarting ? "処理中..." : "稼働を開始する"}
    </button>
  );
}
