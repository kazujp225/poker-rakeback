"use server";

import { z } from "zod";
import { requireAdmin } from "@/lib/auth/require-role";
import { approvePromoApplication, rejectPromoApplication } from "@/lib/actions/promo-applications";
import { MAX_BULK_APPROVAL } from "@/lib/points/approval-limits";

const schema = z.object({
  applicationIds: z.array(z.string().trim().min(1).max(191)).min(1).max(MAX_BULK_APPROVAL),
  decision: z.enum(["approved", "rejected"]),
  reason: z.string().trim().max(500).optional(),
});

export async function reviewPromoApplications(input: z.infer<typeof schema>) {
  await requireAdmin();
  const parsed = schema.parse(input);
  const processedIds: string[] = [];
  const failed: { id: string; error: string }[] = [];
  for (const id of new Set(parsed.applicationIds)) {
    try {
      const result = parsed.decision === "approved"
        ? await approvePromoApplication(id)
        : await rejectPromoApplication(id, parsed.reason);
      if (result.success) processedIds.push(id);
      else failed.push({ id, error: result.error });
    } catch {
      failed.push({ id, error: "申込を処理できませんでした。一覧を再取得してください" });
    }
  }
  return { processedIds, failed };
}
