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
      <span
        className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.18em]"
        style={{ background: accent, color: accent === YELLOW ? INK : "#fff" }}
      >
        {label}
      </span>
      <h2 className="mt-3 text-[clamp(34px,10vw,52px)]" style={{ ...headingEn, color: dark ? YELLOW : INK }}>
        {title}
      </h2>
      <p className="mt-3 max-w-[32rem] text-[13px] leading-7" style={{ color: fg, opacity: dark ? 0.78 : 0.82 }}>
        {body}
      </p>
    </div>
  );
}
