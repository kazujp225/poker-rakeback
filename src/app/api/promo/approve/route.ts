import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireAdmin } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import {
  approvePromoApplicationCore,
  PromoApplicationAlreadyProcessedError,
  PromoApplicationNotFoundError,
} from "@/lib/promo/approve-application";

export async function POST(req: NextRequest) {
  try {
    const user = await requireAdmin();
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "applicationId is required" }, { status: 400 });
    }
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return NextResponse.json({ error: "applicationId is required" }, { status: 400 });
    }
    const applicationId = (body as Record<string, unknown>).applicationId;
    if (typeof applicationId !== "string" || applicationId.trim().length === 0) {
      return NextResponse.json({ error: "applicationId is required" }, { status: 400 });
    }

    await approvePromoApplicationCore(
      { applicationId, reviewedByAdminId: user.id },
      (operation) => db.$transaction((tx) => operation(tx)),
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof PromoApplicationNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof PromoApplicationAlreadyProcessedError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: "承認処理に失敗しました" }, { status: 500 });
  }
}
