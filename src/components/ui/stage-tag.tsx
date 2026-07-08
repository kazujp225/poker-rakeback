import { StatusTag, type StatusTone } from "@/components/ui/status-tag";
import type { RegistrationStage } from "@/lib/mock-store/types";

const STAGE_MAP: Readonly<Record<RegistrationStage, { label: string; tone: StatusTone }>> = {
  tier1: { label: "①仮登録", tone: "neutral" },
  tier2_applied: { label: "②承認待ち", tone: "warning" },
  tier2_approved: { label: "登録完了", tone: "success" },
  tier3: { label: "登録完了", tone: "success" },
};

export function StageTag({ stage }: { stage: RegistrationStage }) {
  const { label, tone } = STAGE_MAP[stage];
  return <StatusTag tone={tone}>{label}</StatusTag>;
}
