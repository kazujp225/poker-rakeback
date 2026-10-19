import { z } from "zod";
import { isRealIsoDate } from "./date-range";

// 認証側は小文字化して照合するため、保存前に必ず正規化する。
// 大文字混じりで作成されたアカウントは永久にログインできなくなる。
export const zEmail = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "メールは必須です")
  .email("メール形式が正しくありません");

export const zPassword = z
  .string()
  .min(6, "パスワードは6文字以上");

/** パスポート同一の英字大文字（+ スペース）を想定 */
export const zAlphaUpper = z
  .string()
  .trim()
  .min(2, "本名は2文字以上")
  .max(64, "本名は64文字以内")
  .regex(/^[A-Z ]+$/, "大文字の英字と半角スペースのみ（パスポート同一）");

export const zPassportName = z.string()
  .trim()
  .transform((value) => value.replace(/\s+/g, " ").toUpperCase())
  .pipe(z.string().min(2, "パスポート表記の本名を入力してください").max(100, "本名は100文字以内で入力してください")
    .regex(/^[A-Z][A-Z .'-]*$/, "パスポートと同じ英字の本名を入力してください"));

/** パスポート同一の生年月日 YYYY-MM-DD */
export const zDateOfBirth = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 形式で入力してください")
  .refine((v) => {
    if (!isRealIsoDate(v)) return false;
    const d = new Date(v);
    if (isNaN(d.getTime())) return false;
    const today = new Date();
    if (d > today) return false;
    let age = today.getFullYear() - d.getFullYear();
    const monthDiff = today.getMonth() - d.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < d.getDate())) {
      age--;
    }
    return age >= 18 && age <= 120;
  }, "18歳以上の有効な生年月日を入力してください");

export const zScreenName = z
  .string()
  .trim()
  .min(2, "スクリーンネームは2文字以上")
  .max(30, "スクリーンネームは30文字以内");

export const zCardNumber = z
  .string()
  .trim()
  .min(4, "カード番号は4文字以上")
  .max(32, "カード番号は32文字以内")
  .regex(/^[A-Za-z0-9-]+$/, "英数字とハイフンのみ");

export const zRateLabel = z
  .string()
  .trim()
  .min(1, "レート名は必須")
  .max(30, "レート名は30文字以内");

export const zRateAmount = z
  .number({ invalid_type_error: "数値を入力" })
  .int("整数を入力")
  .positive("0より大きい値")
  .max(10_000_000, "上限を超えています");

export const zSeatNo = z
  .number({ invalid_type_error: "数値を入力" })
  .int("整数を入力")
  .min(1, "1以上の席番号")
  .max(20, "20以下の席番号");

export const zIsoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 形式")
  .refine(isRealIsoDate, "実在しない日付です");

export type FieldErrors = Record<string, string>;

/** Zod の ZodError を {fieldName: message} へ畳み込むヘルパ */
export function flatten(err: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of err.issues) {
    const key = issue.path.join(".") || "_root";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
