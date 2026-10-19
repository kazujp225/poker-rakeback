import { expect, test } from "vitest"
import { groupStoreProducts, storeNamesLabel, productsForCountry, moveProductGroupIds } from "./group"

const base = { name: "Trip.com 1,000円分", description: "説明", category: "other", pricePoints: 1100 }

test("ドラッグ先へ挿入して他の商品の相対順を保つ", () => {
  const ids = ["a", "b", "c", "d"]
  expect(moveProductGroupIds(ids, "a", "c")).toEqual(["b", "c", "a", "d"])
  expect(moveProductGroupIds(ids, "d", "b")).toEqual(["a", "d", "b", "c"])
  expect(ids).toEqual(["a", "b", "c", "d"])
  expect(moveProductGroupIds(ids, "a", "a")).toEqual(ids)
  expect(moveProductGroupIds(ids, "missing", "a")).toEqual(ids)
})

test("国を絞り込んだグループには他の国の申請先を混ぜない", () => {
  const products = [
    { ...base, id: "ph-a", room: { country: { id: "ph" } } },
    { ...base, id: "tw-a", room: { country: { id: "tw" } } },
    { ...base, id: "ph-b", room: { country: { id: "ph" } } },
  ]
  expect(groupStoreProducts(productsForCountry(products, "ph"))[0].products.map((product) => product.id)).toEqual(["ph-a", "ph-b"])
  expect(productsForCountry(products, "all")).toHaveLength(3)
  expect(productsForCountry(products, "unknown")).toEqual([])
})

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
