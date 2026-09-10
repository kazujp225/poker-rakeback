import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { apiErrorResponse } from "@/lib/api/error-response";

export async function GET() {
  try {
    await requireAdmin();
  } catch (error) {
    return apiErrorResponse("api/diagnose", error, "診断情報を取得できませんでした");
  }

  let dbConnection = "FAILED";
  let adminCount = -1;
  let playerAvailabilityCount = -1;

  try {
    [adminCount, playerAvailabilityCount] = await Promise.all([
      db.admin.count(), db.playerAvailability.count(),
    ]);
    dbConnection = "SUCCESS";
  } catch {
    // 接続例外にもURLやパスワードが含まれ得るため、内容を転記しない。
    console.error("[api/diagnose] database check failed");
  }

  return NextResponse.json({
    DATABASE_URL_SET: Boolean(process.env.DATABASE_URL),
    AUTH_SECRET_SET: !!process.env.AUTH_SECRET,
    DB_CONNECTION: dbConnection,
    ADMIN_COUNT: adminCount,
    AVAILABILITY_COUNT: playerAvailabilityCount,
  }, { status: dbConnection === "SUCCESS" ? 200 : 503, headers: { "Cache-Control": "private, no-store" } });
}
