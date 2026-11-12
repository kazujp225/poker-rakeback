import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import {
  LINK_CODE_TTL_MS,
  generateLinkCode,
  hashLinkCode,
  normalizeLinkCode,
} from "./link-code";

/**
 * コミュニティ会員との紐づけ。
 * "use server" の外に置くのは、playerId / communityUserId を引数に取る処理を
 * Server Action として公開しないため。呼び出し側で認可済みであること。
 */

const CODE_ISSUE_WINDOW_MS = 60 * 60 * 1000;
const CODE_ISSUE_LIMIT_PER_WINDOW = 10;
const CODE_ISSUE_ATTEMPTS = 3;
const COMMUNITY_USER_ID_PATTERN = /^[A-Za-z0-9_.:-]{1,128}$/;

export type CommunityLinkStatus = {
  memberNumber: string;
  linked: boolean;
  linkedAt: string | null;
};

export type LinkedMember = {
  playerId: string;
  memberNumber: string;
  displayName: string;
  linkedAt: Date;
};

export type RedeemFailure =
  | "invalid_code"
  | "community_user_already_linked"
  | "member_already_linked";

export type RedeemResult =
  | { ok: true; member: LinkedMember }
  | { ok: false; reason: RedeemFailure };

export type ResolveResult =
  | { ok: true; member: LinkedMember }
  | { ok: false; reason: "link_not_found" | "member_inactive" };

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === "P2002";
}

/** コミュニティ側の会員IDとして受け付ける形式。英数字と一部記号、128文字まで。 */
export function parseCommunityUserId(value: unknown): string | null {
  return typeof value === "string" && COMMUNITY_USER_ID_PATTERN.test(value) ? value : null;
}

export async function getCommunityLinkStatus(playerId: string): Promise<CommunityLinkStatus | null> {
  const player = await db.player.findUnique({
    where: { id: playerId },
    select: {
      memberNumber: true,
      communityLinks: {
        where: { activePlayerId: playerId },
        select: { linkedAt: true },
        take: 1,
      },
    },
  });
  if (!player) return null;
  const link = player.communityLinks[0];
  return {
    memberNumber: player.memberNumber,
    linked: Boolean(link),
    linkedAt: link ? link.linkedAt.toISOString() : null,
  };
}

/**
 * 確認コードを発行する。前のコードは上書きで無効になる。
 * 生のコードは戻り値でしか渡さず、DBにはハッシュだけを残す。
 */
export async function issueCommunityLinkCode(
  playerId: string,
): Promise<{ code: string; expiresAt: Date }> {
  for (let attempt = 0; attempt < CODE_ISSUE_ATTEMPTS; attempt += 1) {
    const code = generateLinkCode();
    const codeHash = hashLinkCode(code);
    try {
      const expiresAt = await db.$transaction(async (tx) => {
        // 同じ会員の同時発行を直列化する。回数の数え漏れと、コードの取り違えを防ぐ。
        const players = await tx.$queryRaw<Array<{ status: string }>>`
          SELECT "status" FROM "players" WHERE "id" = ${playerId} FOR UPDATE
        `;
        if (players[0]?.status !== "active") {
          throw new AppError("プレイヤー情報を確認できません");
        }
        const activeLink = await tx.communityLink.findUnique({
          where: { activePlayerId: playerId },
          select: { id: true },
        });
        if (activeLink) {
          throw new AppError("すでにコミュニティと連携済みです");
        }

        const now = new Date();
        const current = await tx.communityLinkCode.findUnique({
          where: { playerId },
          select: { windowStartedAt: true, issueCount: true },
        });
        const windowExpired =
          !current || now.getTime() - current.windowStartedAt.getTime() >= CODE_ISSUE_WINDOW_MS;
        const issueCount = windowExpired ? 1 : current.issueCount + 1;
        if (issueCount > CODE_ISSUE_LIMIT_PER_WINDOW) {
          throw new AppError(
            "確認コードの発行回数が多すぎます。しばらく待ってからもう一度お試しください",
          );
        }
        const windowStartedAt = windowExpired ? now : current.windowStartedAt;
        const expiresAt = new Date(now.getTime() + LINK_CODE_TTL_MS);
        await tx.communityLinkCode.upsert({
          where: { playerId },
          create: { playerId, codeHash, expiresAt, windowStartedAt, issueCount },
          update: { codeHash, expiresAt, windowStartedAt, issueCount },
        });
        return expiresAt;
      });
      return { code, expiresAt };
    } catch (error) {
      // 別の会員の有効なコードと偶然同じになった場合だけ、引き直す。
      if (!isUniqueViolation(error)) throw error;
    }
  }
  throw new AppError("確認コードを発行できませんでした。もう一度お試しください");
}

/**
 * コミュニティ側から届いた確認コードで紐づける。コードは1回で使い切る。
 * 形式違い・期限切れ・使用済み・存在しないコードは区別せず invalid_code で返し、
 * どのコードが有効かを外から探れないようにする。
 */
export async function redeemCommunityLinkCode(
  rawCode: unknown,
  communityUserId: string,
): Promise<RedeemResult> {
  const code = normalizeLinkCode(rawCode);
  if (!code) return { ok: false, reason: "invalid_code" };
  const codeHash = hashLinkCode(code);

  try {
    return await db.$transaction(async (tx) => {
      const now = new Date();
      const issued = await tx.communityLinkCode.findUnique({
        where: { codeHash },
        select: { playerId: true, expiresAt: true },
      });
      if (!issued || !issued.expiresAt || issued.expiresAt <= now) {
        return { ok: false, reason: "invalid_code" } as const;
      }
      const player = await tx.player.findUnique({
        where: { id: issued.playerId },
        select: { id: true, status: true, memberNumber: true, screenName: true },
      });
      if (!player || player.status !== "active") {
        return { ok: false, reason: "invalid_code" } as const;
      }

      const [communityLink, memberLink] = await Promise.all([
        tx.communityLink.findUnique({
          where: { activeCommunityUserId: communityUserId },
          select: { id: true },
        }),
        tx.communityLink.findUnique({
          where: { activePlayerId: player.id },
          select: { id: true },
        }),
      ]);
      if (communityLink) return { ok: false, reason: "community_user_already_linked" } as const;
      if (memberLink) return { ok: false, reason: "member_already_linked" } as const;

      // 同じコードの同時利用は、この更新を取れた1件だけが先へ進む。
      const consumed = await tx.communityLinkCode.updateMany({
        where: { playerId: player.id, codeHash },
        data: { codeHash: null, expiresAt: null },
      });
      if (consumed.count !== 1) return { ok: false, reason: "invalid_code" } as const;

      const link = await tx.communityLink.create({
        data: {
          playerId: player.id,
          communityUserId,
          activePlayerId: player.id,
          activeCommunityUserId: communityUserId,
          linkedAt: now,
        },
        select: { linkedAt: true },
      });
      return {
        ok: true,
        member: {
          playerId: player.id,
          memberNumber: player.memberNumber,
          displayName: player.screenName,
          linkedAt: link.linkedAt,
        },
      } as const;
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    // 事前確認をすり抜けた同時紐づけ。どちらの一意制約かで理由を分ける。
    // 制約名の入り方は接続アダプタで異なるため、meta 全体から探す。
    const target = JSON.stringify((error as { meta?: unknown }).meta ?? "");
    return {
      ok: false,
      reason: target.includes("activePlayerId")
        ? "member_already_linked"
        : "community_user_already_linked",
    };
  }
}

/** コミュニティ会員IDから、紐づいた公式サイトの会員を引く。停止・退会済みの会員は返さない。 */
export async function resolveLinkedMember(communityUserId: string): Promise<ResolveResult> {
  const link = await db.communityLink.findUnique({
    where: { activeCommunityUserId: communityUserId },
    select: {
      linkedAt: true,
      player: { select: { id: true, status: true, memberNumber: true, screenName: true } },
    },
  });
  if (!link) return { ok: false, reason: "link_not_found" };
  if (link.player.status !== "active") return { ok: false, reason: "member_inactive" };
  return {
    ok: true,
    member: {
      playerId: link.player.id,
      memberNumber: link.player.memberNumber,
      displayName: link.player.screenName,
      linkedAt: link.linkedAt,
    },
  };
}

async function closeActiveLink(
  where: { activePlayerId: string } | { activeCommunityUserId: string },
  unlinkedBy: "player" | "community",
): Promise<boolean> {
  const result = await db.communityLink.updateMany({
    where,
    data: {
      unlinkedAt: new Date(),
      unlinkedBy,
      activePlayerId: null,
      activeCommunityUserId: null,
    },
  });
  return result.count > 0;
}

/** 会員本人による解除。解除した行は履歴として残す。 */
export function unlinkCommunityByPlayer(playerId: string): Promise<boolean> {
  return closeActiveLink({ activePlayerId: playerId }, "player");
}

/** コミュニティ側からの解除（コミュニティ退会時など）。 */
export function unlinkCommunityByCommunityUser(communityUserId: string): Promise<boolean> {
  return closeActiveLink({ activeCommunityUserId: communityUserId }, "community");
}
