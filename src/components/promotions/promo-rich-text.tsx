"use client";

import { CONTENT_TRANSLATION_OVERRIDES } from "@/lib/content-translation-overrides";
import { useI18n, type Locale } from "@/lib/i18n";
import { formatPromoText } from "@/lib/promotions/format-text";

const normalizeBody = (value: string) => value.replace(/\u200b/g, "").replace(/\s+/g, " ").trim();

/**
 * 本文の訳は「本文まるごと」で登録している。行ごとに分けて描画すると画面の自動翻訳
 * （テキストノード単位）では一致しなくなるため、分ける前に表示言語の本文へ差し替える。
 */
function localizedBody(text: string, locale: Locale): string {
  if (locale === "ja") return text;
  const source = normalizeBody(text);
  const entry = CONTENT_TRANSLATION_OVERRIDES.find((item) => normalizeBody(item.ja) === source);
  return entry?.[locale] ?? text;
}

/**
 * 特典（プロモーション）の説明文を、見出し・段落・箇条書き・手順・補足に整えて表示する。
 * 管理画面で改行なしに詰めて書かれた文も、読みやすい形に分ける（formatPromoText）。
 * data-i18n-content: 1行の UI 文言向けの訳（{value} 入り）を本文に当てないための目印。
 */
export function PromoRichText({
  text,
  size = "body",
  color,
}: {
  text: string;
  size?: "lead" | "body";
  color?: string;
}) {
  const { locale } = useI18n();
  const blocks = formatPromoText(localizedBody(text, locale));
  if (blocks.length === 0) return null;
  const textSize = size === "lead" ? "text-[15px] sm:text-[16px]" : "text-[14px] sm:text-[15px]";

  return (
    <div
      data-i18n-content
      className={`overflow-wrap-anywhere max-w-[46em] space-y-4 leading-[1.85] ${textSize}`}
      style={{ color }}
    >
      {blocks.map((block, index) => {
        if (block.type === "heading") {
          return (
            <h4
              key={index}
              className={`flex items-center gap-2.5 text-[15px] font-black leading-snug sm:text-[16px] ${
                index === 0 ? "" : "!mt-7 border-t pt-6"
              }`}
              style={{ borderColor: "rgba(var(--overlay-rgb),0.1)" }}
            >
              <span aria-hidden="true" className="h-[1.1em] w-[3px] shrink-0 rounded-full" style={{ background: "var(--accent)" }} />
              {block.text}
            </h4>
          );
        }
        if (block.type === "paragraph") {
          return (
            <div key={index} className="space-y-1">
              {block.lines.map((line, lineIndex) => (
                <p key={lineIndex}>{line}</p>
              ))}
            </div>
          );
        }
        if (block.type === "bullets") {
          return (
            <ul key={index} className="space-y-1.5">
              {block.items.map((item, itemIndex) =>
                item.label && item.value ? (
                  <li
                    key={itemIndex}
                    className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 rounded-[6px] px-3 py-2"
                    style={{ background: "rgba(var(--overlay-rgb),0.045)" }}
                  >
                    <span className="min-w-0">{item.label}</span>
                    <span className="font-black tabular-nums" style={{ color: "var(--accent-ink)" }}>
                      {item.value}
                    </span>
                  </li>
                ) : (
                  <li key={itemIndex} className="flex gap-2.5">
                    <span
                      aria-hidden="true"
                      className="mt-[0.72em] h-[6px] w-[6px] shrink-0 rounded-full"
                      style={{ background: "var(--accent)" }}
                    />
                    {/* Reserve space for CJK closing punctuation that Chromium can hang past a flex line. */}
                    <span className="min-w-0" style={{ paddingInlineEnd: "0.5em" }}>{item.text}</span>
                  </li>
                ),
              )}
            </ul>
          );
        }
        if (block.type === "steps") {
          return (
            <ol key={index} className="space-y-2.5">
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex} className="flex gap-3">
                  <span
                    aria-hidden="true"
                    className="mt-[0.2em] flex h-[1.5em] w-[1.5em] shrink-0 items-center justify-center rounded-full text-[0.8em] font-black tabular-nums"
                    style={{ background: "var(--accent)", color: "#1A1A1A" }}
                  >
                    {itemIndex + 1}
                  </span>
                  <span className="min-w-0">{item}</span>
                </li>
              ))}
            </ol>
          );
        }
        return (
          <p
            key={index}
            className="rounded-[6px] px-3 py-2 text-[12.5px] leading-[1.75] sm:text-[13px]"
            style={{ background: "rgba(var(--overlay-rgb),0.045)", opacity: 0.85 }}
          >
            ※ {block.text}
          </p>
        );
      })}
    </div>
  );
}
