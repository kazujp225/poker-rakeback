export type GrantLink = "matched" | "other" | "unlinked"

export function classifySessionGrant(input: {
  note: string | null | undefined
  relatedRuleId: string | null | undefined
  rulePromotionId: string | null | undefined
  targetPromotionId: string
  targetApplicationIds: ReadonlySet<string>
  applicationIdFromNote: string | null
}): GrantLink {
  if (input.applicationIdFromNote) {
    return input.targetApplicationIds.has(input.applicationIdFromNote) ? "matched" : "other"
  }
  if (input.relatedRuleId) {
    if (!input.rulePromotionId) return "unlinked"
    return input.rulePromotionId === input.targetPromotionId ? "matched" : "other"
  }
  return "unlinked"
}

export type RemovalGrant = {
  id: string
  status: string
  pointsDelta: number
  link: GrantLink
}

/** 表示中の1行（稼働×特典）を外すときの台帳操作。特典が分からない付与は、稼働全体を取り消すときだけ戻す。 */
export function planPromoRowRemoval(input: {
  pinnedApplicationId: string | null
  matchingApplicationIds: string[]
  remainingApplicationIds: string[]
  grants: RemovalGrant[]
}): {
  voidSession: boolean
  rejectIds: string[]
  reverseIds: string[]
  pendingPoints: number
  confirmedPoints: number
  unlinkedKeptPoints: number
} {
  const voidSession = input.matchingApplicationIds.some((id) => id === input.pinnedApplicationId)
    || input.remainingApplicationIds.length === 0
  const affects = (grant: RemovalGrant) => voidSession || grant.link === "matched"
  const rejectIds: string[] = []
  const reverseIds: string[] = []
  let pendingPoints = 0
  let confirmedPoints = 0
  let unlinkedKeptPoints = 0
  for (const grant of input.grants) {
    const confirmed = grant.status === "approved" || grant.status === "applied"
    if (!affects(grant)) {
      if (grant.link === "unlinked" && confirmed) unlinkedKeptPoints += grant.pointsDelta
      continue
    }
    if (grant.status === "pending") {
      rejectIds.push(grant.id)
      pendingPoints += grant.pointsDelta
    } else if (confirmed) {
      reverseIds.push(grant.id)
      confirmedPoints += grant.pointsDelta
    }
  }
  return { voidSession, rejectIds, reverseIds, pendingPoints, confirmedPoints, unlinkedKeptPoints }
}
