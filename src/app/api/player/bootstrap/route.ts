import { NextRequest, NextResponse } from "next/server";
import { requirePlayer } from "@/lib/auth/require-role";
import { apiErrorResponse } from "@/lib/api/error-response";
import { loadPlayerBootstrap } from "@/lib/player/bootstrap-data";
import { loadPlayerProfile } from "@/lib/player/profile-data";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const user = await requirePlayer();
    const data = request.nextUrl.searchParams.get("section") === "profile"
      ? await loadPlayerProfile(user.id)
      : await loadPlayerBootstrap(user.id);
    return NextResponse.json(data, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return apiErrorResponse("api/player/bootstrap", error);
  }
}
