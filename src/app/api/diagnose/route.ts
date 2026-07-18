import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

export async function GET() {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const dbUrl = process.env.DATABASE_URL || "NOT_SET";
  // パスワードなどの秘匿情報を安全にマスクする
  const maskedDbUrl = dbUrl.replace(/:([^:@]+)@/, ":****@");

  let dbConnection = "UNKNOWN";
  let adminCount = -1;
  let playerAvailabilityCount = -1;

  try {
    const admin = await db.admin.count();
    adminCount = admin;
    dbConnection = "SUCCESS";

    const availability = await db.playerAvailability.count();
    playerAvailabilityCount = availability;
  } catch (e: any) {
    dbConnection = `FAILED: ${e.message}`;
  }

  return NextResponse.json({
    DATABASE_URL_MASKED: maskedDbUrl,
    AUTH_SECRET_SET: !!process.env.AUTH_SECRET,
    DB_CONNECTION: dbConnection,
    ADMIN_COUNT: adminCount,
    AVAILABILITY_COUNT: playerAvailabilityCount,
  });
}
