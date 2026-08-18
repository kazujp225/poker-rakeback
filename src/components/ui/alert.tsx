import { cn } from "@/lib/cn";
import {
  SEMANTIC_TONE_STYLES,
  type SemanticTone,
} from "@/lib/theme";

type Tone = Exclude<SemanticTone, "neutral">;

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
      role={tone === "danger" ? "alert" : "status"}
      aria-live={tone === "danger" ? "assertive" : "polite"}
      aria-atomic="true"
      data-tone={tone}
      className={cn(
        "ui-alert rounded-[2px] border border-l-[3px] p-3 text-[14px]",
        className
      )}
      style={SEMANTIC_TONE_STYLES[tone]}
    >
      {title && <p className="font-bold mb-1">{title}</p>}
      <div>{children}</div>
    </div>
  );
}
