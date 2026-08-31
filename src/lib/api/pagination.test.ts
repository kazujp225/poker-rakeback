import { describe, expect, test } from "vitest"
import {
  cursorArgs,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  parsePageParams,
  slicePage,
} from "@/lib/api/pagination"

function request(query: string) {
  return { nextUrl: new URL(`https://example.test/api/x${query}`) } as never
}

describe("pagination", () => {
  test("既定は50件", () => {
    expect(parsePageParams(request(""))).toEqual({
      take: DEFAULT_PAGE_SIZE,
      cursor: null,
    })
  })

  test("上限を超える指定は100件へ丸める", () => {
    expect(parsePageParams(request("?pageSize=1000")).take).toBe(MAX_PAGE_SIZE)
  })

  test("不正なpageSizeは既定へ落とす", () => {
    expect(parsePageParams(request("?pageSize=abc")).take).toBe(DEFAULT_PAGE_SIZE)
    expect(parsePageParams(request("?pageSize=-5")).take).toBe(DEFAULT_PAGE_SIZE)
  })

  test("cursorはskip:1と組み合わせて重複を出さない", () => {
    expect(cursorArgs("row-1")).toEqual({ cursor: { id: "row-1" }, skip: 1 })
    expect(cursorArgs(null)).toEqual({})
  })

  test("take+1件からnextCursorを切り出す", () => {
    const rows = [{ id: "a" }, { id: "b" }, { id: "c" }]

    expect(slicePage(rows, 2)).toEqual({
      items: [{ id: "a" }, { id: "b" }],
      nextCursor: "b",
    })
    expect(slicePage(rows, 3)).toEqual({ items: rows, nextCursor: null })
  })
})
