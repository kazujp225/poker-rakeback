import type { Session } from "./types";

type SessionSyncInput = Omit<Session, "startedAt" | "endedAt" | "createdAt" | "updatedAt"> & {
  startedAt: Date;
  endedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export function mapSessionToStore(session: SessionSyncInput): Required<Session> {
  return {
    id: session.id,
    playerId: session.playerId,
    roomId: session.roomId,
    status: session.status,
    startedAt: session.startedAt.toISOString(),
    endedAt: session.endedAt?.toISOString() ?? null,
    totalPlayMinutes: session.totalPlayMinutes ?? null,
    totalBreakMinutes: session.totalBreakMinutes ?? null,
    endedByActorType: session.endedByActorType ?? null,
    endedByActorId: session.endedByActorId ?? null,
    currentTableId: session.currentTableId ?? null,
    currentRateLabel: session.currentRateLabel ?? null,
    currentRateAmountMinor: session.currentRateAmountMinor ?? null,
    currentCurrencyCode: session.currentCurrencyCode ?? null,
    currentSeatNo: session.currentSeatNo ?? null,
    createdAt: session.createdAt.toISOString(),
    updatedAt: session.updatedAt.toISOString(),
  };
}
