import { CommunityApiError, handleCommunityApi } from "@/lib/community/api";
import { parseCommunityUserId, resolveLinkedMember } from "@/lib/community/link";
import { loadCommunityPoints } from "@/lib/community/points";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ communityUserId: string }> };

/** 紐づいた会員のポイント残高と獲得合計を返す。 */
export async function GET(request: Request, context: Context) {
  return handleCommunityApi("api/community/v1/links/[id]/points", request, async () => {
    const communityUserId = parseCommunityUserId((await context.params).communityUserId);
    if (!communityUserId) throw new CommunityApiError("invalid_request");

    const resolved = await resolveLinkedMember(communityUserId);
    if (!resolved.ok) throw new CommunityApiError(resolved.reason);

    const points = await loadCommunityPoints(resolved.member.playerId);
    return {
      body: {
        memberNumber: resolved.member.memberNumber,
        displayName: resolved.member.displayName,
        balance: points.balance,
        totalEarned: points.totalEarned,
        asOf: points.asOf.toISOString(),
      },
    };
  });
}
