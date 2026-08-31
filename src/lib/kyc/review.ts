import { db } from "@/lib/db";
import { removeStorageObjects } from "@/lib/supabase-storage";

export class KycAlreadyReviewedError extends Error {
  name = "KycAlreadyReviewedError";
  constructor() {
    super("この本人確認申請はすでに審査済みです");
  }
}

type KycClient = {
  kycVerification: {
    findUnique: (args: unknown) => Promise<{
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
    select: { passportImageKey: true, selfieImageKey: true },
  });

  const removed = await removeStorageObjects([
    target?.passportImageKey,
    target?.selfieImageKey,
  ]);
  if (!removed) throw new Error("本人確認画像の削除に失敗しました");

  const { count } = await client.kycVerification.updateMany({
    where: { id: input.kycId, status: "pending" },
    data: {
      status: input.status,
      reviewedAt: new Date(),
      reviewedByAdminId: input.reviewerId,
      // 審査が確定したら本人確認画像は保持しない（PIIの無期限保持を避ける）。
      passportImageKey: null,
      selfieImageKey: null,
      ...(input.status === "rejected" ? { rejectReason: input.reason || null } : {}),
    },
  });
  if (count !== 1) throw new KycAlreadyReviewedError();
}

export function reviewKyc(input: {
  kycId: string;
  status: "approved" | "rejected";
  reviewerId: string;
  reason?: string | null;
}) {
  return reviewKycCore(db as unknown as KycClient, input);
}
