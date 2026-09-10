"use server";

import { db } from "@/lib/db";
import { requireAdmin, requirePlayer } from "@/lib/auth/require-role";
import { reviewKyc, KycAlreadyReviewedError, KycImageCleanupError } from "@/lib/kyc/review";

export type KycRecord = {
  id: string;
  playerId: string;
  passportImageKey: string | null;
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
    dateOfBirth: Date | string | null;
  };
};

function toRecord(row: {
  id: string;
  playerId: string;
  passportImageKey: string | null;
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
    dateOfBirth: Date | string | null;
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
    player: row.player,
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
    await reviewKyc({ kycId, status: "approved", reviewerId: user.id });
    return { success: true };
  } catch (error) {
    if (error instanceof KycAlreadyReviewedError || error instanceof KycImageCleanupError) {
      return { success: false, error: error.message };
    }
    console.error("[kyc.approveKyc]", { actorId: user.id, kycId, error });
    return { success: false, error: "承認処理に失敗しました" };
  }
}

export async function rejectKyc(
  kycId: string,
  reason?: string
): Promise<{ success: boolean; error?: string }> {
  const user = await requireAdmin();
  try {
    await reviewKyc({ kycId, status: "rejected", reviewerId: user.id, reason });
    return { success: true };
  } catch (error) {
    if (error instanceof KycAlreadyReviewedError || error instanceof KycImageCleanupError) {
      return { success: false, error: error.message };
    }
    console.error("[kyc.rejectKyc]", { actorId: user.id, kycId, error });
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
