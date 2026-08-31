export const PROMO_APPLICATION_NOT_FOUND_ERROR = "申込が見つかりません"
export const PROMO_APPLICATION_ALREADY_PROCESSED_ERROR =
  "この申込はすでに処理されています"

export class PromoApplicationNotFoundError extends Error {
  constructor() {
    super(PROMO_APPLICATION_NOT_FOUND_ERROR)
    this.name = "PromoApplicationNotFoundError"
  }
}

export class PromoApplicationAlreadyProcessedError extends Error {
  constructor() {
    super(PROMO_APPLICATION_ALREADY_PROCESSED_ERROR)
    this.name = "PromoApplicationAlreadyProcessedError"
  }
}

type PromoApprovalTransaction = {
  promoApplication: {
    findUnique: (args: {
      where: { id: string }
      select: { playerId: true }
    }) => Promise<{ playerId: string } | null>
    updateMany: (args: {
      where: { id: string; adminStatus: "pending" }
      data: {
        adminStatus: "approved"
        adminReviewedAt: Date
        adminReviewedByAdminId: string
        adminRejectReason: null
      }
    }) => Promise<{ count: number }>
  }
  player: {
    updateMany: (args: {
      where: { id: string; registrationStage: { not: "tier3" } }
      data: { registrationStage: "tier2_approved" }
    }) => Promise<{ count: number }>
  }
}

type RunInTransaction = <T>(
  operation: (tx: PromoApprovalTransaction) => Promise<T>,
) => Promise<T>

export async function approvePromoApplicationCore(
  input: {
    applicationId: string
    reviewedByAdminId: string
    reviewedAt?: Date
  },
  runInTransaction: RunInTransaction,
): Promise<void> {
  const reviewedAt = input.reviewedAt ?? new Date()

  await runInTransaction(async (tx) => {
    const application = await tx.promoApplication.findUnique({
      where: { id: input.applicationId },
      select: { playerId: true },
    })
    if (!application) throw new PromoApplicationNotFoundError()

    const approved = await tx.promoApplication.updateMany({
      where: { id: input.applicationId, adminStatus: "pending" },
      data: {
        adminStatus: "approved",
        adminReviewedAt: reviewedAt,
        adminReviewedByAdminId: input.reviewedByAdminId,
        adminRejectReason: null,
      },
    })
    if (approved.count !== 1) {
      throw new PromoApplicationAlreadyProcessedError()
    }

    await tx.player.updateMany({
      where: { id: application.playerId, registrationStage: { not: "tier3" } },
      data: { registrationStage: "tier2_approved" },
    })
  })
}
