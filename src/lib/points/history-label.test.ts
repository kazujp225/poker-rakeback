import { expect, test } from "vitest";
import { manualPointHistoryLabel } from "./history-label";

test("管理者による直接の付与と減算を区別する", () => {
  expect(manualPointHistoryLabel({ entryType: "grant", pointsDelta: 100, createdByActorType: "admin" })).toBe("管理者によるポイント付与");
  expect(manualPointHistoryLabel({ entryType: "adjust", pointsDelta: -100, createdByActorType: "admin" })).toBe("管理者によるポイント減算");
});
test("稼働や決済に関連した調整は手動減算と表示しない", () => {
  expect(manualPointHistoryLabel({ entryType: "adjust", pointsDelta: -100, createdByActorType: "admin", relatedSessionId: "session-1" })).toBeNull();
  expect(manualPointHistoryLabel({ entryType: "grant", pointsDelta: 100, createdByActorType: "system" })).toBeNull();
});
