/**
 * コンテンツ（プロモ／広告）の対象店舗判定を1箇所に集約する。
 *
 * (targetAllRooms=false, targetRoomIds=[]) は「対象店舗なし」と解釈する。
 * ポイント付与側が既にこの解釈なので、店舗一覧側だけが「同一国の全店舗」と
 * 真逆に読んでいた（一覧に出るのに加点されない）。
 */
export type ContentScope = {
  targetAllRooms: boolean;
  targetRoomIds: string[];
};

export function contentAppliesToRoom(
  content: ContentScope | null | undefined,
  roomId: string,
): boolean {
  if (!content) return false;
  if (content.targetAllRooms) return true;
  return (
    Array.isArray(content.targetRoomIds) && content.targetRoomIds.includes(roomId)
  );
}

/**
 * Prisma の where 断片。上と同じ意味を DB 側でも表す。
 *
 * 全店舗対象プロモは「同一国の店舗」までが対象。国条件を落とすと
 * 別国の申込者PIIまで店舗へ返ってしまうため、呼び出し側で
 * countryId を必ず渡すこと。
 */
export function promoApplicationScopeWhere(roomId: string, countryId: string) {
  const ownRoomRelation = {
    OR: [
      { shopApprovals: { some: { roomId } } },
      { player: { is: { sessions: { some: { roomId } } } } },
    ],
  };

  return {
    OR: [
      {
        countryId,
        promotion: { is: { targetAllRooms: true } },
        AND: [ownRoomRelation],
      },
      {
        promotion: { is: { targetAllRooms: false, targetRoomIds: { has: roomId } } },
      },
    ],
  };
}

/** ContentItem 自体のスコープ条件（国の概念を持たない）。 */
export function contentScopeWhere(roomId: string) {
  return {
    OR: [
      { targetAllRooms: true },
      { targetAllRooms: false, targetRoomIds: { has: roomId } },
    ],
  };
}

/** 作成・更新時に (false, []) を作らせない。 */
export function isEmptyContentScope(content: ContentScope): boolean {
  return !content.targetAllRooms && content.targetRoomIds.length === 0;
}
