import { expect, test } from "@playwright/test";
import {
  calculateRatePlaySegments,
  dropLeadingPlayMinutes,
  minutesAtRate,
  minutesAtRates,
  reconcileRatePlaySegments,
  selectRateScopedRule,
  type RateTimelineEvent,
} from "../src/lib/points/rate-segments";

const BASE_TIME = Date.UTC(2026, 0, 1);

const atMinute = (minute: number) =>
  new Date(BASE_TIME + minute * 60 * 1000);

function event(
  eventType: string,
  minute: number,
  rateLabel?: string | null,
): RateTimelineEvent {
  return {
    eventType,
    occurredAt: atMinute(minute),
    rateLabel,
  };
}

test.describe("セッションのレート別稼働時間", () => {
  test("休憩を除外し、休憩中のレート変更を復帰後から反映する", () => {
    const segments = calculateRatePlaySegments(
      [
        event("start", 0, "H"),
        event("break", 10),
        event("transfer", 15, "P"),
        event("resume", 20),
        event("end", 35),
      ],
      atMinute(35),
    );

    expect(segments).toEqual([
      { rateLabel: "H", minutes: 10 },
      { rateLabel: "P", minutes: 15 },
    ]);
  });

  test("過去の複数回のレート変更を各区間へ分割する", () => {
    const segments = calculateRatePlaySegments(
      [
        event("seat_change", -5, "B"),
        event("start", 0, "H"),
        event("transfer", 12, "P"),
        event("seat_change", 20, "B"),
        event("end", 30),
      ],
      atMinute(30),
    );

    expect(segments).toEqual([
      { rateLabel: "H", minutes: 12 },
      { rateLabel: "P", minutes: 8 },
      { rateLabel: "B", minutes: 10 },
    ]);
    expect(minutesAtRate(segments, "H")).toBe(12);
    expect(minutesAtRate(segments, "P")).toBe(8);
    expect(minutesAtRate(segments, "B")).toBe(10);
  });

  test("不足する履歴は不明レートとして残し、対象レートへ算入しない", () => {
    const reconciled = reconcileRatePlaySegments(
      [
        { rateLabel: "H", minutes: 10 },
        { rateLabel: "P", minutes: 20 },
      ],
      40,
    );

    expect(reconciled).toEqual([
      { rateLabel: "H", minutes: 10 },
      { rateLabel: "P", minutes: 20 },
      { rateLabel: null, minutes: 10 },
    ]);
    expect(minutesAtRate(reconciled, "H")).toBe(10);
    expect(minutesAtRate(reconciled, "P")).toBe(20);
  });

  test("レート未記録の過去の移動後は直前レートへ算入しない", () => {
    const segments = calculateRatePlaySegments(
      [
        event("start", 0, "H"),
        event("transfer", 30),
        event("end", 90),
      ],
      atMinute(90),
    );

    expect(segments).toEqual([
      { rateLabel: "H", minutes: 30 },
      { rateLabel: null, minutes: 60 },
    ]);
    expect(minutesAtRate(segments, "H")).toBe(30);
  });

  test("履歴が保存済み稼働時間を超える場合は時系列の末尾を切り詰める", () => {
    expect(
      reconcileRatePlaySegments(
        [
          { rateLabel: "H", minutes: 10 },
          { rateLabel: "P", minutes: 20 },
        ],
        25,
      ),
    ).toEqual([
      { rateLabel: "H", minutes: 10 },
      { rateLabel: "P", minutes: 15 },
    ]);
  });

  test("ミッション消化分をFIFOで先頭から除き、通常付与へ混入させない", () => {
    const played = reconcileRatePlaySegments(
      [
        { rateLabel: "H", minutes: 30 },
        { rateLabel: "P", minutes: 60 },
      ],
      90,
    );

    expect(dropLeadingPlayMinutes(played, 45)).toEqual([
      { rateLabel: "P", minutes: 45 },
    ]);
    expect(dropLeadingPlayMinutes(played, 90)).toEqual([]);
  });

  test("開始前のレートと終了後の再開は対象レートの証明に使わない", () => {
    const segments = calculateRatePlaySegments(
      [
        event("transfer", -5, "H"),
        event("start", 0),
        event("transfer", 10, "P"),
        event("end", 20),
        event("resume", 25, "H"),
        event("end", 30),
      ],
      atMinute(30),
    );

    expect(segments).toEqual([
      { rateLabel: null, minutes: 10 },
      { rateLabel: "P", minutes: 10 },
    ]);
    expect(minutesAtRate(segments, "H")).toBe(0);
  });

  test("不正な時間値からポイント対象時間を生成しない", () => {
    expect(
      calculateRatePlaySegments(
        [event("start", 0, "H")],
        new Date(Number.NaN),
      ),
    ).toEqual([]);
    expect(
      reconcileRatePlaySegments(
        [{ rateLabel: "H", minutes: 10 }],
        Number.NaN,
      ),
    ).toEqual([]);
    expect(
      dropLeadingPlayMinutes(
        [{ rateLabel: "H", minutes: 10 }],
        Number.NaN,
      ),
    ).toEqual([]);
  });

  test("店舗のみのルールより一致レートを優先し、ID順に依存しない", () => {
    const roomFallback = {
      id: "a-room",
      targetRoomId: "R1",
      targetRateLabel: null,
    };
    const rateRule = {
      id: "z-rate",
      targetRoomId: null,
      targetRateLabel: " H ",
    };
    const exactRule = {
      id: "zz-exact",
      targetRoomId: "R1",
      targetRateLabel: "H",
    };

    expect(
      selectRateScopedRule([roomFallback, rateRule], "R1", "H")?.id,
    ).toBe("z-rate");
    expect(
      selectRateScopedRule(
        [roomFallback, rateRule, exactRule],
        "R1",
        "H",
      )?.id,
    ).toBe("zz-exact");
  });

  test("複数選択したレートの稼働時間を合算し、いずれのレートにも同じルールを適用する", () => {
    const segments = [
      { rateLabel: "1/2 NL", minutes: 30 },
      { rateLabel: "2/5 NL", minutes: 45 },
      { rateLabel: "5/10 NL", minutes: 60 },
    ];
    const multipleRateRule = {
      id: "multiple-rates",
      targetRoomId: "R1",
      targetRateLabels: ["1/2 NL", "2/5 NL"],
    };

    expect(minutesAtRates(segments, multipleRateRule.targetRateLabels)).toBe(75);
    expect(
      selectRateScopedRule([multipleRateRule], "R1", "1/2 NL")?.id,
    ).toBe("multiple-rates");
    expect(
      selectRateScopedRule([multipleRateRule], "R1", "2/5 NL")?.id,
    ).toBe("multiple-rates");
    expect(
      selectRateScopedRule([multipleRateRule], "R1", "5/10 NL"),
    ).toBeNull();

    const singleRateRule = {
      id: "single-rate",
      targetRoomId: "R1",
      targetRateLabels: ["2/5 NL"],
    };
    expect(
      selectRateScopedRule(
        [multipleRateRule, singleRateRule],
        "R1",
        "2/5 NL",
      )?.id,
    ).toBe("single-rate");
  });

  test("複数店舗ルールは選択した各店舗に適用し、対象外店舗には適用しない", () => {
    const globalRule = {
      id: "global",
      targetRoomId: null,
      targetRateLabel: null,
    };
    const multipleRoomsRule = {
      id: "multiple",
      targetRoomId: "R1",
      targetRateLabel: null,
      params: { targetRoomIds: ["R1", "R2"] },
    };
    const singleRoomRule = {
      id: "single",
      targetRoomId: "R2",
      targetRateLabel: null,
    };

    expect(
      selectRateScopedRule(
        [globalRule, multipleRoomsRule],
        "R2",
        "H",
      )?.id,
    ).toBe("multiple");
    expect(
      selectRateScopedRule(
        [globalRule, multipleRoomsRule],
        "R3",
        "H",
      )?.id,
    ).toBe("global");
    expect(
      selectRateScopedRule(
        [globalRule, multipleRoomsRule, singleRoomRule],
        "R2",
        "H",
      )?.id,
    ).toBe("single");
  });
});
