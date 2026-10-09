"use client";

import { KEY_CONSENT_ITEMS, TERMS_PATH, TERMS_TITLE } from "@/lib/terms/banana-point";

const BOX = "mt-[0.2em] h-5 w-5 shrink-0 cursor-pointer rounded-[3px] accent-[color:var(--accent)]";

function TermsLink() {
  return (
    <a
      href={TERMS_PATH}
      target="_blank"
      rel="noopener noreferrer"
      className="font-bold underline underline-offset-2"
      style={{ color: "var(--accent-ink)" }}
    >
      {`「${TERMS_TITLE}」全文を読む`}
    </a>
  );
}

/**
 * 重要事項6項目への同意（会員登録時、またはこの版への同意がまだの会員の初回申し込み時）。
 * checked は同意した項目のキーの配列。
 */
export function KeyConsentChecklist({
  checked,
  onChange,
  disabled,
  error,
}: {
  checked: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  error?: string;
}) {
  const count = KEY_CONSENT_ITEMS.filter((item) => checked.includes(item.key)).length;
  const total = KEY_CONSENT_ITEMS.length;
  const all = count === total;

  return (
    <fieldset
      data-i18n-content
      className="rounded-[6px] border p-4 sm:p-5"
      style={{ borderColor: error ? "#dc1e32" : "rgba(var(--overlay-rgb),0.15)" }}
    >
      <legend className="px-1 text-[14px] font-black">会員限定特典の重要事項</legend>
      <p className="mb-3 text-[12px] leading-6 opacity-75">
        以下の重要事項をご確認のうえ、すべてにチェックしてください。
      </p>
      <ul className="space-y-3">
        {KEY_CONSENT_ITEMS.map((item, index) => (
          <li key={item.key}>
            <label className="flex cursor-pointer gap-3 text-[13px] leading-6 sm:text-[14px]">
              <input
                type="checkbox"
                className={BOX}
                checked={checked.includes(item.key)}
                disabled={disabled}
                onChange={(event) =>
                  onChange(event.target.checked ? [...checked, item.key] : checked.filter((key) => key !== item.key))
                }
                aria-label={`重要事項${index + 1}`}
              />
              <span className="min-w-0">{item.text}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-3" style={{ borderColor: "rgba(var(--overlay-rgb),0.1)" }}>
        <TermsLink />
        <p className="text-[12px] font-black tabular-nums" aria-live="polite" style={{ color: all ? "var(--accent-ink)" : undefined }}>
          {`同意状況 ${count}/${total}`}
        </p>
      </div>
      {error && <p className="mt-2 text-[12px] font-bold" style={{ color: "#dc1e32" }}>{error}</p>}
    </fieldset>
  );
}

/** チェック1つの同意（2回目以降の特典申し込み、ポイント利用申請など）。 */
export function SingleConsentCheckbox({
  text,
  checked,
  onChange,
  disabled,
  showTermsLink = true,
  label = "規約への同意",
}: {
  text: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  showTermsLink?: boolean;
  label?: string;
}) {
  return (
    <div data-i18n-content className="space-y-2">
      <label className="flex cursor-pointer gap-3 text-[13px] leading-6 sm:text-[14px]">
        <input
          type="checkbox"
          className={BOX}
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          aria-label={label}
        />
        <span className="min-w-0">{text}</span>
      </label>
      {showTermsLink && (
        <p className="pl-8 text-[12px]">
          <TermsLink />
        </p>
      )}
    </div>
  );
}

export function allKeyItemsChecked(checked: readonly string[]): boolean {
  return KEY_CONSENT_ITEMS.every((item) => checked.includes(item.key));
}
