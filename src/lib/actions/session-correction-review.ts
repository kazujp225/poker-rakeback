"use server";

import { z } from "zod";
import { requireAdmin } from "@/lib/auth/require-role";
import { approveSessionCorrectionRequest, rejectSessionCorrectionRequest } from "@/lib/actions/sessions";
import { MAX_BULK_APPROVAL } from "@/lib/points/approval-limits";

export type SessionCorrectionDecision = "approved" | "rejected";

const inputSchema = z.object({
  requestIds: z.array(z.string().trim().min(1).max(191)).min(1).max(MAX_BULK_APPROVAL),
  decision: z.enum(["approved", "rejected"]),
});

export async function reviewSessionCorrectionRequests(requestIds: string[], decision: SessionCorrectionDecision) {
  await requireAdmin();
  const parsed = inputSchema.parse({ requestIds, decision });
  const processedIds: string[] = [];
  const failed: { id: string; error: string }[] = [];
  for (const id of new Set(parsed.requestIds)) {
    try {
      // 自動再計算できない申請も通常の承認条件を維持し、個別確認へ残す。
      const result = parsed.decision === "approved"
        ? await approveSessionCorrectionRequest(id)
        : await rejectSessionCorrectionRequest(id);
      if (result.success) processedIds.push(id);
      else failed.push({ id, error: result.error });
    } catch {
      failed.push({ id, error: "申請を処理できませんでした。一覧を再取得して確認してください" });
    }
  }
  return { processedIds, failed };
}
