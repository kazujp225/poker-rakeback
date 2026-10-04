/**
 * 管理画面で書かれた特典（プロモーション）の説明文を、読みやすい段落・見出し・箇条書きに分ける。
 * 改行を入れて書かれた文も、改行なしで1行に詰めて書かれた文も、同じように整える。
 *
 * - 【見出し】            → 見出し（直後に続く文は次の段落へ）
 * - ・ ● ■ ◆ - で始まる行  → 箇条書き（「ラベル：値」は値を強調できるよう分ける）
 * - ①〜⑳ / 1. / 1) で始まる行 → 番号付きの手順
 * - ※ で始まる行          → 補足（小さく表示）
 * - それ以外              → 段落（文末「。」ごとに行を分ける）
 */

export type PromoTextItem = { text: string; label?: string; value?: string };

export type PromoTextBlock =
  | { type: "heading"; text: string }
  | { type: "paragraph"; lines: string[] }
  | { type: "bullets"; items: PromoTextItem[] }
  | { type: "steps"; items: string[] }
  | { type: "note"; text: string };

const BULLET = /^[・●■◆◇□▪︎•\-－–]\s*/;
const STEP = /^(?:[①-⑳]|\d{1,2}[.)．）](?!\d))\s*/;
const NOTE = /^※\s*/;
// 行の途中で始まる見出し・箇条書き・手順・補足の前に改行を入れる。
// 「25/50・50/100」のような値の区切りの「・」は、直前が空白・文末でないので分けない。
const INLINE_MARKERS = /(^|[\s。！？])\s*(?=【|[・●■◆◇□•※])/g;
// ①②… は「…ください②…」のように文の直後に続けて書かれやすいので、前の文字に関係なく分ける。
const INLINE_STEPS = /\s*(?=[①-⑳])/g;

function normalizeLines(text: string): string[] {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/　/g, " ")
    .split("\n")
    .flatMap((line) =>
      line
        .replace(INLINE_MARKERS, (_, before: string) => `${before.trim()}\n`)
        .replace(INLINE_STEPS, "\n")
        // 【見出し】のあとに続く本文は次の行へ。
        .replace(/^(\s*【[^】\n]{1,40}】)\s*(?=\S)/gm, "$1\n")
        .split("\n"),
    )
    .map((line) => line.trim());
}

function splitSentences(line: string): string[] {
  return line
    .split(/(?<=[。！？])(?![」』）)])/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function bulletItem(text: string): PromoTextItem {
  // 「1時間プレイ：100ポイント」のような行は、値を強調できるようラベルと値に分ける。
  const match = text.match(/^([^：:]{1,30})[：:]\s*(.+)$/);
  if (match && !/^https?$/i.test(match[1])) return { text, label: match[1].trim(), value: match[2].trim() };
  return { text };
}

export function formatPromoText(text: string | null | undefined): PromoTextBlock[] {
  if (!text?.trim()) return [];
  const blocks: PromoTextBlock[] = [];
  const last = () => blocks[blocks.length - 1];

  for (const line of normalizeLines(text)) {
    if (!line) {
      // 空行は段落の区切り。次の文は新しい段落にする。
      if (last()?.type === "paragraph") blocks.push({ type: "paragraph", lines: [] });
      continue;
    }
    const heading = line.match(/^【([^】]{1,40})】$/);
    if (heading) {
      blocks.push({ type: "heading", text: heading[1].trim() });
      continue;
    }
    if (NOTE.test(line)) {
      blocks.push({ type: "note", text: line.replace(NOTE, "") });
      continue;
    }
    if (STEP.test(line)) {
      const item = line.replace(STEP, "");
      const previous = last();
      if (previous?.type === "steps") previous.items.push(item);
      else blocks.push({ type: "steps", items: [item] });
      continue;
    }
    if (BULLET.test(line)) {
      const item = bulletItem(line.replace(BULLET, ""));
      if (!item.text) continue;
      const previous = last();
      if (previous?.type === "bullets") previous.items.push(item);
      else blocks.push({ type: "bullets", items: [item] });
      continue;
    }
    const previous = last();
    if (previous?.type === "paragraph") previous.lines.push(...splitSentences(line));
    else blocks.push({ type: "paragraph", lines: splitSentences(line) });
  }

  return blocks.filter((block) => block.type !== "paragraph" || block.lines.length > 0);
}
