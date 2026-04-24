import { cn } from "@/lib/cn";

type Tone = "info" | "success" | "warning" | "danger";

const tones: Record<Tone, string> = {
  info: "bg-[#1E2A4A] border-[#3B72E8] text-[#93B5FF]",
  success: "bg-[#1A3A2A] border-[#00963c] text-[#4ADE80]",
  warning: "bg-[#374151] border-[#4B5563] text-[#9CA3AF]",
  danger: "bg-[#3A1A1E] border-[#dc1e32] text-[#FCA5A5]",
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
