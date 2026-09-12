import { Prisma } from "@/generated/prisma/client";

/**
 * 画面に出してよい業務エラー。
 *
 * これ以外の例外（Prisma の生エラー等）はメッセージを外へ出さず、
 * サーバログにだけ残す。制約名・カラム名の露出を防ぐため。
 */
export class AppError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AppError";
  }
}

const UNIQUE_VIOLATION_MESSAGES: Array<{ match: RegExp; message: string }> = [
  { match: /one_active_session_per_player/, message: "既にアクティブなセッションがあります" },
  {
    match: /one_player_per_seat/,
    message: "この席は別のプレイヤーが使用中です。席をタップして押し忘れ報告を送ってください",
  },
  { match: /player_cards_roomId_cardNumber/, message: "このカード番号は既に登録済みです" },
  {
    match: /one_open_application_per_promotion/,
    message: "このプロモーションにはすでに申し込み済みです",
  },
  { match: /one_pending_kyc_per_player/, message: "審査中の本人確認申請があります" },
  { match: /rate_options_room_active_label/, message: "同じ名前のレートが既に存在します" },
];

function uniqueViolationMessage(error: unknown): string | null {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return null;
  if (error.code !== "P2002") return null;
  const target = Array.isArray(error.meta?.target)
    ? (error.meta?.target as string[]).join(",")
    : String(error.meta?.target ?? "");
  const hit = UNIQUE_VIOLATION_MESSAGES.find((row) => row.match.test(target));
  return hit?.message ?? "同じ内容が既に登録されています";
}

/**
 * 例外を利用者向けメッセージへ翻訳する。
 * 詳細は呼び出し側で console.error に残すこと。
 */
export function userFacingMessage(
  error: unknown,
  fallback: string,
  options?: { allowPlainError?: boolean },
): string {
  const unique = uniqueViolationMessage(error);
  if (unique) return unique;
  if (error instanceof AppError) return error.message;
  if (
    error &&
    typeof error === "object" &&
    "name" in error &&
    (error.name === "AuthError" ||
      error.name === "PromoApplicationNotFoundError" ||
      error.name === "PromoApplicationAlreadyProcessedError")
  ) {
    return error instanceof Error ? error.message : fallback;
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) return fallback;
  if (error instanceof Prisma.PrismaClientValidationError) return fallback;
  // 業務エラーを素の Error で throw している経路だけ、メッセージの表示を許す。
  // 既定では内部例外の message を画面へ出さない。
  if (
    options?.allowPlainError && error instanceof Error &&
    error.constructor === Error && !("code" in error) && error.message
  ) {
    return error.message;
  }
  return fallback;
}

/**
 * userFacingMessage で翻訳し、利用者向けメッセージにできなかった（= 想定外の）
 * 例外だけを console.error に残す。業務エラー（AppError 等）はログしない。
 */
export function actionErrorMessage(
  scope: string,
  error: unknown,
  fallback: string,
  options?: { allowPlainError?: boolean; context?: Record<string, unknown> },
): string {
  const message = userFacingMessage(error, fallback, options);
  if (message === fallback) console.error(`[${scope}]`, { ...options?.context, error });
  return message;
}
