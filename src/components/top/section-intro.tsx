import { INK, PINK, YELLOW, headingEn } from "@/lib/theme";

export function SectionIntro({
  id,
  label,
  title,
  body,
  accent = PINK,
  dark = false,
}: {
  id: string;
  label: string;
  title: string;
  body: string;
  accent?: string;
  dark?: boolean;
}) {
  const fg = dark ? "#fff" : INK;

  return (
    <div id={id} className="relative px-5 pt-8 pb-6">
      <h2 className="text-[clamp(34px,10vw,52px)]" style={{ ...headingEn, color: dark ? YELLOW : INK }}>
        {title}
      </h2>
      <p className="mt-3 max-w-[32rem] text-[13px] leading-7" style={{ color: fg, opacity: dark ? 0.78 : 0.82 }}>
        {body}
      </p>
    </div>
  );
}
