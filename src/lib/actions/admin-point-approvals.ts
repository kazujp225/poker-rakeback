"use server";

import { z } from "zod";
import { requireAdmin } from "@/lib/auth/require-role";
import { getAdminPointEntries, approvePoints } from "@/lib/actions/points";
import { getAdminSessionBuyins, reviewSessionBuyin } from "@/lib/actions/sessions";
import { MAX_BULK_APPROVAL } from "@/lib/points/approval-limits";
import {
  approvalKey,
  loadAdminApprovalQueue,
  type AdminApprovalTarget,
} from "@/lib/points/admin-approval-queue";
import type { AdminPointPageParams } from "@/lib/points/admin-point-page";

const pageSchema = z.object({
  filter: z.enum(["pending", "confirmed", "rejected", "all"]),
  page: z.number().int().min(1),
  pageSize: z.union([z.literal(10), z.literal(25), z.literal(50), z.literal(100)]),
});
const targetsSchema = z.array(z.object({
  kind: z.enum(["ledger", "buyin"]),
  sourceId: z.string().trim().min(1).max(191),
})).min(1).max(MAX_BULK_APPROVAL);

export async function getAdminPointApprovalQueue(params: AdminPointPageParams) {
  await requireAdmin();
  const parsed = pageSchema.parse(params);
  return loadAdminApprovalQueue(parsed, await getAdminSessionBuyins(), getAdminPointEntries);
}

export async function approveAdminPointRequests(targets: AdminApprovalTarget[]) {
  await requireAdmin();
  const parsed = targetsSchema.safeParse(targets);
  if (!parsed.success) {
    throw new Error(`承認対象は1〜${MAX_BULK_APPROVAL}件で指定してください`);
  }
  const uniqueTargets = [...new Map(parsed.data.map((target) => [approvalKey(target), target])).values()];
  const succeeded: string[] = [];
  const failed: { key: string; error: string }[] = [];
  let approvedCount = 0;
  const ledgerTargets = uniqueTargets.filter((target) => target.kind === "ledger");
  if (ledgerTargets.length > 0) {
    try {
      const result = await approvePoints(ledgerTargets.map((target) => target.sourceId));
      if (result.success) {
        succeeded.push(...ledgerTargets.map(approvalKey));
        approvedCount += result.data.approvedCount;
      } else {
        failed.push(...ledgerTargets.map((target) => ({ key: approvalKey(target), error: result.error })));
      }
    } catch {
      failed.push(...ledgerTargets.map((target) => ({ key: approvalKey(target), error: "ポイント付与の承認に失敗しました" })));
    }
  }
  // 各バイインを既存のトランザクションで処理し、失敗しても残りの申請は確認する。
  for (const target of uniqueTargets.filter((target) => target.kind === "buyin")) {
    try {
      const result = await reviewSessionBuyin({ buyinId: target.sourceId, status: "approved" });
      if (result.success) {
        succeeded.push(approvalKey(target));
        approvedCount += 1;
      } else {
        failed.push({ key: approvalKey(target), error: result.error });
      }
    } catch {
      failed.push({ key: approvalKey(target), error: "バイイン申請の承認に失敗しました" });
    }
  }
  return { succeeded, failed, approvedCount };
}
