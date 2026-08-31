import { describe, expect, test } from "vitest"

import type { PointRule, UnapprovedPointAllocation } from "@/lib/mock-store/types"
import { calculateSessionPointsV2 } from "@/lib/points/calculate"

describe("calculateSessionPointsV2", () => {
  const mission = (
    overrides: Partial<UnapprovedPointAllocation>,
  ): UnapprovedPointAllocation => ({
    id: "mission",
    playerId: "player-1",
    promotionId: "promotion-1",
    totalPoints: 200,
    remainingPoints: 200,
    pointsPerHour: 100,
    requiredHours: 2,
    completedHours: 0,
    status: "active",
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  })

  test("浮動小数点の完了直前ミッションを60分の稼働で完了にする", () => {
    const nearCompleteMission = mission({
      id: "mission-near-complete",
      totalPoints: 1_000,
      remainingPoints: 1,
      requiredHours: 1,
      completedHours: 0.9999999,
    })

    const result = calculateSessionPointsV2(60, [nearCompleteMission], [])

    expect(result.missionConsumptions).toEqual([
      {
        allocationId: "mission-near-complete",
        hoursConsumed: expect.closeTo(0.0000001, 10),
        pointsConsumed: 0,
        missionCompleted: true,
      },
    ])
    expect(result.totalRegularMinutes).toBeCloseTo(59.999994, 6)
  })

  test("IEEE 754誤差で残り時間が微小に60分を超えても60分で完了にする", () => {
    const boundaryMission = mission({
      id: "mission-ieee-boundary",
      requiredHours: 2.2,
      completedHours: 1.2,
    })

    const result = calculateSessionPointsV2(60, [boundaryMission], [])

    expect(result.missionConsumptions).toEqual([
      {
        allocationId: "mission-ieee-boundary",
        hoursConsumed: 1,
        pointsConsumed: 100,
        missionCompleted: true,
      },
    ])
    expect(result.totalMissionMinutes).toBe(60)
    expect(result.totalRegularMinutes).toBe(0)
    expect(result.regularGrant).toBeNull()
  })

  test("ミッション完了後のEPS未満の残り時間をグリッド上の0分として扱う", () => {
    const playMinutes = 60.0000004
    const result = calculateSessionPointsV2(
      playMinutes,
      [mission({ requiredHours: 1 })],
      [],
    )

    expect(result.missionConsumptions[0]).toMatchObject({
      hoursConsumed: 1,
      missionCompleted: true,
    })
    expect(result.totalMissionMinutes).toBe(60)
    expect(result.totalRegularMinutes).toBe(0)
    expect(result.totalMissionMinutes + result.totalRegularMinutes).toBeCloseTo(playMinutes, 6)
    expect(result.regularGrant).toBeNull()
  })

  test("残りミッション時間を最寄りのEPSグリッドへ正規化して消費する", () => {
    const actualRemainingMinutes = 59.9999996
    const result = calculateSessionPointsV2(
      60,
      [mission({ requiredHours: actualRemainingMinutes / 60 })],
      [],
    )

    expect(result.missionConsumptions[0]).toMatchObject({
      hoursConsumed: 1,
      missionCompleted: true,
    })
    expect(result.totalMissionMinutes).toBe(60)
    expect(result.totalRegularMinutes).toBe(0)
    expect(result.totalMissionMinutes + result.totalRegularMinutes).toBe(60)
  })

  test("稼働0分でも残りがEPS以下のactiveミッションを完了として返す", () => {
    const result = calculateSessionPointsV2(
      0,
      [mission({ requiredHours: 1, completedHours: 1 - 0.0000005 / 60 })],
      [],
    )

    expect(result.missionConsumptions).toEqual([
      {
        allocationId: "mission",
        hoursConsumed: 0,
        pointsConsumed: 0,
        missionCompleted: true,
      },
    ])
    expect(result.totalMissionMinutes).toBe(0)
    expect(result.totalRegularMinutes).toBe(0)
    expect(result.regularGrant).toBeNull()
  })

  test("複数ミッションを入力順に消化し、残り時間だけを通常付与へ渡す", () => {
    const missions: UnapprovedPointAllocation[] = [
      mission({
        id: "first",
        totalPoints: 100,
        remainingPoints: 100,
        requiredHours: 1,
        completedHours: 0.5,
      }),
      mission({
        id: "second",
        promotionId: "promotion-2",
        pointsPerHour: 200,
        requiredHours: 1,
        createdAt: "2026-01-02T00:00:00.000Z",
      }),
    ]

    const result = calculateSessionPointsV2(120, missions, [])

    expect(result.missionConsumptions).toEqual([
      {
        allocationId: "first",
        hoursConsumed: 0.5,
        pointsConsumed: 50,
        missionCompleted: true,
      },
      {
        allocationId: "second",
        hoursConsumed: 1,
        pointsConsumed: 200,
        missionCompleted: true,
      },
    ])
    expect(result.totalMissionMinutes).toBe(90)
    expect(result.regularGrant).toEqual({
      playMinutes: 30,
      points: 3,
      ruleId: null,
    })
  })

  test("許容誤差分を余計に消費せず複数ミッション後の通常ポイント時間を保つ", () => {
    const missions: UnapprovedPointAllocation[] = [
      mission({
        id: "first-ieee-boundary",
        requiredHours: 2.2,
        completedHours: 1.2,
      }),
      mission({ id: "second-exact", promotionId: "promotion-2", requiredHours: 1 }),
    ]
    const pointRules: PointRule[] = [
      {
        id: "continuous-rule",
        campaignId: "campaign-1",
        type: "continuous",
        params: { minutesPerPoint: 10, pointsPerUnit: 1 },
        status: "active",
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ]

    const result = calculateSessionPointsV2(160, missions, pointRules)

    expect(result.missionConsumptions).toEqual([
      {
        allocationId: "first-ieee-boundary",
        hoursConsumed: expect.closeTo(1, 12),
        pointsConsumed: 100,
        missionCompleted: true,
      },
      {
        allocationId: "second-exact",
        hoursConsumed: 1,
        pointsConsumed: 100,
        missionCompleted: true,
      },
    ])
    expect(result.totalMissionMinutes).toBeCloseTo(120, 12)
    expect(result.totalRegularMinutes).toBe(40)
    expect(result.totalMissionMinutes + result.totalRegularMinutes).toBe(160)
    expect(result.regularGrant).toEqual({
      playMinutes: 40,
      points: 4,
      ruleId: "continuous-rule",
    })
  })

  test("残り時間に届かないミッションを未完了として記録する", () => {
    const result = calculateSessionPointsV2(60, [mission({})], [])

    expect(result.missionConsumptions).toEqual([
      {
        allocationId: "mission",
        hoursConsumed: 1,
        pointsConsumed: 100,
        missionCompleted: false,
      },
    ])
    expect(result.regularGrant).toBeNull()
  })

  test("必要時間を既に満たしたactiveミッションを完了として返す", () => {
    const result = calculateSessionPointsV2(
      30,
      [mission({ requiredHours: 1, completedHours: 1 })],
      [],
    )

    expect(result.missionConsumptions).toEqual([
      {
        allocationId: "mission",
        hoursConsumed: 0,
        pointsConsumed: 0,
        missionCompleted: true,
      },
    ])
    expect(result.totalMissionMinutes).toBe(0)
    expect(result.regularGrant).toEqual({
      playMinutes: 30,
      points: 3,
      ruleId: null,
    })
  })

  test("稼働時間を使い切った時点で後続ミッションを消化しない", () => {
    const result = calculateSessionPointsV2(
      30,
      [mission({ id: "first" }), mission({ id: "second" })],
      [],
    )

    expect(result.missionConsumptions).toHaveLength(1)
    expect(result.missionConsumptions[0]).toMatchObject({
      allocationId: "first",
      hoursConsumed: 0.5,
      missionCompleted: false,
    })
    expect(result.totalRegularMinutes).toBe(0)
  })
})
