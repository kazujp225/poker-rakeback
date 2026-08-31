import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-role";
import { apiErrorResponse } from "@/lib/api/error-response";
import { reviewKyc, KycAlreadyReviewedError } from "@/lib/kyc/review";

export async function POST(req: NextRequest) {
  try {
    const user = await requireAdmin();
    const { kycId } = await req.json();
    if (!kycId) {
      return NextResponse.json({ error: "kycId is required" }, { status: 400 });
    }

    await reviewKyc({ kycId, status: "approved", reviewerId: user.id });

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof KycAlreadyReviewedError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    return apiErrorResponse("api/kyc/approve", error);
  }
}
