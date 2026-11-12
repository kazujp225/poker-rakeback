import { NextResponse } from "next/server";
import { authenticateCommunityApi } from "./api-auth";
import { consumeCommunityApiRateLimit, type CommunityRateLimitState } from "./rate-limit";

/**
 * コミュニティ連携APIの共通処理。認証 → 回数制限 → 本処理の順に通す。
 * 応答はすべて JSON・キャッシュ不可。想定外の例外は詳細を外へ出さず、ログにだけ残す。
 */

export type CommunityApiErrorCode =
  | "not_configured"
  | "unauthorized"
  | "rate_limited"
  | "invalid_request"
  | "invalid_code"
  | "community_user_already_linked"
  | "member_already_linked"
  | "link_not_found"
  | "member_inactive"
  | "internal_error";

const ERROR_STATUS: Record<CommunityApiErrorCode, number> = {
  not_configured: 503,
  unauthorized: 401,
  rate_limited: 429,
  invalid_request: 400,
  invalid_code: 404,
  community_user_already_linked: 409,
  member_already_linked: 409,
  link_not_found: 404,
  member_inactive: 403,
  internal_error: 500,
};

const ERROR_MESSAGE: Record<CommunityApiErrorCode, string> = {
  not_configured: "連携APIは現在利用できません",
  unauthorized: "APIキーが正しくありません",
  rate_limited: "利用回数の上限を超えました。しばらく待ってからもう一度お試しください",
  invalid_request: "リクエストの内容が正しくありません",
  invalid_code: "確認コードが正しくないか、有効期限が切れています",
  community_user_already_linked: "このコミュニティ会員はすでに連携済みです",
  member_already_linked: "この会員はすでに別のコミュニティ会員と連携済みです",
  link_not_found: "連携が見つかりません",
  member_inactive: "この会員は現在利用できません",
  internal_error: "処理に失敗しました",
};

const BASE_HEADERS = { "Cache-Control": "private, no-store" };

function rateLimitHeaders(state: CommunityRateLimitState | null): Record<string, string> {
  if (!state) return {};
  return {
    "X-RateLimit-Limit": String(state.limit),
    "X-RateLimit-Remaining": String(state.remaining),
  };
}

export class CommunityApiError extends Error {
  constructor(readonly code: CommunityApiErrorCode) {
    super(code);
    this.name = "CommunityApiError";
  }
}

function errorResponse(
  code: CommunityApiErrorCode,
  extraHeaders: Record<string, string> = {},
): NextResponse {
  return NextResponse.json(
    { error: code, message: ERROR_MESSAGE[code] },
    { status: ERROR_STATUS[code], headers: { ...BASE_HEADERS, ...extraHeaders } },
  );
}

/**
 * handler は成功時の本文（オブジェクト）か、本文なしの null を返す。
 * 業務エラーは CommunityApiError を投げる。
 */
export async function handleCommunityApi(
  scope: string,
  request: Request,
  handler: () => Promise<{ status?: number; body: Record<string, unknown> | null }>,
): Promise<NextResponse> {
  let rateLimit: CommunityRateLimitState | null = null;
  try {
    const auth = authenticateCommunityApi(request.headers);
    if (!auth.ok) {
      return errorResponse(
        auth.reason,
        auth.reason === "unauthorized" ? { "WWW-Authenticate": "Bearer" } : {},
      );
    }

    rateLimit = await consumeCommunityApiRateLimit(auth.keyHash);
    if (!rateLimit.allowed) {
      return errorResponse("rate_limited", {
        ...rateLimitHeaders(rateLimit),
        "Retry-After": String(rateLimit.retryAfterSeconds),
      });
    }

    const result = await handler();
    const headers = { ...BASE_HEADERS, ...rateLimitHeaders(rateLimit) };
    if (result.body === null) {
      return new NextResponse(null, { status: result.status ?? 204, headers });
    }
    return NextResponse.json(result.body, { status: result.status ?? 200, headers });
  } catch (error) {
    if (error instanceof CommunityApiError) {
      return errorResponse(error.code, rateLimitHeaders(rateLimit));
    }
    console.error(`[${scope}]`, error);
    return errorResponse("internal_error", rateLimitHeaders(rateLimit));
  }
}

/** JSON本文をオブジェクトとして読む。大きすぎる本文・JSON以外は invalid_request。 */
export async function readCommunityJsonBody(request: Request): Promise<Record<string, unknown>> {
  let text: string;
  try {
    text = await request.text();
  } catch {
    throw new CommunityApiError("invalid_request");
  }
  if (text.length > 2048) throw new CommunityApiError("invalid_request");
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // 下で invalid_request にまとめる
  }
  throw new CommunityApiError("invalid_request");
}
