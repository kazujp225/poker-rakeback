import { CommunityApiError, handleCommunityApi } from "@/lib/community/api";
import {
  parseCommunityUserId,
  resolveLinkedMember,
  unlinkCommunityByCommunityUser,
} from "@/lib/community/link";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ communityUserId: string }> };

/** 紐づけの状態（会員番号・表示名）を返す。 */
export async function GET(request: Request, context: Context) {
  return handleCommunityApi("api/community/v1/links/[id]", request, async () => {
    const communityUserId = parseCommunityUserId((await context.params).communityUserId);
    if (!communityUserId) throw new CommunityApiError("invalid_request");

    const resolved = await resolveLinkedMember(communityUserId);
    if (!resolved.ok) throw new CommunityApiError(resolved.reason);
    return {
      body: {
        memberNumber: resolved.member.memberNumber,
        displayName: resolved.member.displayName,
        linkedAt: resolved.member.linkedAt.toISOString(),
      },
    };
  });
}

/** コミュニティ側から紐づけを解除する。 */
export async function DELETE(request: Request, context: Context) {
  return handleCommunityApi("api/community/v1/links/[id]", request, async () => {
    const communityUserId = parseCommunityUserId((await context.params).communityUserId);
    if (!communityUserId) throw new CommunityApiError("invalid_request");

    const unlinked = await unlinkCommunityByCommunityUser(communityUserId);
    if (!unlinked) throw new CommunityApiError("link_not_found");
    return { body: null };
  });
}
