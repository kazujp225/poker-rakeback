import { cn } from "@/lib/cn";

export type StatusTone = "neutral" | "info" | "success" | "warning" | "danger";

const tones: Record<StatusTone, string> = {
  neutral: "bg-[#f0f4fa] text-[#595959]",
  info: "bg-[#e3ecfd] text-[#1e46aa]",
  success: "bg-[#dff5e6] text-[#00772f]",
  warning: "bg-[#fff4d6] text-[#a86600]",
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
        "inline-flex items-center px-2 h-6 rounded-[6px] text-[12px] font-bold whitespace-nowrap",
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}
