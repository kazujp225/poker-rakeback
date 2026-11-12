import { createHash, timingSafeEqual } from "node:crypto";

/**
 * コミュニティ連携APIの認証。
 * コミュニティのサーバーだけが持つAPIキーを `Authorization: Bearer <key>` で受け取る。
 * キーは環境変数 COMMUNITY_API_KEYS に置く。カンマ区切りで複数置けるので、
 * 新旧のキーを同時に有効にして無停止で入れ替えられる。
 */

const MIN_API_KEY_LENGTH = 32;
const MAX_API_KEY_LENGTH = 256;

export type CommunityApiAuth =
  | { ok: true; keyHash: string }
  | { ok: false; reason: "not_configured" | "unauthorized" };

function digest(value: string): Buffer {
  return createHash("sha256").update(`community-api-key:v1:${value}`).digest();
}

/** 短すぎるキーは設定ミスとして無視する。有効なキーが1つも無ければAPIは閉じたままにする。 */
function configuredKeyDigests(raw: string | undefined): Buffer[] {
  return (raw ?? "")
    .split(",")
    .map((key) => key.trim())
    .filter((key) => key.length >= MIN_API_KEY_LENGTH && key.length <= MAX_API_KEY_LENGTH)
    .map(digest);
}

function bearerToken(header: string | null): string | null {
  const match = header ? /^Bearer ([\x21-\x7e]+)$/.exec(header) : null;
  if (!match || match[1].length > MAX_API_KEY_LENGTH) return null;
  return match[1];
}

export function authenticateCommunityApi(
  headers: Headers,
  rawKeys: string | undefined = process.env.COMMUNITY_API_KEYS,
): CommunityApiAuth {
  const accepted = configuredKeyDigests(rawKeys);
  if (accepted.length === 0) return { ok: false, reason: "not_configured" };

  const token = bearerToken(headers.get("authorization"));
  if (!token) return { ok: false, reason: "unauthorized" };

  // ハッシュ同士を固定時間で比べ、一致位置や長さを応答時間から推測させない。
  const presented = digest(token);
  let matched = false;
  for (const candidate of accepted) {
    if (timingSafeEqual(presented, candidate)) matched = true;
  }
  return matched
    ? { ok: true, keyHash: presented.toString("hex") }
    : { ok: false, reason: "unauthorized" };
}
