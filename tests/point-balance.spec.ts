import { expect, test } from "@playwright/test";
import { calculateAvailableBalance } from "../src/lib/points/balance-calculation";

const day = (offset: number) =>
  new Date(Date.UTC(2026, 0, 1 + offset, 0, 0, 0));

function entry(
  id: string,
  pointsDelta: number,
  effectiveDay: number,
  expiresDay: number | null = null,
) {
  return {
    id,
    entryType: pointsDelta >= 0 ? "grant" : "purchase",
    pointsDelta,
    effectiveAt: day(effectiveDay),
    expiresAt: expiresDay === null ? null : day(expiresDay),
    createdAt: day(effectiveDay),
  };
}

test.describe("利用可能ポイントの有効期限計算", () => {
  test("未使用の期限切れポイントは利用残高から除外する", () => {
    expect(
      calculateAvailableBalance(
        [entry("expired", 1_000, 0, 5)],
        day(10),
      ),
    ).toBe(0);
  });

  test("期限前に使ったポイントを期限日に二重で差し引かない", () => {
    expect(
      calculateAvailableBalance(
        [
          entry("credit", 100, 0, 5),
          entry("purchase", -60, 1),
          entry("new-credit", 50, 6),
        ],
        day(10),
      ),
    ).toBe(50);
  });

  test("期限が近いクレジットから先に消費する", () => {
    expect(
      calculateAvailableBalance(
        [
          entry("later-expiry", 100, 0, 20),
          entry("soon-expiry", 80, 1, 5),
          entry("purchase", -100, 2),
        ],
        day(10),
      ),
    ).toBe(80);
  });

  test("購入時の期限が切れた後の返金は利用残高を復活させない", () => {
    expect(
      calculateAvailableBalance(
        [
          entry("credit", 100, 0, 5),
          entry("purchase", -60, 1),
          entry("expired-refund", 60, 10, 5),
        ],
        day(10),
      ),
    ).toBe(0);
  });

  test("購入時の期限内の返金は利用残高へ戻す", () => {
    expect(
      calculateAvailableBalance(
        [
          entry("credit", 100, 0, 20),
          entry("purchase", -60, 1),
          entry("active-refund", 60, 10, 20),
        ],
        day(10),
      ),
    ).toBe(100);
  });
});
