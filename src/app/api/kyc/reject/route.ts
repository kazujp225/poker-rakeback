import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-role";
import { apiErrorResponse } from "@/lib/api/error-response";
import { reviewKyc, KycAlreadyReviewedError, KycImageCleanupError } from "@/lib/kyc/review";

export async function POST(req: NextRequest) {
  try {
    const user = await requireAdmin();
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "kycId is required" }, { status: 400 });
    }
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return NextResponse.json({ error: "kycId is required" }, { status: 400 });
    }
    const { kycId, reason } = body as Record<string, unknown>;
    if (typeof kycId !== "string" || kycId.trim().length === 0) {
      return NextResponse.json({ error: "kycId is required" }, { status: 400 });
    }

    await reviewKyc({
      kycId,
      status: "rejected",
      reviewerId: user.id,
      reason: typeof reason === "string" ? reason : undefined,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof KycImageCleanupError) {
      return NextResponse.json({ error: error.message, reviewCommitted: true }, { status: 503 });
    }
    if (error instanceof KycAlreadyReviewedError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    return apiErrorResponse("api/kyc/reject", error);
  }
}
