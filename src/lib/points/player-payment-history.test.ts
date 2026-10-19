import { expect, test } from "vitest";
import { playerPaymentHistory } from "./player-payment-history";

const purchase = {
  id: "purchase-1", room: { name: "Poker Room" }, productName: "商品", productCategory: "gift",
  pointsUsed: 1000, status: "completed", purchasedAt: new Date("2026-10-01T00:00:00Z"), voidedAt: null, voidReason: null,
};

test("決済と管理者の付与・減算を日時順で表示し、理由と符号を保持する", () => {
  const history = playerPaymentHistory([purchase], [
    { id: "deduct-1", pointsDelta: -200, note: "誤付与訂正", effectiveAt: new Date("2026-10-03T00:00:00Z") },
    { id: "grant-1", pointsDelta: 500, note: "キャンペーン", effectiveAt: new Date("2026-10-02T00:00:00Z") },
  ]);
  expect(history.map((row) => row.id)).toEqual(["ledger:deduct-1", "ledger:grant-1", "purchase-1"]);
  expect(history[0]).toMatchObject({ productName: "管理者によるポイント減算", pointsDelta: -200, note: "誤付与訂正", status: "completed" });
  expect(history[1]).toMatchObject({ productName: "管理者によるポイント付与", pointsDelta: 500 });
  expect(history[2]).toMatchObject({ roomName: "Poker Room", productName: "商品", pointsDelta: -1000 });
});

test("取消済み決済の理由を失わない", () => {
  expect(playerPaymentHistory([{ ...purchase, status: "voided", voidReason: "手違い", voidedAt: new Date() }], [])[0])
    .toMatchObject({ status: "voided", voidReason: "手違い" });
});

test("決済と台帳で同じIDでも別の行にする", () => {
  const rows = playerPaymentHistory([purchase], [{ id: purchase.id, pointsDelta: -100, note: "訂正", effectiveAt: purchase.purchasedAt }]);
  expect(new Set(rows.map((row) => row.id)).size).toBe(2);
});
