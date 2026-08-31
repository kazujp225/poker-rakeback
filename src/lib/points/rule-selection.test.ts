import { describe, expect, test } from "vitest"

import { selectRateScopedRule } from "@/lib/points/rate-segments"
import { pointRuleAppliesToRoom } from "@/lib/points/rule-targets"

describe("pointRuleAppliesToRoom", () => {
  test("対象店舗が空のルールを全店舗へ適用する", () => {
    expect(pointRuleAppliesToRoom({}, "room-1")).toBe(true)
  })

  test("直接指定された複数店舗だけへ適用する", () => {
    const rule = { targetRoomIds: ["room-1", "room-2"] }

    expect(pointRuleAppliesToRoom(rule, "room-2")).toBe(true)
    expect(pointRuleAppliesToRoom(rule, "room-3")).toBe(false)
  })

  test("保存済みparamsの対象店舗だけへ適用する", () => {
    expect(
      pointRuleAppliesToRoom(
        { params: { targetRoomIds: ["room-2"] } },
        "room-2",
      ),
    ).toBe(true)
    expect(
      pointRuleAppliesToRoom(
        { params: { targetRoomIds: ["room-2"] } },
        "room-3",
      ),
    ).toBe(false)
  })

  test("旧単一店舗指定の対象店舗だけへ適用する", () => {
    expect(
      pointRuleAppliesToRoom({ targetRoomId: "room-1" }, "room-1"),
    ).toBe(true)
    expect(
      pointRuleAppliesToRoom({ targetRoomId: "room-1" }, "room-2"),
    ).toBe(false)
  })
})

describe("selectRateScopedRule", () => {
  test("店舗のみのルールより一致するレート指定ルールを優先する", () => {
    const selected = selectRateScopedRule(
      [
        { id: "room-fallback", targetRoomId: "room-1" },
        { id: "rate-rule", targetRateLabel: "1/2 NL" },
      ],
      "room-1",
      "1/2 NL",
    )

    expect(selected?.id).toBe("rate-rule")
  })

  test("同じレートなら対象店舗が最も具体的なルールを優先する", () => {
    const selected = selectRateScopedRule(
      [
        {
          id: "multiple-rooms",
          targetRoomIds: ["room-1", "room-2"],
          targetRateLabel: "1/2 NL",
        },
        {
          id: "single-room",
          targetRoomId: "room-1",
          targetRateLabel: "1/2 NL",
        },
      ],
      "room-1",
      "1/2 NL",
    )

    expect(selected?.id).toBe("single-room")
  })

  test("一致する対象レート数が少ないルールを優先する", () => {
    const selected = selectRateScopedRule(
      [
        {
          id: "a-multiple-rates",
          targetRateLabels: ["1/2 NL", "2/5 NL"],
        },
        {
          id: "z-single-rate",
          targetRateLabels: ["1/2 NL"],
        },
      ],
      "room-1",
      "1/2 NL",
    )

    expect(selected?.id).toBe("z-single-rate")
  })

  test("同じレート条件なら全店舗ルールより店舗指定ルールを優先する", () => {
    const selected = selectRateScopedRule(
      [
        { id: "a-global", targetRateLabel: "1/2 NL" },
        {
          id: "z-room",
          targetRoomId: "room-1",
          targetRateLabel: "1/2 NL",
        },
      ],
      "room-1",
      "1/2 NL",
    )

    expect(selected?.id).toBe("z-room")
  })

  test("適用範囲が同順位ならID順で決定する", () => {
    const selected = selectRateScopedRule(
      [
        { id: "z-rule", targetRateLabel: "1/2 NL" },
        { id: "a-rule", targetRateLabel: "1/2 NL" },
      ],
      "room-1",
      "1/2 NL",
    )

    expect(selected?.id).toBe("a-rule")
  })

  test("店舗は一致してもレートが一致しない場合はnullを返す", () => {
    expect(
      selectRateScopedRule(
        [
          {
            id: "wrong-rate",
            targetRoomId: "room-1",
            targetRateLabel: "2/5 NL",
          },
        ],
        "room-1",
        "1/2 NL",
      ),
    ).toBeNull()
  })

  test("レートは一致しても店舗が一致しない場合はnullを返す", () => {
    expect(
      selectRateScopedRule(
        [
          {
            id: "wrong-room",
            targetRoomId: "room-2",
            targetRateLabel: "1/2 NL",
          },
        ],
        "room-1",
        "1/2 NL",
      ),
    ).toBeNull()
  })
})
