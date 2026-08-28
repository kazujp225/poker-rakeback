"use server";

import { db } from "@/lib/db";
import { requireAdmin, requirePlayer } from "@/lib/auth/require-role";
import { toDateOnlyString } from "@/lib/date-only";

export type KycRecord = {
  id: string;
  playerId: string;
  passportImageKey: string;
  selfieImageKey: string | null;
  status: string;
  reviewedAt: string | null;
  reviewedByAdminId: string | null;
  rejectReason: string | null;
  createdAt: string;
  player: {
    screenName: string;
    realNameAlpha: string;
    email: string;
    dateOfBirth: string;
  };
};

function toRecord(row: {
  id: string;
  playerId: string;
  passportImageKey: string;
  selfieImageKey: string | null;
  status: string;
  reviewedAt: Date | null;
  reviewedByAdminId: string | null;
  rejectReason: string | null;
  createdAt: Date;
  player: {
    screenName: string;
    realNameAlpha: string;
    email: string;
    dateOfBirth: Date | null;
  };
}): KycRecord {
  return {
    id: row.id,
    playerId: row.playerId,
    passportImageKey: row.passportImageKey,
    selfieImageKey: row.selfieImageKey,
    status: row.status,
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    reviewedByAdminId: row.reviewedByAdminId,
    rejectReason: row.rejectReason,
    createdAt: row.createdAt.toISOString(),
    player: { ...row.player, dateOfBirth: toDateOnlyString(row.player.dateOfBirth) },
  };
}

export async function listKycVerifications(): Promise<KycRecord[]> {
  await requireAdmin();
  const rows = await db.kycVerification.findMany({
    include: {
      player: {
        select: {
          screenName: true,
          realNameAlpha: true,
          email: true,
          dateOfBirth: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
  return rows.map(toRecord);
}

export async function approveKyc(
  kycId: string
): Promise<{ success: boolean; error?: string }> {
  const user = await requireAdmin();
  try {
    await db.kycVerification.update({
      where: { id: kycId },
      data: {
        status: "approved",
        reviewedAt: new Date(),
        reviewedByAdminId: user.id,
      },
    });
    return { success: true };
  } catch {
    return { success: false, error: "承認処理に失敗しました" };
  }
}

export async function rejectKyc(
  kycId: string,
  reason?: string
): Promise<{ success: boolean; error?: string }> {
  const user = await requireAdmin();
  try {
    await db.kycVerification.update({
      where: { id: kycId },
      data: {
        status: "rejected",
        reviewedAt: new Date(),
        reviewedByAdminId: user.id,
        rejectReason: reason || null,
      },
    });
    return { success: true };
  } catch {
    return { success: false, error: "却下処理に失敗しました" };
  }
}

export async function getMyKycVerification(): Promise<KycRecord | null> {
  const user = await requirePlayer();
  const row = await db.kycVerification.findFirst({
    where: { playerId: user.id },
    include: {
      player: {
        select: {
          screenName: true,
          realNameAlpha: true,
          email: true,
          dateOfBirth: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
  return row ? toRecord(row) : null;
}
