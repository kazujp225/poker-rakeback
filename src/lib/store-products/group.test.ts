import { expect, test } from "vitest"
import { groupStoreProducts, storeNamesLabel } from "./group"

const base = { name: "Trip.com 1,000円分", description: "説明", category: "other", pricePoints: 1100 }

test("同じ内容の商品を1つにまとめ、内容が違えば分ける", () => {
  const groups = groupStoreProducts([
    { ...base, id: "a" },
    { ...base, id: "b", category: "meal" },
    { ...base, id: "c" },
    { ...base, id: "d", pricePoints: 3300 },
  ])
  expect(groups.map((group) => group.products.map((product) => product.id))).toEqual([["a", "c"], ["b"], ["d"]])
  expect(groups[0].first.id).toBe("a")
})

test("説明なしと空の説明は同じ商品として扱う", () => {
  expect(groupStoreProducts([{ ...base, description: null }, { ...base, description: "" }])).toHaveLength(1)
})

test("全店舗なら「全店舗」、多いときは先頭だけ出す", () => {
  expect(storeNamesLabel(["A", "B"], 2)).toBe("全店舗（2店舗）")
  expect(storeNamesLabel(["A", "B"], 5)).toBe("A、B")
  expect(storeNamesLabel(["A"], 1)).toBe("A")
  expect(storeNamesLabel(["A", "B", "C", "D", "E"], 9)).toBe("A、B、C ほか2店舗")
})
