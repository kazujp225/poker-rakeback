"use client";

import { useEffect, useRef, type ReactNode } from "react";
import type { Locale } from "@/lib/i18n";
import { UI_TRANSLATION_OVERRIDES } from "@/lib/ui-translation-overrides";

type TranslationMap = Record<string, string>;
type PatternTranslation = { regex: RegExp; target: string };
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
  return value.replace(/\s+/g, " ").trim();
}

function compileTranslator(locale: Locale, generated: TranslationMap) {
  const exact = new Map<string, string>();

  for (const [source, target] of Object.entries(generated)) {
    exact.set(normalizeLookupValue(source), target);
  }

  for (const item of UI_TRANSLATION_OVERRIDES) {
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
      const parts = source.split("{value}").map(escapeRegExp);
      patterns.push({ regex: new RegExp(`^${parts.join("(.*?)")}$`, "s"), target });
      continue;
    }
    if (source !== target && source.length >= 12 && /[ぁ-んァ-ヶ]/.test(source)) {
      const flexibleWhitespace = source.split(/\s+/).map(escapeRegExp).join("\\s+");
      fragments.push({ regex: new RegExp(flexibleWhitespace, "g"), target, sourceLength: source.length });
    }
  }
  patterns.sort((a, b) => b.regex.source.length - a.regex.source.length);
  fragments.sort((a, b) => b.sourceLength - a.sourceLength);

  return (value: string): string => {
    const leading = value.match(/^\s*/)?.[0] ?? "";
    const trailing = value.match(/\s*$/)?.[0] ?? "";
    const core = value.slice(leading.length, value.length - trailing.length || undefined);
    if (!core) return value;
    const lookupCore = normalizeLookupValue(core);

    const direct = exact.get(lookupCore);
    if (direct !== undefined) return `${leading}${direct}${trailing}`;

    for (const pattern of patterns) {
      const match = lookupCore.match(pattern.regex);
      if (!match) continue;
      let capture = 1;
      const translated = pattern.target.replace(/\{value\}|\{值\}/g, () => {
        const captured = match[capture++] ?? "";
        return exact.get(normalizeLookupValue(captured)) ?? captured;
      });
      return `${leading}${translated}${trailing}`;
    }

    let translatedCore = core;
    for (const fragment of fragments) {
      translatedCore = translatedCore.replace(fragment.regex, () => fragment.target);
    }
    if (translatedCore !== core) return `${leading}${translatedCore}${trailing}`;
    return value;
  };
}

export function GlobalI18nBridge({ locale, children }: { locale: Locale; children: ReactNode }) {
  const textSources = useRef(new WeakMap<Text, string>());
  const textApplied = useRef(new WeakMap<Text, string>());
  const attributeSources = useRef(new WeakMap<Element, Map<string, string>>());
  const attributeApplied = useRef(new WeakMap<Element, Map<string, string>>());
  const titleSource = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let observer: MutationObserver | null = null;
    let localeChangeTimer: ReturnType<typeof setTimeout> | null = null;
    let startTimer: ReturnType<typeof setTimeout> | null = null;
    let idleCallback: number | null = null;
    let localeChanging = true;

    const startTranslation = async () => {
      if (cancelled) return;
      const generated = await (locale === "ja" ? Promise.resolve({} as TranslationMap) : loaders[locale]());
      if (cancelled) return;
      const translate = compileTranslator(locale, generated);

      const translateTextNode = (node: Text) => {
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
        const next = translate(source);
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

      if (titleSource.current === null) titleSource.current = document.title;
      document.title = translate(titleSource.current);
      translateTree(document.body);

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
      });
      observer.observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: [...TRANSLATABLE_ATTRIBUTES],
      });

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
  }, [locale]);

  return children;
}
