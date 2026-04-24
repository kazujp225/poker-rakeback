import type { ReactNode } from "react";
import { BORDER } from "@/lib/theme";
import { SectionIntro } from "./section-intro";

export function FramedSection({
  id,
  title,
  body,
  background,
  children,
  dark = false,
}: {
  id: string;
  title: string;
  body: string;
  background: string;
  children: ReactNode;
  dark?: boolean;
}) {
  return (
    <section className="relative px-4 py-4">
      <div
        className="relative mx-auto max-w-[760px] overflow-hidden rounded-[7px] border"
        style={{ background, borderColor: dark ? "rgba(255,255,255,0.03)" : BORDER, boxShadow: "0 10px 30px rgba(0,0,0,0.3)" }}
      >
        <SectionIntro id={id} title={title} body={body} dark={dark} />
        <div className="px-5 pb-6">{children}</div>
      </div>
    </section>
  );
}
