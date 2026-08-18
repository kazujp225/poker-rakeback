import { INK, SURFACE_MUTED, headingEn } from "@/lib/theme";

export function SectionIntro({
  id,
  title,
  body,
  dark = false,
}: {
  id: string;
  title: string;
  body: string;
  dark?: boolean;
}) {
  const fg = dark ? "#fff" : INK;

  return (
    <div id={id} className="relative scroll-mt-20 px-5 pb-6 pt-8">
      <h2 className="text-[clamp(34px,10vw,52px)]" style={{ ...headingEn, color: INK }}>
        {title}
      </h2>
      <p className="mt-3 max-w-[32rem] text-[13px] leading-7" style={{ color: INK, opacity: 0.82 }}>
        {body}
      </p>
    </div>
  );
}
