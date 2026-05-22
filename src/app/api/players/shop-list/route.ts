import { NextResponse } from "next/server";
import { requireShopStaff } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

export async function GET() {
  try {
    const user = await requireShopStaff();
    const roomId = user.scopeId;

    // Find players related to this shop via shop approvals or sessions
    const [approvals, sessionPlayers] = await Promise.all([
      db.shopApproval.findMany({
        where: { roomId },
        include: {
          promoApplication: {
            select: { playerId: true },
          },
        },
      }),
      db.session.findMany({
        where: { roomId },
        select: { playerId: true },
        distinct: ["playerId"],
      }),
    ]);

    const playerIds = new Set<string>();
    for (const sa of approvals) playerIds.add(sa.promoApplication.playerId);
    for (const s of sessionPlayers) playerIds.add(s.playerId);

    if (playerIds.size === 0) {
      return NextResponse.json({ players: [] });
    }

    const players = await db.player.findMany({
      where: { id: { in: [...playerIds] } },
      select: {
        id: true,
        email: true,
        realNameAlpha: true,
        screenName: true,
        status: true,
        registrationStage: true,
        lastActiveAt: true,
      },
    });

    return NextResponse.json({
      players: players.map((p) => ({
        ...p,
        lastActiveAt: p.lastActiveAt?.toISOString() ?? null,
      })),
    });
  } catch {
    return NextResponse.json({ players: [] });
  }
}
