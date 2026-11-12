import { createHash, randomInt } from "node:crypto";

/**
 * 紐づけ用の確認コード。
 * 手で写すため、見間違えやすい文字（0/O、1/I/L）を除いた31文字から8文字を選ぶ。
 * 組み合わせは 31^8（約8500億）。有効10分・連携APIの回数上限と合わせ、総当たりを現実的でなくする。
 */
export const LINK_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const LINK_CODE_LENGTH = 8;
export const LINK_CODE_TTL_MS = 10 * 60 * 1000;

const LINK_CODE_PATTERN = new RegExp(`^[${LINK_CODE_ALPHABET}]{${LINK_CODE_LENGTH}}$`);

export function generateLinkCode(): string {
  let code = "";
  for (let index = 0; index < LINK_CODE_LENGTH; index += 1) {
    code += LINK_CODE_ALPHABET[randomInt(0, LINK_CODE_ALPHABET.length)];
  }
  return code;
}

/** 画面表示用。ABCD-EFGH の形にする。 */
export function formatLinkCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/**
 * 入力されたコードを正規化する。区切りのハイフン・空白と大文字小文字の違いは許す。
 * 形式が合わなければ null。
 */
export function normalizeLinkCode(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 32) return null;
  const normalized = value.replace(/[\s-]/g, "").toUpperCase();
  return LINK_CODE_PATTERN.test(normalized) ? normalized : null;
}

export function hashLinkCode(code: string): string {
  return createHash("sha256").update(`community-link-code:v1:${code}`).digest("hex");
}
