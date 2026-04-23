import { cn } from "@/lib/cn";

type Tone = "info" | "success" | "warning" | "danger";

const tones: Record<Tone, string> = {
  info: "bg-[#e3ecfd] border-[#2864f0] text-[#1e46aa]",
  success: "bg-[#dff5e6] border-[#00963c] text-[#00772f]",
  warning: "bg-[#fff4d6] border-[#ffb91e] text-[#a86600]",
  danger: "bg-[#fbe0e4] border-[#dc1e32] text-[#a51826]",
};

export function Alert({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: Tone;
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "border-l-[3px] rounded-[2px] p-3 text-[14px]",
        tones[tone],
        className
      )}
    >
      {title && <p className="font-bold mb-1">{title}</p>}
      <div>{children}</div>
    </div>
  );
}
