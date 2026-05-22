import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

export async function GET() {
  try {
    await requireAdmin();
    const rows = await db.player.findMany({
      select: {
        id: true,
        email: true,
        realNameAlpha: true,
        screenName: true,
        status: true,
        registrationStage: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({
      players: rows.map((p) => ({
        ...p,
        createdAt: p.createdAt.toISOString(),
      })),
    });
  } catch {
    return NextResponse.json({ players: [] });
  }
}
