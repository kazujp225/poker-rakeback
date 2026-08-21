import type { Locale } from "@/lib/i18n";

export const DYNAMIC_TARGET_LOCALES = ["en", "zh", "hk", "ko"] as const;
// Bump when catalog or pattern translations change so stored fallbacks can be rebuilt.
export const DYNAMIC_TRANSLATION_VERSION = 5 as const;

export type DynamicTargetLocale = (typeof DYNAMIC_TARGET_LOCALES)[number];
export type DynamicTextFields = Record<string, string | null>;
export type DynamicTranslationBundle = {
  version: typeof DYNAMIC_TRANSLATION_VERSION;
  source: DynamicTextFields;
} & Record<DynamicTargetLocale, DynamicTextFields>;

export const UNTRANSLATED_FALLBACK: Record<DynamicTargetLocale, string> = {
  en: "This content is not available in English.",
  zh: "此内容暂无简体中文版本。",
  hk: "此內容暫無繁體中文版本。",
  ko: "이 콘텐츠는 한국어로 제공되지 않습니다.",
};

const JAPANESE_SCRIPT = /[\u3005\u3006\u3041-\u3096\u309d-\u309f\u30a1-\u30fa\u30fc-\u30ff\u31f0-\u31ff\u3400-\u9fff\uf900-\ufaff\uff66-\uff9f]/;
const JAPANESE_KANA = /[\u3041-\u3096\u309d-\u309f\u30a1-\u30fa\u30fc-\u30ff\u31f0-\u31ff\uff66-\uff9f]/;
const NATIVE_LANGUAGE_LABELS = new Set(["简", "繁", "简体中文", "繁體中文"]);
const PROTECTED_TOKEN = /\{[A-Za-z_][A-Za-z0-9_.-]*\}|\[[A-Za-z0-9_-]+:[A-Za-z0-9_.:/?&=%+#-]+\]|https?:\/\/[^\s<>"']+/g;
const URL_TRAILING_PUNCTUATION = /[.,;:!?。、，；：！？)\]}>）］｝】」』》〉]+$/u;
const trustedDynamicTargets = new Map<DynamicTargetLocale, Set<string>>(
  DYNAMIC_TARGET_LOCALES.map((locale) => [locale, new Set()]),
);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTextFields(value: unknown): value is DynamicTextFields {
  return isRecord(value) && Object.values(value).every((item) => item === null || typeof item === "string");
}

export function hasJapaneseText(value: string): boolean {
  return JAPANESE_SCRIPT.test(value);
}

export function hasLocaleResidual(locale: DynamicTargetLocale, value: string): boolean {
  return (locale === "en" || locale === "ko" ? JAPANESE_SCRIPT : JAPANESE_KANA).test(value);
}

function collectProtectedTokens(value: string): string[] {
  return (value.match(PROTECTED_TOKEN) ?? [])
    .map((token) => {
      if (!token.startsWith("http")) return token;
      const stripped = token.replace(URL_TRAILING_PUNCTUATION, "");
      try {
        return new URL(stripped).href;
      } catch {
        return stripped;
      }
    });
}

export function hasSameProtectedTokens(source: string, target: string): boolean {
  const sourceTokens = collectProtectedTokens(source).sort();
  const targetTokens = collectProtectedTokens(target).sort();
  return sourceTokens.length === targetTokens.length
    && sourceTokens.every((token, index) => token === targetTokens[index]);
}

export function untranslatedDynamicTarget(locale: DynamicTargetLocale, source: string): string {
  return [UNTRANSLATED_FALLBACK[locale], ...collectProtectedTokens(source)].join(" ");
}

export function trustLocalizedTarget(locale: Locale, target: string): string {
  if (locale !== "ja") trustedDynamicTargets.get(locale)?.add(target.trim());
  return target;
}

function isTrustedLocalizedTarget(locale: DynamicTargetLocale, value: string): boolean {
  const trusted = trustedDynamicTargets.get(locale);
  const normalized = value.trim();
  if (!trusted || trusted.size === 0) return false;
  if (trusted.has(normalized)) return true;
  let remainder = normalized;
  for (const target of [...trusted].filter((item) => item.length >= 2).sort((a, b) => b.length - a.length)) {
    remainder = remainder.replaceAll(target, "");
  }
  return !hasJapaneseText(remainder);
}

export function isValidDynamicTarget(
  locale: DynamicTargetLocale,
  source: string,
  target: unknown,
): target is string {
  return typeof target === "string"
    && target.length > 0
    && !hasLocaleResidual(locale, target)
    && hasSameProtectedTokens(source, target);
}

export function applyUntranslatedFallback(locale: Locale, value: string, matched: boolean): string {
  if (
    locale === "ja" ||
    NATIVE_LANGUAGE_LABELS.has(value.trim()) ||
    isTrustedLocalizedTarget(locale, value)
  ) return value;
  const hasResidual = matched ? hasLocaleResidual(locale, value) : hasJapaneseText(value);
  if (!hasResidual) return value;
  const leading = value.match(/^\s*/)?.[0] ?? "";
  const trailing = value.match(/\s*$/)?.[0] ?? "";
  return `${leading}${untranslatedDynamicTarget(locale, value.trim())}${trailing}`;
}

export function parseDynamicTranslations(value: unknown): DynamicTranslationBundle | null {
  if (!isRecord(value) || value.version !== DYNAMIC_TRANSLATION_VERSION || !isTextFields(value.source)) return null;
  for (const locale of DYNAMIC_TARGET_LOCALES) {
    if (!isTextFields(value[locale])) return null;
  }
  return value as DynamicTranslationBundle;
}

export function resolveDynamicField(
  source: DynamicTextFields,
  translations: unknown,
  locale: Locale,
  field: string,
): string | null {
  const original = source[field] ?? null;
  if (original === null || locale === "ja") return original;

  const bundle = parseDynamicTranslations(translations);
  const translated = bundle?.source[field] === original ? bundle[locale][field] : null;
  if (isValidDynamicTarget(locale, original, translated)) return trustLocalizedTarget(locale, translated);
  if (!hasJapaneseText(original)) return original;
  return trustLocalizedTarget(locale, untranslatedDynamicTarget(locale, original));
}

export function resolveDynamicFields(
  source: DynamicTextFields,
  translations: unknown,
  locale: Locale,
): DynamicTextFields {
  return Object.fromEntries(
    Object.keys(source).map((field) => [field, resolveDynamicField(source, translations, locale, field)]),
  );
}

export function dynamicTranslationsAreCurrent(
  source: DynamicTextFields,
  translations: unknown,
): boolean {
  const fields = Object.entries(source);
  const bundle = parseDynamicTranslations(translations);
  if (!bundle) {
    return fields.every(([, original]) => !original || !hasJapaneseText(original));
  }
  return fields.every(([field, original]) => {
    if (original === null || original === "") {
      const empty = (value: string | null | undefined) => value === null || value === undefined || value === "";
      return empty(bundle.source[field])
        && DYNAMIC_TARGET_LOCALES.every((locale) => empty(bundle[locale][field]));
    }
    if (bundle.source[field] !== original) return false;
    return DYNAMIC_TARGET_LOCALES.every((locale) => {
      const target = bundle[locale][field];
      return isValidDynamicTarget(locale, original, target);
    });
  });
}

export function mergeDynamicTranslations(
  current: unknown,
  next: DynamicTranslationBundle,
): DynamicTranslationBundle {
  const existing = parseDynamicTranslations(current);
  if (!existing) return next;
  return {
    version: DYNAMIC_TRANSLATION_VERSION,
    source: { ...existing.source, ...next.source },
    en: { ...existing.en, ...next.en },
    zh: { ...existing.zh, ...next.zh },
    hk: { ...existing.hk, ...next.hk },
    ko: { ...existing.ko, ...next.ko },
  };
}

export function remapDynamicTranslations(
  translations: unknown,
  fields: Record<string, string>,
): DynamicTranslationBundle | null {
  const bundle = parseDynamicTranslations(translations);
  if (!bundle) return null;
  const remap = (values: DynamicTextFields): DynamicTextFields => Object.fromEntries(
    Object.entries(fields).map(([target, source]) => [target, values[source] ?? null]),
  );
  return {
    version: DYNAMIC_TRANSLATION_VERSION,
    source: remap(bundle.source),
    en: remap(bundle.en),
    zh: remap(bundle.zh),
    hk: remap(bundle.hk),
    ko: remap(bundle.ko),
  };
}
