"use client";

import { useEffect, useRef, type ReactNode } from "react";
import type { Locale } from "@/lib/i18n";
import { applyUntranslatedFallback } from "@/lib/dynamic-i18n";
import { UI_TRANSLATION_OVERRIDES } from "@/lib/ui-translation-overrides";
import { CONTENT_TRANSLATION_OVERRIDES } from "@/lib/content-translation-overrides";

type TranslationMap = Record<string, string>;
type PatternTranslation = { regex: RegExp; target: string; literalLength: number };
type FragmentTranslation = { regex: RegExp; target: string; sourceLength: number };

const loaders: Record<Exclude<Locale, "ja">, () => Promise<TranslationMap>> = {
  en: () => import("@/lib/translations/ui.en.json").then((module) => module.default),
  zh: () => import("@/lib/translations/ui.zh.json").then((module) => module.default),
  hk: () => import("@/lib/translations/ui.hk.json").then((module) => module.default),
  ko: () => import("@/lib/translations/ui.ko.json").then((module) => module.default),
};

const TRANSLATABLE_ATTRIBUTES = ["placeholder", "title", "aria-label", "alt", "data-label"] as const;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeLookupValue(value: string): string {
  // U+200B は見出しの改行位置指定（例: 「Poker Banana​会員限定特典」）なので辞書照合では無視する。
  return value.replace(/\u200b/g, "").replace(/\s+/g, " ").trim();
}

function translatedValue(locale: Locale, value: string, matched: boolean): string {
  return applyUntranslatedFallback(locale, value, matched);
}

export function compileTranslator(locale: Locale, generated: TranslationMap, trustedValues: string[] = []) {
  const exact = new Map<string, string>();

  for (const [source, target] of Object.entries(generated)) {
    exact.set(normalizeLookupValue(source), target);
  }
  for (const value of trustedValues) exact.set(normalizeLookupValue(value), value);

  for (const item of [...CONTENT_TRANSLATION_OVERRIDES, ...UI_TRANSLATION_OVERRIDES]) {
    const target = item[locale];
    const localeSources = (["ja", "en", "zh", "hk", "ko"] as const).map((sourceLocale) => item[sourceLocale]);
    for (const source of [...localeSources, ...(item.aliases ?? [])]) {
      exact.set(normalizeLookupValue(source), target);
    }
  }

  const patterns: PatternTranslation[] = [];
  const fragments: FragmentTranslation[] = [];
  for (const [source, target] of exact) {
    if (source.includes("{value}")) {
      const parts = source.split("{value}");
      // 「{value}時間」「{value}分」「{value}日」の {value} は数値だけに当てる。
      // 何でも拾うと、特典名「フィリピン4店舗共通｜1時間100ポイント」が「{value}時間{value}」に当たり、
      // 「…｜1시간 100ポイント」のように名前の途中だけ訳されてしまう。
      const body = parts.map((part, index) => {
        const literal = escapeRegExp(part);
        if (index === parts.length - 1) return literal;
        const capture = /^(?:時間|分|日)/.test(parts[index + 1]) ? "(\\s*[-+]?[\\d.,]+\\s*)" : "(.*?)";
        return `${literal}${capture}`;
      }).join("");
      patterns.push({
        regex: new RegExp(`^${body}$`, "s"),
        target,
        literalLength: source.replaceAll("{value}", "").length,
      });
      continue;
    }
    if (source !== target && source.length >= 12 && /[ぁ-んァ-ヶ]/.test(source)) {
      const flexibleWhitespace = source.split(/\s+/).map(escapeRegExp).join("\\s+");
      fragments.push({ regex: new RegExp(flexibleWhitespace, "g"), target, sourceLength: source.length });
    }
  }
  patterns.sort((a, b) => b.literalLength - a.literalLength);
  fragments.sort((a, b) => b.sourceLength - a.sourceLength);

  const patternTranslation = (source: string, depth = 0): string | undefined => {
    for (const pattern of patterns) {
      const match = source.match(pattern.regex);
      if (!match) continue;
      let capture = 1;
      const translated = pattern.target.replace(/\{value\}|\{值\}/g, () => {
        const captured = match[capture++] ?? "";
        const normalized = normalizeLookupValue(captured);
        const known = exact.get(normalized)
          ?? (depth === 0 ? patternTranslation(normalized, 1) : undefined);
        if (known !== undefined) return known;
        // 名称・自由入力に訳がなくても、周囲の既知UIまで原文へ戻さない。
        return captured;
      });
      return translated;
    }
    return undefined;
  };

  // content: 特典の説明など、管理画面で書かれた本文（data-i18n-content の中）。
  return (value: string, options: { content?: boolean } = {}): string => {
    const leading = value.match(/^\s*/)?.[0] ?? "";
    const trailing = value.match(/\s*$/)?.[0] ?? "";
    const core = value.slice(leading.length, value.length - trailing.length || undefined);
    if (!core) return value;
    const lookupCore = normalizeLookupValue(core);

    const direct = exact.get(lookupCore);
    // 訳が原文と同じ（ja 表示など）なら原文をそのまま返し、&nbsp; 等の意図した空白を辞書の通常スペースで潰さない。
    if (direct !== undefined) return translatedValue(locale, normalizeLookupValue(direct) === lookupCore ? value : `${leading}${direct}${trailing}`, true);

    const grant = lookupCore.match(/^(.+?)さんへ(\d[\d,]*(?:\.\d+)?)ptを付与しました$/);
    if (grant && locale !== "ja") {
      const [, name, points] = grant;
      const translated = locale === "en"
        ? `Granted ${points}pt to ${name}`
        : locale === "zh"
          ? `已向${name}发放${points}pt`
          : locale === "hk"
            ? `已向${name}發放${points}pt`
            : `${name}에게 ${points}pt를 지급했습니다`;
      return translatedValue(locale, `${leading}${translated}${trailing}`, true);
    }

    // {value} 入りの訳は1行の UI 文言向け。改行を含む本文（特典の説明など）に当てると、
    // 空白を潰した形で照合するため改行が消え、本文の一部も UI の訳に置き換わってしまうので当てない。
    const translatedPattern = options.content || /\n/.test(core) ? undefined : patternTranslation(lookupCore);
    if (translatedPattern !== undefined) {
      // 訳しても原文と同じ（ja 表示など）なら原文を返し、改行や空白を保つ。
      if (normalizeLookupValue(translatedPattern) === lookupCore) return translatedValue(locale, value, true);
      return translatedValue(locale, `${leading}${translatedPattern}${trailing}`, true);
    }

    let translatedCore = core;
    for (const fragment of fragments) {
      translatedCore = translatedCore.replace(fragment.regex, () => fragment.target);
    }
    if (translatedCore !== core) return translatedValue(locale, `${leading}${translatedCore}${trailing}`, true);
    return translatedValue(locale, value, false);
  };
}

export function GlobalI18nBridge({ locale, trustedValues, children }: { locale: Locale; trustedValues?: string[]; children: ReactNode }) {
  const textSources = useRef(new WeakMap<Text, string>());
  const textApplied = useRef(new WeakMap<Text, string>());
  const attributeSources = useRef(new WeakMap<Element, Map<string, string>>());
  const attributeApplied = useRef(new WeakMap<Element, Map<string, string>>());
  // document.title は Next が差し替えるため、原文（ja）と直近に適用した訳を保持して自己更新ループを防ぐ。
  const titleSource = useRef<string | null>(null);
  const titleApplied = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let observer: MutationObserver | null = null;
    let localeChangeTimer: ReturnType<typeof setTimeout> | null = null;
    let startTimer: ReturnType<typeof setTimeout> | null = null;
    let idleCallback: number | null = null;
    let localeChanging = true;
    if (!document.documentElement.dataset.i18nPending || locale !== "ja") {
      document.documentElement.dataset.i18nPending = locale;
    }

    const startTranslation = async () => {
      if (cancelled) return;
      const generated = locale === "ja"
        ? {} as TranslationMap
        : await loaders[locale]().catch(() => ({} as TranslationMap));
      if (cancelled) return;
      const translate = compileTranslator(locale, generated, trustedValues);

      const syncTitle = () => {
        const current = document.title;
        if (current !== titleApplied.current) titleSource.current = current;
        const source = titleSource.current ?? current;
        const next = locale === "ja" ? source : translate(source);
        titleApplied.current = next;
        if (current !== next) document.title = next;
      };

      const translateTextNode = (node: Text) => {
        // <title> は syncTitle が一元管理する（ノード単位の訳と二重に適用しない）。
        if (node.parentElement?.tagName === "TITLE") return;
        const current = node.data;
        const lastApplied = textApplied.current.get(node);
        let source = textSources.current.get(node);
        if (source === undefined) {
          source = current;
          textSources.current.set(node, source);
        } else if (localeChanging && lastApplied !== undefined && current !== lastApplied) {
          source = current;
          textSources.current.set(node, source);
        } else if (!localeChanging && lastApplied !== undefined && current !== lastApplied) {
          source = current;
          textSources.current.set(node, source);
        }
        const next = translate(source, { content: Boolean(node.parentElement?.closest("[data-i18n-content]")) });
        textApplied.current.set(node, next);
        if (current !== next) node.data = next;
      };

      const translateAttribute = (element: Element, attribute: string) => {
        const current = element.getAttribute(attribute);
        if (current === null) return;
        let sources = attributeSources.current.get(element);
        let applied = attributeApplied.current.get(element);
        if (!sources) {
          sources = new Map();
          attributeSources.current.set(element, sources);
        }
        if (!applied) {
          applied = new Map();
          attributeApplied.current.set(element, applied);
        }
        let source = sources.get(attribute);
        if (source === undefined) {
          source = current;
          sources.set(attribute, source);
        } else if (localeChanging && applied.has(attribute) && current !== applied.get(attribute)) {
          source = current;
          sources.set(attribute, source);
        } else if (!localeChanging && applied.has(attribute) && current !== applied.get(attribute)) {
          source = current;
          sources.set(attribute, source);
        }
        const next = translate(source);
        applied.set(attribute, next);
        if (current !== next) element.setAttribute(attribute, next);
      };

      const translateTree = (root: Node) => {
        if (root.nodeType === Node.TEXT_NODE) {
          translateTextNode(root as Text);
          return;
        }
        if (root.nodeType !== Node.ELEMENT_NODE) return;
        const element = root as Element;
        if (element.matches("script, style, pre, code, [data-no-translate]")) return;
        for (const attribute of TRANSLATABLE_ATTRIBUTES) translateAttribute(element, attribute);
        const walker = document.createTreeWalker(
          element,
          NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
          {
            acceptNode(node) {
              if (node.nodeType === Node.ELEMENT_NODE && (node as Element).matches("script, style, pre, code, [data-no-translate]")) {
                return NodeFilter.FILTER_REJECT;
              }
              return NodeFilter.FILTER_ACCEPT;
            },
          },
        );
        let node = walker.nextNode();
        while (node) {
          if (node.nodeType === Node.TEXT_NODE) translateTextNode(node as Text);
          else {
            for (const attribute of TRANSLATABLE_ATTRIBUTES) translateAttribute(node as Element, attribute);
          }
          node = walker.nextNode();
        }
      };

      translateTree(document.documentElement);
      syncTitle();

      observer = new MutationObserver((records) => {
        for (const record of records) {
          if (record.type === "characterData") {
            const parent = record.target.parentElement;
            if (parent?.closest("[data-no-translate]")) continue;
            translateTextNode(record.target as Text);
          }
          if (record.type === "attributes") {
            const el = record.target as Element;
            if (el.closest("[data-no-translate]")) continue;
            translateAttribute(el, record.attributeName ?? "");
          }
          for (const node of record.addedNodes) translateTree(node);
        }
        syncTitle();
      });
      observer.observe(document.documentElement, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: [...TRANSLATABLE_ATTRIBUTES],
      });

      document.documentElement.dataset.i18nLocale = locale;
      delete document.documentElement.dataset.i18nPending;

      localeChangeTimer = setTimeout(() => { localeChanging = false; }, 500);
    };

    // The bridge mutates React-owned DOM, so it must wait until selective hydration finishes.
    if ("requestIdleCallback" in window) {
      idleCallback = window.requestIdleCallback(startTranslation, { timeout: 500 });
    } else {
      startTimer = setTimeout(startTranslation, 50);
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
      if (idleCallback !== null) window.cancelIdleCallback(idleCallback);
      if (startTimer) clearTimeout(startTimer);
      if (localeChangeTimer) clearTimeout(localeChangeTimer);
    };
  }, [locale, trustedValues]);

  return children;
}
