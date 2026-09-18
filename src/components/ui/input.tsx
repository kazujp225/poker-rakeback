"use client";

import { Children, cloneElement, forwardRef, isValidElement, useId, type ReactElement, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

const inputBase =
  "w-full h-11 px-3 text-ellipsis text-[16px] text-[color:var(--ink-1)] placeholder-[#8c8989] bg-[color:var(--surface-4)] rounded-[8px] border border-[color:var(--surface-5)] focus:outline-none focus:border-[color:var(--accent)] focus:ring-1 focus:ring-[color:var(--accent)] disabled:bg-[color:var(--surface-5)] disabled:cursor-not-allowed";

/**
 * 数値入力の先頭の余分な 0（"05" など）を消す。
 * 数値 state では空欄が即 0 に戻り、続けて打つと "05" になる。React は "05" と 5 を同値とみなして
 * 表示を直さないため、onChange の前に DOM の値を正規化する。"0" / "0.5" / "-0" はそのまま。
 */
export function normalizeNumberInput(input: Pick<HTMLInputElement, "type" | "value">) {
  if (input.type !== "number") return;
  const normalized = input.value.replace(/^(-?)0+(?=\d)/, "$1");
  if (normalized !== input.value) input.value = normalized;
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, onChange, ...props }, ref) {
    return (
      <input
        ref={ref}
        className={cn(inputBase, className)}
        onChange={(event) => {
          normalizeNumberInput(event.currentTarget);
          onChange?.(event);
        }}
        {...props}
      />
    );
  }
);

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, ...props }, ref) {
    // 長い選択肢が狭い画面でグリフ途中で切れ、矢印まで潰すため省略記号で切る。
    return (
      <select
        ref={ref}
        className={cn(inputBase, "appearance-none min-w-0 overflow-hidden text-ellipsis whitespace-nowrap pr-8 bg-[length:14px_14px] bg-no-repeat bg-[position:right_12px_center] bg-[image:url('data:image/svg+xml;utf8,<svg xmlns=\\'http://www.w3.org/2000/svg\\' viewBox=\\'0 0 20 20\\'><path fill=\\'%238c8989\\' d=\\'M5 8l5 5 5-5z\\'/></svg>')]", className)}
        {...props}
      />
    );
  }
);

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...props }, ref) {
    return <textarea ref={ref} className={cn(inputBase, "h-auto min-h-[88px] py-2 leading-6", className)} {...props} />;
  }
);

export function FieldLabel({ children, required, htmlFor }: { children: React.ReactNode; required?: boolean; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="block text-[14px] text-[color:var(--ink)] font-bold text-[color:var(--ink-1)] mb-1">
      {children}
      {required && <span className="text-[#dc1e32] ml-1">*</span>}
    </label>
  );
}

export function FieldHelp({ children, error }: { children: React.ReactNode; error?: boolean }) {
  return (
    <p className={cn("mt-1 text-[12px]", error ? "text-[#dc1e32]" : "text-[color:var(--ink-4)]")}>{children}</p>
  );
}

export function FormRow({ children, className }: { children: React.ReactNode; className?: string }) {
  const generatedId = useId();
  const elements = Children.toArray(children);
  const controls = elements.filter((child): child is ReactElement<{ id?: string }> =>
    isValidElement<{ id?: string }>(child) &&
    (child.type === Input || child.type === Select || child.type === Textarea ||
      child.type === "input" || child.type === "select" || child.type === "textarea"),
  );
  // 単一入力の標準フォームでは、見た目のラベルを実際の入力にも関連付ける。
  // 複数入力・独自レイアウトの行には明示的なhtmlFor/idを使う。
  const controlId = controls.length === 1 ? controls[0].props.id ?? generatedId : undefined;
  return (
    <div className={cn("mb-4", className)}>
      {elements.map((child) => {
        if (!controlId || !isValidElement<{ id?: string; htmlFor?: string }>(child)) return child;
        if (child.type === FieldLabel) return cloneElement(child, { htmlFor: child.props.htmlFor ?? controlId });
        if (child === controls[0]) return cloneElement(child, { id: controlId });
        return child;
      })}
    </div>
  );
}
