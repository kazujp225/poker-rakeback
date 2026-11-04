import { sessionLocalDays, visitOverlapsSession } from "@/lib/promo/visit-overlap"
import { sessionCountsTowardApplication } from "@/lib/sessions/selected-promo"

export type FanoutApplication = {
  sessionId: string
  playerId: string
  playerName: string
  sessionStatus: string
  storeName: string
  timezone: string
  startedAt: Date
  endedAt: Date | null
  playMinutes: number | null
  selectedApplicationId: string | null
  roomId: string
  applicationId: string
  visitStart: string
  visitEnd: string
  promotionId: string
  promoTitle: string
  targetAllRooms: boolean
  targetRoomIds: string[]
}

export type ReportFanoutRow = {
  playerId: string
  playerName: string
  sessionId: string
  sessionStatus: string
  storeName: string
  timezone: string
  startedAt: string
  endedAt: string
  playMinutes: number | null
  selectedApplicationId: string
  matchCount: number
  promotionId: string
  promoTitle: string
  applicationId: string
}

/** レポート上で同じ稼働が2つ以上の特典に出る組み合わせ。選択済みならその申込だけを見る。 */
export function reportFanoutRows(candidates: FanoutApplication[]): ReportFanoutRow[] {
  const matching = candidates.filter((row) => {
    if (!sessionCountsTowardApplication(row.selectedApplicationId, row.applicationId)) return false
    if (!row.targetAllRooms && !row.targetRoomIds.includes(row.roomId)) return false
    const days = sessionLocalDays(row.startedAt, row.endedAt, row.timezone)
    return visitOverlapsSession(
      { visitStartDate: row.visitStart, visitEndDate: row.visitEnd },
      days,
    )
  })
  const bySession = new Map<string, FanoutApplication[]>()
  for (const row of matching) {
    const bucket = bySession.get(row.sessionId) ?? []
    bucket.push(row)
    bySession.set(row.sessionId, bucket)
  }
  const listed: ReportFanoutRow[] = []
  for (const rows of bySession.values()) {
    const promotionIds = new Set(rows.map((row) => row.promotionId))
    if (promotionIds.size < 2) continue
    for (const row of rows) {
      listed.push({
        playerId: row.playerId,
        playerName: row.playerName,
        sessionId: row.sessionId,
        sessionStatus: row.sessionStatus,
        storeName: row.storeName,
        timezone: row.timezone,
        startedAt: row.startedAt.toISOString(),
        endedAt: row.endedAt?.toISOString() ?? "",
        playMinutes: row.playMinutes,
        selectedApplicationId: row.selectedApplicationId ?? "",
        matchCount: promotionIds.size,
        promotionId: row.promotionId,
        promoTitle: row.promoTitle,
        applicationId: row.applicationId,
      })
    }
  }
  return listed
}

export type GrantFanout = {
  sessionId: string
  playerId: string
  playerName: string
  promotionId: string
  promoTitle: string
  status: string
  points: number
}

export type GrantFanoutRow = {
  sessionId: string
  playerId: string
  playerName: string
  promotionId: string
  promoTitle: string
  promotionCount: number
  pendingRows: number
  confirmedRows: number
  points: number
}

/** 1つの稼働に、別々の特典向け付与が2件以上あるもの。 */
export function grantFanoutRows(grants: GrantFanout[]): GrantFanoutRow[] {
  const bySession = new Map<string, GrantFanout[]>()
  for (const grant of grants) {
    const bucket = bySession.get(grant.sessionId) ?? []
    bucket.push(grant)
    bySession.set(grant.sessionId, bucket)
  }
  const listed: GrantFanoutRow[] = []
  for (const rows of bySession.values()) {
    const promotionIds = new Set(rows.map((row) => row.promotionId))
    if (promotionIds.size < 2) continue
    const byPromotion = new Map<string, GrantFanout[]>()
    for (const row of rows) {
      const bucket = byPromotion.get(row.promotionId) ?? []
      bucket.push(row)
      byPromotion.set(row.promotionId, bucket)
    }
    for (const group of byPromotion.values()) {
      const first = group[0]
      listed.push({
        sessionId: first.sessionId,
        playerId: first.playerId,
        playerName: first.playerName,
        promotionId: first.promotionId,
        promoTitle: first.promoTitle,
        promotionCount: promotionIds.size,
        pendingRows: group.filter((row) => row.status === "pending").length,
        confirmedRows: group.filter((row) => row.status === "approved" || row.status === "applied").length,
        points: group.reduce((sum, row) => sum + row.points, 0),
      })
    }
  }
  return listed
}
