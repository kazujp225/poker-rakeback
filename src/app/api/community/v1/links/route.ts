import { CommunityApiError, handleCommunityApi, readCommunityJsonBody } from "@/lib/community/api";
import { parseCommunityUserId, redeemCommunityLinkCode } from "@/lib/community/link";

export const dynamic = "force-dynamic";

/**
 * 確認コードで、コミュニティ会員と公式サイトの会員を紐づける。
 * body: { code, communityUserId }
 */
export async function POST(request: Request) {
  return handleCommunityApi("api/community/v1/links", request, async () => {
    const body = await readCommunityJsonBody(request);
    const communityUserId = parseCommunityUserId(body.communityUserId);
    if (!communityUserId || typeof body.code !== "string") {
      throw new CommunityApiError("invalid_request");
    }

    const result = await redeemCommunityLinkCode(body.code, communityUserId);
    if (!result.ok) throw new CommunityApiError(result.reason);
    return {
      status: 201,
      body: {
        memberNumber: result.member.memberNumber,
        displayName: result.member.displayName,
        linkedAt: result.member.linkedAt.toISOString(),
      },
    };
  });
}
