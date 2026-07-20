import { cn } from "@/lib/cn";

export type StatusTone = "neutral" | "info" | "success" | "warning" | "danger";

const tones: Record<StatusTone, string> = {
  neutral: "bg-[#22262E] text-[#9CA3AF]",
  info: "bg-[#1E2A4A] text-[#93B5FF]",
  success: "bg-[#dff5e6] text-[#00772f]",
  warning: "bg-[#f0f0f0] text-[#555555]",
  danger: "bg-[#fbe0e4] text-[#a51826]",
};

export function StatusTag({
  children,
  tone = "neutral",
  className,
}: {
  children: React.ReactNode;
  tone?: StatusTone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "ui-status-tag inline-flex h-6 shrink-0 items-center whitespace-nowrap px-2 rounded-[1px] text-[12px] font-bold leading-none",
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}
