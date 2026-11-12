import { db } from "@/lib/db";

/** 1つのAPIキーにつき、1分あたりの上限。 */
export const COMMUNITY_API_RATE_LIMIT = 60;
export const COMMUNITY_API_RATE_WINDOW_SECONDS = 60;

export type CommunityRateLimitState = {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
};

/**
 * 利用回数を1つ進め、上限内かを返す。
 * 複数インスタンスでも数え漏れないよう、判定と加算を1文のUPSERTで行う。時刻はDBの時計を使う。
 */
export async function consumeCommunityApiRateLimit(
  keyHash: string,
): Promise<CommunityRateLimitState> {
  const rows = await db.$queryRaw<Array<{ requestCount: number; elapsedSeconds: number }>>`
    INSERT INTO "community_api_rate_limits" AS current
      ("keyHash", "windowStartedAt", "requestCount", "updatedAt")
    VALUES (
      ${keyHash},
      (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'),
      1,
      (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
    )
    ON CONFLICT ("keyHash") DO UPDATE SET
      "requestCount" = CASE
        WHEN current."windowStartedAt" <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - make_interval(secs => ${COMMUNITY_API_RATE_WINDOW_SECONDS})
          THEN 1
        ELSE LEAST(current."requestCount" + 1, ${COMMUNITY_API_RATE_LIMIT + 1})
      END,
      "windowStartedAt" = CASE
        WHEN current."windowStartedAt" <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - make_interval(secs => ${COMMUNITY_API_RATE_WINDOW_SECONDS})
          THEN (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
        ELSE current."windowStartedAt"
      END,
      "updatedAt" = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
    RETURNING
      "requestCount",
      EXTRACT(EPOCH FROM ((CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - "windowStartedAt"))::float8 AS "elapsedSeconds"
  `;
  const row = rows[0];
  const requestCount = Number(row?.requestCount ?? COMMUNITY_API_RATE_LIMIT + 1);
  const elapsed = Number(row?.elapsedSeconds ?? 0);
  return {
    allowed: requestCount <= COMMUNITY_API_RATE_LIMIT,
    limit: COMMUNITY_API_RATE_LIMIT,
    remaining: Math.max(0, COMMUNITY_API_RATE_LIMIT - requestCount),
    retryAfterSeconds: Math.max(
      1,
      Math.min(COMMUNITY_API_RATE_WINDOW_SECONDS, Math.ceil(COMMUNITY_API_RATE_WINDOW_SECONDS - elapsed)),
    ),
  };
}
