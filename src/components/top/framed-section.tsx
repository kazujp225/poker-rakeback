import Image from "next/image";
import type { CSSProperties, ReactNode } from "react";
import { INK } from "@/lib/theme";
import { SectionIntro } from "./section-intro";

export function FramedSection({
  id,
  label,
  title,
  body,
  accent,
  background,
  children,
  monkey,
  monkeyStyle,
  dark = false,
}: {
  id: string;
  label: string;
  title: string;
  body: string;
  accent: string;
  background: string;
  children: ReactNode;
  monkey?: string;
  monkeyStyle?: CSSProperties;
  dark?: boolean;
}) {
  return (
    <section className="relative px-4 py-4">
      <div
        className="relative mx-auto max-w-[760px] overflow-hidden rounded-[28px] border"
        style={{ background, borderColor: dark ? "rgba(255,255,255,0.18)" : INK, boxShadow: "0 10px 30px rgba(36,25,22,0.08)" }}
      >
        {monkey && (
          <span className="pointer-events-none absolute z-20 block" style={monkeyStyle} aria-hidden>
            <span className="ants-bob relative block h-full w-full">
              <Image src={monkey} alt="" fill unoptimized className="object-contain" />
            </span>
          </span>
        )}
        <SectionIntro id={id} label={label} title={title} body={body} accent={accent} dark={dark} />
        <div className="px-5 pb-6">{children}</div>
      </div>
    </section>
  );
}
