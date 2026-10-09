import { headers } from "next/headers";
import { db } from "@/lib/db";
import { KEY_CONSENT_ITEMS, TERMS_VERSION } from "@/lib/terms/banana-point";

/**
 * 同意の場面。
 * - signup: 会員登録時（重要事項6項目）
 * - promo_application_key: 現行版の重要事項に未同意の会員の、特典申し込み時（重要事項6項目）
 * - promo_application: 特典申し込み時（規約・特典条件への同意1項目）
 * - point_request: ポイント利用（交換）の申請時（交換条件・キャンセル規定への同意1項目）
 */
export type ConsentContext = "signup" | "promo_application_key" | "promo_application" | "point_request";

const KEY_CONTEXTS: ConsentContext[] = ["signup", "promo_application_key"];

export type ConsentItem = { key: string; text: string };

/** フォームで送られてきた同意キー（JSON 配列）を読む。読めなければ空。 */
export function parseConsentKeys(value: unknown): string[] {
  if (typeof value !== "string") return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((key): key is string => typeof key === "string").slice(0, 20) : [];
  } catch {
    return [];
  }
}

/** 送られてきた同意キーが重要事項6項目をすべて含むか */
export function hasAllKeyItems(keys: readonly string[] | null | undefined): boolean {
  if (!keys) return false;
  return KEY_CONSENT_ITEMS.every((item) => keys.includes(item.key));
}

export function keyConsentItems(): ConsentItem[] {
  return KEY_CONSENT_ITEMS.map(({ key, text }) => ({ key, text }));
}

/** 現行版の利用規約の重要事項に、この会員がすでに同意しているか */
export async function hasCurrentKeyConsent(playerId: string): Promise<boolean> {
  try {
    const found = await db.termsConsent.findFirst({
      where: { playerId, termsVersion: TERMS_VERSION, context: { in: KEY_CONTEXTS } },
      select: { id: true },
    });
    return Boolean(found);
  } catch (error) {
    // 本番DBに表がまだ無いときも申し込みを止めない（重要事項の同意をもう一度求めるだけ）。
    console.error("[terms-consent] lookup failed", error instanceof Error ? error.message : error);
    return false;
  }
}

async function requestMeta() {
  try {
    const list = await headers();
    const forwarded = list.get("x-forwarded-for")?.split(",")[0]?.trim();
    return {
      ipAddress: (forwarded || list.get("x-real-ip") || "").slice(0, 100) || null,
      userAgent: (list.get("user-agent") ?? "").slice(0, 500) || null,
    };
  } catch {
    return { ipAddress: null, userAgent: null };
  }
}

/**
 * 同意を記録する。記録に失敗しても登録・申し込み自体は止めない（ログに残す）。
 * 本番DBへ terms_consents を適用する前でもサービスが止まらないようにするため。
 */
export async function recordTermsConsent(input: {
  playerId: string;
  context: ConsentContext;
  items: ConsentItem[];
  promotionId?: string | null;
  promoApplicationId?: string | null;
  pointPurchaseId?: string | null;
  conditionsSnapshot?: string | null;
}): Promise<boolean> {
  try {
    const meta = await requestMeta();
    await db.termsConsent.create({
      data: {
        playerId: input.playerId,
        termsVersion: TERMS_VERSION,
        context: input.context,
        agreedItems: input.items,
        promotionId: input.promotionId ?? null,
        promoApplicationId: input.promoApplicationId ?? null,
        pointPurchaseId: input.pointPurchaseId ?? null,
        conditionsSnapshot: input.conditionsSnapshot?.slice(0, 5000) ?? null,
        ...meta,
      },
    });
    return true;
  } catch (error) {
    console.error("[terms-consent] record failed", input.context, error instanceof Error ? error.message : error);
    return false;
  }
}
