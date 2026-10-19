import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireRole } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { promoApplicationScopeWhere } from "@/lib/promo/shop-scope";
import {
  getSupabaseAdmin,
  isSupabaseTimeoutError,
  KYC_BUCKET,
  SUPABASE_TIMEOUT_USER_MESSAGE,
} from "@/lib/supabase-storage";
import { PROMO_APPLICATION_APPROVED_STATUSES } from "@/lib/promo/application-period";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const user = await requireRole("admin", "shop_staff");
    const applicationId = req.nextUrl.searchParams.get("applicationId");
    const type = req.nextUrl.searchParams.get("type");

    if (!applicationId || (type !== "passport" && type !== "flight")) {
      return NextResponse.json({ error: "リクエストが不正です" }, { status: 400 });
    }

    const room = user.role === "shop_staff" && user.scopeId
      ? await db.pokerRoom.findFirst({
          where: { id: user.scopeId, status: "active" },
          select: { id: true, countryId: true },
        })
      : undefined;
    if (user.role === "shop_staff" && (!user.scopeId || !room)) {
      return NextResponse.json({ error: "この書類を閲覧する権限がありません" }, { status: 403 });
    }

    const shopWhere = user.role === "shop_staff" && user.scopeId && room
      ? {
          id: applicationId,
          adminStatus: { in: PROMO_APPLICATION_APPROVED_STATUSES },
          ...promoApplicationScopeWhere(user.scopeId, room.countryId),
        }
      : undefined;

    let key: string;
    if (type === "passport") {
      const document = shopWhere
        ? await db.promoApplication.findFirst({
            where: shopWhere,
            select: { passportImageKey: true },
          })
        : await db.promoApplication.findUnique({
            where: { id: applicationId },
            select: { passportImageKey: true },
          });
      if (!document) {
        return NextResponse.json(
          { error: shopWhere ? "この書類を閲覧する権限がありません" : "申込が見つかりません" },
          { status: shopWhere ? 403 : 404 },
        );
      }
      key = document.passportImageKey;
    } else {
      const document = shopWhere
        ? await db.promoApplication.findFirst({
            where: shopWhere,
            select: { flightTicketImageKey: true },
          })
        : await db.promoApplication.findUnique({
            where: { id: applicationId },
            select: { flightTicketImageKey: true },
          });
      if (!document) {
        return NextResponse.json(
          { error: shopWhere ? "この書類を閲覧する権限がありません" : "申込が見つかりません" },
          { status: shopWhere ? 403 : 404 },
        );
      }
      key = document.flightTicketImageKey;
    }
    if (!key) return NextResponse.json({ error: "この書類は提出されていません" }, { status: 404 });
    const { data, error } = await getSupabaseAdmin()
      .storage
      .from(KYC_BUCKET)
      .createSignedUrl(key, 300);

    if (isSupabaseTimeoutError(error)) {
      return NextResponse.json(
        { error: SUPABASE_TIMEOUT_USER_MESSAGE },
        { status: 504 },
      );
    }
    if (error || !data?.signedUrl) {
      return NextResponse.json(
        { error: "書類画像の取得に失敗しました" },
        { status: 500 },
      );
    }

    return NextResponse.redirect(data.signedUrl, {
      status: 307,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    const isAuthError = error instanceof AuthError;
    const isTimeout = !isAuthError && isSupabaseTimeoutError(error);
    const status = isAuthError ? error.statusCode : isTimeout ? 504 : 500;
    return NextResponse.json(
      {
        error: isAuthError
          ? error.message
          : isTimeout
            ? SUPABASE_TIMEOUT_USER_MESSAGE
          : "書類画像の取得に失敗しました",
      },
      { status },
    );
  }
}
