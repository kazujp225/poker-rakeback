"use server";

import { requirePlayer } from "@/lib/auth/require-role";
import {
  getCommunityLinkStatus,
  issueCommunityLinkCode,
  unlinkCommunityByPlayer,
  type CommunityLinkStatus,
} from "@/lib/community/link";
import { formatLinkCode } from "@/lib/community/link-code";
import { actionErrorMessage } from "@/lib/errors";
import type { ActionResult } from "./types";

/** 自分の会員番号と、コミュニティとの連携状態。 */
export async function getMyCommunityLink(): Promise<ActionResult<CommunityLinkStatus>> {
  const user = await requirePlayer();
  try {
    const status = await getCommunityLinkStatus(user.id);
    if (!status) return { success: false, error: "プレイヤー情報を確認できません" };
    return { success: true, data: status };
  } catch (error) {
    return {
      success: false,
      error: actionErrorMessage("community-link.getMyCommunityLink", error, "連携状態を取得できませんでした", { context: { playerId: user.id } }),
    };
  }
}

/** コミュニティに入力する確認コードを発行する。発行のたびに前のコードは無効になる。 */
export async function createMyCommunityLinkCode(): Promise<
  ActionResult<{ code: string; expiresAt: string }>
> {
  const user = await requirePlayer();
  try {
    const issued = await issueCommunityLinkCode(user.id);
    return {
      success: true,
      data: { code: formatLinkCode(issued.code), expiresAt: issued.expiresAt.toISOString() },
    };
  } catch (error) {
    return {
      success: false,
      error: actionErrorMessage("community-link.createMyCommunityLinkCode", error, "確認コードの発行に失敗しました", { context: { playerId: user.id } }),
    };
  }
}

/** コミュニティとの連携を解除する。 */
export async function unlinkMyCommunity(): Promise<ActionResult> {
  const user = await requirePlayer();
  try {
    const unlinked = await unlinkCommunityByPlayer(user.id);
    if (!unlinked) return { success: false, error: "連携が見つかりません" };
    return { success: true, data: undefined };
  } catch (error) {
    return {
      success: false,
      error: actionErrorMessage("community-link.unlinkMyCommunity", error, "連携の解除に失敗しました", { context: { playerId: user.id } }),
    };
  }
}
