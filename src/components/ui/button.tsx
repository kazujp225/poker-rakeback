import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";
export type ButtonSize = "sm" | "md" | "lg";

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
};

const base =
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[8px] font-bold transition-all select-none disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)] focus-visible:ring-offset-2";

const variants: Record<ButtonVariant, string> = {
  primary:
    "bg-[color:var(--accent)] text-black font-black border border-[color:var(--accent)] hover:bg-[#EAB308] active:bg-[#CA8A04] shadow-md shadow-yellow-500/20",
  secondary:
    "bg-yellow-500/10 text-[color:var(--accent-ink)] border border-yellow-500/40 hover:bg-yellow-500/20",
  danger: "bg-[#dc1e32] text-white border border-[#dc1e32] hover:bg-[#bd192b] hover:border-[#bd192b]",
  ghost: "bg-transparent text-[color:var(--ink-1)] hover:bg-[color:var(--surface-4)]",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-9 px-3 text-[13px]",
  md: "h-11 px-4 text-[14px]",
  lg: "h-14 px-5 text-[15px]",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", fullWidth, className, ...props },
  ref
) {
  return (
    <button
      ref={ref}
      className={cn(base, variants[variant], sizes[size], fullWidth && "w-full", className)}
      {...props}
    />
  );
});
