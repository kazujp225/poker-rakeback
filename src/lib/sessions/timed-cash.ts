import { pointRuleAppliesToRoom } from "@/lib/points/rule-targets"
import { pointRuleAppliesToRate } from "@/lib/points/rule-rates"

export type TimedCashCampaign = {
  status: string
  startDate: string
  endDate: string
  rules: { type: string; status: string; targetRoomId?: string | null; targetRoomIds?: string[]; targetRateLabel?: string | null; targetRateLabels?: string[]; params?: unknown }[]
}

/** Existing per_buyin rules represent timed cash; match the selected room/rate. */
export function isTimedCash(campaign: TimedCashCampaign | null | undefined, roomId: string, rateLabel: string, date: string): boolean {
  return Boolean(campaign && campaign.status === "active" && campaign.startDate <= date && campaign.endDate >= date
    && campaign.rules.some(rule => rule.type === "per_buyin" && rule.status === "active"
      && pointRuleAppliesToRoom(rule, roomId) && pointRuleAppliesToRate(rule, rateLabel)))
}
