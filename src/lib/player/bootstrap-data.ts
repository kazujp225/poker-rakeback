import type { getMyPlayerProfile } from "@/lib/actions/players";
import { getPointHistory, getMyUnapprovedAllocations } from "@/lib/actions/points";
import { getMyPlayerCards } from "@/lib/actions/player-cards";
import { getMyAvailabilities } from "@/lib/actions/availability";
import { getActiveSessionWithDetails, getPlayerSessionHistory } from "@/lib/actions/sessions";
import { getExchangeMenus, getMyExchangeRequests } from "@/lib/actions/exchange";
import { mapSessionToStore } from "@/lib/mock-store/session-mapper";

async function optionalData<T>(name: string, request: Promise<T>): Promise<T | null> {
  try {
    return await request;
  } catch (error) {
    // null は取得失敗。空配列で既存のストアを消さず、ほかの同期を継続する。
    console.error(`[player/bootstrap:${name}]`, error);
    return null;
  }
}

// 認証済みのプレイヤーIDを受け取り、ブラウザのServer Actionキューを使わずに取得する。
export async function loadPlayerBootstrap(playerId: string) {
  const [pointHistory, playerCards, availabilities, sessions, exchangeMenus, exchangeRequests, unapprovedAllocations] = await Promise.all([
    optionalData("points", getPointHistory(playerId)),
    optionalData("cards", getMyPlayerCards()),
    optionalData("availability", getMyAvailabilities()),
    optionalData("sessions", Promise.all([
      getActiveSessionWithDetails(playerId),
      getPlayerSessionHistory(playerId, 30),
    ]).then(([active, history]) => [
      ...(active ? [mapSessionToStore(active)] : []),
      ...history.filter((row) => row.id !== active?.id).map(mapSessionToStore),
    ])),
    optionalData("menus", getExchangeMenus()),
    optionalData("requests", getMyExchangeRequests()),
    optionalData("allocations", getMyUnapprovedAllocations()),
  ]);

  return { pointHistory, playerCards, availabilities, sessions, exchangeMenus, exchangeRequests, unapprovedAllocations };
}

export type PlayerBootstrapData = Awaited<ReturnType<typeof loadPlayerBootstrap>>;
export type PlayerProfileData = Awaited<ReturnType<typeof getMyPlayerProfile>>;
