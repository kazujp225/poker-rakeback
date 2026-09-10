import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { zDateOfBirth, zIsoDate } from "./common";

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-09-10T00:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });

test.each(["2000-02-30", "2001-02-29", "1990-04-31"])("生年月日に実在しない日付 %s を保存できない", value => {
  expect(zDateOfBirth.safeParse(value).success).toBe(false);
});
test.each(["2027-02-29", "2028-02-30", "2027-04-31", "2027-13-01"])("訪問日に実在しない日付 %s を指定できない", value => {
  expect(zIsoDate.safeParse(value).success).toBe(false);
});
test("閏日と18歳の誕生日は受け付け、誕生日前日は拒否する", () => {
  expect(zDateOfBirth.safeParse("2000-02-29").success).toBe(true);
  expect(zDateOfBirth.safeParse("2008-09-10").success).toBe(true);
  expect(zDateOfBirth.safeParse("2008-09-11").success).toBe(false);
  expect(zIsoDate.safeParse("2028-02-29").success).toBe(true);
});
