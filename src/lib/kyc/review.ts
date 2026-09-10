import { db } from "@/lib/db";
import { removeStorageObjects } from "@/lib/supabase-storage";

export class KycAlreadyReviewedError extends Error {
  name = "KycAlreadyReviewedError";
  constructor() {
    super("この本人確認申請はすでに審査済みです");
  }
}

export class KycImageCleanupError extends Error {
  name = "KycImageCleanupError";
  constructor() {
    super("審査結果は保存済みですが、画像の削除を完了できませんでした。画像削除を再試行してください");
  }
}

type KycClient = {
  kycVerification: {
    findUnique: (args: unknown) => Promise<{
      status: string;
      passportImageKey: string | null;
      selfieImageKey: string | null;
    } | null>;
    updateMany: (args: unknown) => Promise<{ count: number }>;
  };
};

/**
 * KYC の審査確定。Server Action と API route で二重実装しないための共通実装。
 *
 * 無条件 update だと後勝ちが警告なく成立し、承認済みを却下へ書き換えて
 * registrationStage と矛盾した状態を作れてしまう。
 */
export async function reviewKycCore(
  client: KycClient,
  input: {
    kycId: string;
    status: "approved" | "rejected";
    reviewerId: string;
    reason?: string | null;
  },
): Promise<void> {
  const target = await client.kycVerification.findUnique({
    where: { id: input.kycId },
    select: { status: true, passportImageKey: true, selfieImageKey: true },
  });
  if (!target) throw new KycAlreadyReviewedError();

  if (target.status === "pending") {
    // 外部StorageはDBと一緒にロールバックできない。判断を永続化する前に削除しない。
    const { count } = await client.kycVerification.updateMany({
      where: { id: input.kycId, status: "pending" },
      data: {
        status: input.status,
        reviewedAt: new Date(),
        reviewedByAdminId: input.reviewerId,
        rejectReason: input.status === "rejected" ? input.reason || null : null,
      },
    });
    if (count !== 1) throw new KycAlreadyReviewedError();
  } else if (
    target.status !== input.status ||
    (!target.passportImageKey && !target.selfieImageKey)
  ) {
    throw new KycAlreadyReviewedError();
  }

  // 確定済みの行に残るkeyが再試行の根拠。再試行で判断・審査者・日時は変更しない。
  try {
    const removed = await removeStorageObjects([
      target.passportImageKey,
      target.selfieImageKey,
    ]);
    if (!removed) throw new KycImageCleanupError();
    await client.kycVerification.updateMany({
      where: {
        id: input.kycId,
        status: input.status,
        passportImageKey: target.passportImageKey,
        selfieImageKey: target.selfieImageKey,
      },
      data: { passportImageKey: null, selfieImageKey: null },
    });
  } catch (error) {
    console.error("[kyc] image cleanup failed", { kycId: input.kycId, error });
    throw new KycImageCleanupError();
  }
}

export function reviewKyc(input: {
  kycId: string;
  status: "approved" | "rejected";
  reviewerId: string;
  reason?: string | null;
}) {
  return reviewKycCore(db as unknown as KycClient, input);
}
