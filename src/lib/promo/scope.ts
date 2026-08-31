import { AuthError } from "@/lib/auth/require-role"

export type PromoScopeApplication = {
  countryId: string
  /** 全店舗対象プロモで、この申込が閲覧側の店舗と実際に関係を持つか。 */
  ownRoomRelated?: boolean
  promotion: {
    targetAllRooms: boolean
    targetRoomIds: string[]
  } | null
}

type PromoScopeReviewer = {
  role: string
  scopeId?: string | null
}

type PromoScopeRoom = {
  roomId: string
  countryId: string
}

export function assertPromoScope(
  reviewer: PromoScopeReviewer,
  application: PromoScopeApplication,
  room?: PromoScopeRoom,
  options?: { requireOwnRoomRelation?: boolean },
): void {
  if (reviewer.role === "admin") return

  const deny = (): never => {
    throw new AuthError("このプロモ申込を処理する権限がありません", 403)
  }

  const scopeId = reviewer.scopeId
  const activeRoom = room
  const promotion = application.promotion
  if (
    reviewer.role !== "shop_staff" ||
    !scopeId ||
    !activeRoom ||
    activeRoom.roomId !== scopeId ||
    !promotion
  ) {
    throw new AuthError("このプロモ申込を処理する権限がありません", 403)
  }
  if (promotion.targetAllRooms) {
    if (application.countryId !== activeRoom.countryId) deny()
    // 一覧のような一括開示では、同一国というだけで全店舗に見せない。
    if (options?.requireOwnRoomRelation && application.ownRoomRelated !== true) deny()
    return
  }

  if (
    !Array.isArray(promotion.targetRoomIds) ||
    promotion.targetRoomIds.length === 0 ||
    !promotion.targetRoomIds.includes(scopeId)
  ) {
    deny()
  }
}
