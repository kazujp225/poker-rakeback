import type {
  MockState,
  Player,
  ShopApproval,
  Session,
  UnapprovedPointAllocation,
} from "./types";

export function getPlayerById(state: MockState, id: string | undefined): Player | undefined {
  if (!id) return undefined;
  return state.players.find((p) => p.id === id);
}

export function getRoomById(state: MockState, id: string | undefined) {
  if (!id) return undefined;
  return state.rooms.find((r) => r.id === id);
}

export function getCountryById(state: MockState, id: string | undefined) {
  if (!id) return undefined;
  return state.countries.find((c) => c.id === id);
}

export function getTableById(state: MockState, id: string | undefined) {
  if (!id) return undefined;
  return state.tables.find((t) => t.id === id);
}

export function getTablesInRoom(state: MockState, roomId: string) {
  return state.tables.filter((t) => t.roomId === roomId && t.status === "active").sort((a, b) => a.sortOrder - b.sortOrder);
}

export function getActiveSessionOfPlayer(state: MockState, playerId: string): Session | undefined {
  return state.sessions.find(
    (s) => s.playerId === playerId && (s.status === "active" || s.status === "on_break")
  );
}

export function getActiveSessionsInRoom(state: MockState, roomId: string): Session[] {
  return state.sessions.filter(
    (s) => s.roomId === roomId && (s.status === "active" || s.status === "on_break")
  );
}

export function getPlayerBalance(state: MockState, playerId: string): number {
  const entries = state.ledger.filter(
    (e) => e.playerId === playerId && (e.status === "applied" || e.status === "approved")
  );
  const rawNormalBalance = entries.reduce((sum, e) => sum + e.pointsDelta, 0);
  const rawPromoBalance = getUnapprovedPointsBalance(state, playerId);

  const normalBalance = Math.max(0, rawNormalBalance);
  const promoBalance = Math.max(0, rawPromoBalance + Math.min(0, rawNormalBalance));
  return Math.max(0, normalBalance + promoBalance);
}

export function getPendingPointsOfPlayer(state: MockState, playerId: string): number {
  return state.ledger
    .filter((e) => e.playerId === playerId && e.status === "pending" && e.entryType === "grant")
    .reduce((sum, e) => sum + e.pointsDelta, 0);
}

export function getApprovedRoomsForPlayer(state: MockState, playerId: string) {
  const apps = state.promoApplications.filter(
    (a) => a.playerId === playerId && a.adminStatus === "approved"
  );
  const approvedRoomIds = new Set<string>();
  for (const app of apps) {
    for (const sa of state.shopApprovals) {
      if (sa.promoApplicationId === app.id && sa.shopStatus === "approved") {
        approvedRoomIds.add(sa.roomId);
      }
    }
  }
  return state.rooms.filter((r) => approvedRoomIds.has(r.id));
}

export function getShopApprovalsForApplication(state: MockState, applicationId: string): ShopApproval[] {
  return state.shopApprovals.filter((sa) => sa.promoApplicationId === applicationId);
}

export function getShopApprovalsForRoom(state: MockState, roomId: string, status?: ShopApproval["shopStatus"]) {
  return state.shopApprovals.filter(
    (sa) => sa.roomId === roomId && (status ? sa.shopStatus === status : true)
  );
}

export function getPlayerCardForRoom(state: MockState, playerId: string, roomId: string) {
  return state.playerCards.find((pc) => pc.playerId === playerId && pc.roomId === roomId);
}

export function getSessionEvents(state: MockState, sessionId: string) {
  return state.sessionEvents
    .filter((e) => e.sessionId === sessionId)
    .sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : 1));
}

export function computePlayMinutes(state: MockState, sessionId: string): { playMinutes: number; breakMinutes: number } {
  const events = getSessionEvents(state, sessionId);
  if (events.length === 0) return { playMinutes: 0, breakMinutes: 0 };
  let playMs = 0;
  let breakMs = 0;
  let currentStart = events[0].occurredAt;
  let inBreak = false;
  for (let i = 1; i < events.length; i++) {
    const ev = events[i];
    const durMs = new Date(ev.occurredAt).getTime() - new Date(currentStart).getTime();
    if (inBreak) breakMs += durMs;
    else playMs += durMs;
    if (ev.eventType === "break") inBreak = true;
    else if (ev.eventType === "resume") inBreak = false;
    currentStart = ev.occurredAt;
  }
  // 未終了なら current までを算入
  const last = events[events.length - 1];
  if (last.eventType !== "end" && last.eventType !== "force_end") {
    const durMs = Date.now() - new Date(last.occurredAt).getTime();
    if (inBreak) breakMs += durMs;
    else playMs += durMs;
  }
  return {
    playMinutes: Math.max(0, Math.floor(playMs / 60000)),
    breakMinutes: Math.max(0, Math.floor(breakMs / 60000)),
  };
}

export function getCurrentRateForRoom(state: MockState, roomId: string) {
  const room = getRoomById(state, roomId);
  if (!room) return undefined;
  const rate = state.exchangeRates
    .filter((r) => r.countryId === room.countryId && !r.effectiveTo)
    .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1))[0];
  return rate;
}

/** プレイヤーのアクティブな未承認ポイントミッションを取得（FIFO: 作成日順） */
export function getActiveMissionsForPlayer(state: MockState, playerId: string): UnapprovedPointAllocation[] {
  return (state.unapprovedPointAllocations ?? [])
    .filter((a) => a.playerId === playerId && a.status === "active")
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
}

/** プレイヤーの未承認ポイント残高（全アクティブミッションの残りポイント合計） */
export function getUnapprovedPointsBalance(state: MockState, playerId: string): number {
  return getActiveMissionsForPlayer(state, playerId)
    .reduce((sum, a) => sum + a.remainingPoints, 0);
}

/** プレイヤーがミッション消化中かどうか */
export function isPlayerOnMission(state: MockState, playerId: string): boolean {
  return getActiveMissionsForPlayer(state, playerId).length > 0;
}

export function getRoomsInCountry(state: MockState, countryId: string) {
  return state.rooms.filter((r) => r.countryId === countryId && r.status === "active");
}

export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}:${String(m).padStart(2, "0")}`;
}

export function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function formatJst(iso: string | undefined): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "-";
  const jst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  const yyyy = jst.getUTCFullYear();
  const mm = String(jst.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(jst.getUTCDate()).padStart(2, "0");
  const hh = String(jst.getUTCHours()).padStart(2, "0");
  const min = String(jst.getUTCMinutes()).padStart(2, "0");
  return `${yyyy}/${mm}/${dd} ${hh}:${min}`;
}

export function formatJstDate(iso: string | undefined): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "-";
  const jst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  const yyyy = jst.getUTCFullYear();
  const mm = String(jst.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(jst.getUTCDate()).padStart(2, "0");
  return `${yyyy}/${mm}/${dd}`;
}
