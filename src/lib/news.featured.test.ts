import { expect, test } from "vitest"
import { FEATURED_NEWS_KEY, pickFeaturedNews } from "./news"

const item = (id: string, kind: string, placement: string, displayStart: string) => ({ id, kind, placement, displayStart, createdAt: `${displayStart}T00:00:00.000Z` })

test("注目ニュースにチェックした記事を出す。並び順の先頭や新しい未チェックの記事は出さない", () => {
  const items = [
    item("promo", "promo", "inline", "2026-10-07"),
    item("latest", "news", "latest_news", "2026-10-06"),
    item("pinned", "news", FEATURED_NEWS_KEY, "2026-10-01"),
    item("feature", "feature", "features_guides", "2026-09-30"),
  ]
  const { featured, rest } = pickFeaturedNews(items)
  expect(featured?.id).toBe("pinned")
  expect(rest.map((r) => r.id)).toEqual(["latest", "feature"])
})

test("チェックした記事が複数あれば公開日が新しいもの、1件も無ければ最新のニュース", () => {
  expect(pickFeaturedNews([
    item("old", "feature", FEATURED_NEWS_KEY, "2026-09-01"),
    item("new", "news", FEATURED_NEWS_KEY, "2026-10-01"),
  ]).featured?.id).toBe("new")
  expect(pickFeaturedNews([
    item("promo", "promo", "inline", "2026-10-07"),
    item("a", "news", "latest_news", "2026-09-01"),
    item("b", "news", "latest_news", "2026-10-01"),
  ]).featured?.id).toBe("b")
  expect(pickFeaturedNews([item("promo", "promo", "inline", "2026-10-07")]).featured).toBeNull()
})
