"use client";

import { useMemo, useState } from "react";
import { ALL_CATEGORY_KEY, type NewsArticle, type NewsCategory } from "@/lib/news";
import { ArticleCard, EmptyNotice } from "@/components/top/news-cards";

// カテゴリー絞り込み付きの記事グリッド。
// トップページ（最新ニュース・特集）と一覧ページで共有する。
// 記事はサーバー側で取得済みのものを受け取り、絞り込みは画面内で完結させる。

const YELLOW = "var(--accent)";
const BORDER = "rgba(var(--overlay-rgb),0.10)";

export function ArticleBrowser({
  articles,
  categories,
  initialCategory = ALL_CATEGORY_KEY,
  limit,
  emptyMessage,
}: {
  articles: NewsArticle[];
  categories: NewsCategory[];
  initialCategory?: string;
  /** 表示件数の上限。トップページは6件、一覧ページは無制限。 */
  limit?: number;
  emptyMessage: string;
}) {
  const [selected, setSelected] = useState(initialCategory);

  // 実際に記事があるカテゴリーだけタブに出す（空タブを押させないため）
  const usableCategories = useMemo(() => {
    const used = new Set(articles.map((a) => a.category).filter(Boolean) as string[]);
    return categories.filter((c) => used.has(c.key));
  }, [articles, categories]);

  const filtered = useMemo(() => {
    const list =
      selected === ALL_CATEGORY_KEY ? articles : articles.filter((a) => a.category === selected);
    return limit ? list.slice(0, limit) : list;
  }, [articles, selected, limit]);

  return (
    <div>
      {usableCategories.length > 0 && (
        // 丸いピルをやめ、下線で選択中を示すタブにする。
        // 全体に細い罫線を敷き、選択中だけ太い線と文字色で立てる。
        <div
          className="mb-6 -mx-1 overflow-x-auto border-b"
          style={{
            borderColor: BORDER,
            // 右端のスクロール影（CSS のみ）。1枚目は内容と一緒に動く「覆い」、2枚目が影。
            // 端まで送ると覆いが影に重なって消えるため、スクロール不要なときは何も出ない。
            backgroundImage:
              "linear-gradient(to left, var(--canvas), transparent 40px), linear-gradient(to left, rgba(var(--overlay-rgb),0.22), transparent 24px)",
            backgroundPosition: "100% 0, 100% 0",
            backgroundRepeat: "no-repeat",
            backgroundSize: "40px 100%, 24px 100%",
            backgroundAttachment: "local, scroll",
            // border-box のままだと影が border-b の右端 40px を塗り潰す。
            backgroundClip: "padding-box",
          }}
          role="tablist"
          aria-label="カテゴリー"
        >
          <div className="flex min-w-max px-1">
            {[{ key: ALL_CATEGORY_KEY, label: "すべて" }, ...usableCategories].map((category) => {
              const active = selected === category.key;
              return (
                <button
                  key={category.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelected(category.key)}
                  className="relative min-h-11 whitespace-nowrap px-4 pb-3 text-[13px] font-black transition-colors hover:text-[color:var(--ink)]"
                  style={{ color: active ? "var(--accent-ink)" : "var(--ink-3)" }}
                >
                  {category.label}
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-2 -bottom-px h-0.5 transition-opacity"
                    style={{ background: YELLOW, opacity: active ? 1 : 0 }}
                  />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyNotice message={emptyMessage} />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((article) => (
            <ArticleCard key={article.id} article={article} />
          ))}
        </div>
      )}
    </div>
  );
}
