import { CommunityApiError, handleCommunityApi } from "@/lib/community/api";
import { parseCommunityUserId, resolveLinkedMember } from "@/lib/community/link";
import {
  COMMUNITY_HISTORY_DEFAULT_LIMIT,
  COMMUNITY_HISTORY_MAX_LIMIT,
  loadCommunityHistory,
} from "@/lib/community/points";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ communityUserId: string }> };

function parseLimit(value: string | null): number | null {
  if (value === null) return COMMUNITY_HISTORY_DEFAULT_LIMIT;
  if (!/^[1-9]\d{0,2}$/.test(value)) return null;
  const limit = Number(value);
  return limit <= COMMUNITY_HISTORY_MAX_LIMIT ? limit : null;
}

function parseCursor(value: string | null): string | null | undefined {
  if (value === null) return null;
  return /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : undefined;
}

/** 紐づいた会員の付与／利用履歴を新しい順に返す。?limit=1〜100 &cursor=前回の nextCursor */
export async function GET(request: Request, context: Context) {
  return handleCommunityApi("api/community/v1/links/[id]/history", request, async () => {
    const communityUserId = parseCommunityUserId((await context.params).communityUserId);
    const search = new URL(request.url).searchParams;
    const limit = parseLimit(search.get("limit"));
    const cursor = parseCursor(search.get("cursor"));
    if (!communityUserId || limit === null || cursor === undefined) {
      throw new CommunityApiError("invalid_request");
    }

    const resolved = await resolveLinkedMember(communityUserId);
    if (!resolved.ok) throw new CommunityApiError(resolved.reason);

    const page = await loadCommunityHistory(resolved.member.playerId, { limit, cursor });
    if (!page.ok) throw new CommunityApiError("invalid_request");
    return {
      body: {
        items: page.items.map((item) => ({
          id: item.id,
          occurredAt: item.occurredAt.toISOString(),
          type: item.type,
          points: item.points,
        })),
        nextCursor: page.nextCursor,
      },
    };
  });
}
