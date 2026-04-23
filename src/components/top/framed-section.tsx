import type { ReactNode } from "react";
import { INK } from "@/lib/theme";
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
        className="relative mx-auto max-w-[760px] overflow-hidden rounded-[28px] border"
        style={{ background, borderColor: dark ? "rgba(255,255,255,0.18)" : INK, boxShadow: "0 10px 30px rgba(26,26,26,0.06)" }}
      >
        <SectionIntro id={id} title={title} body={body} dark={dark} />
        <div className="px-5 pb-6">{children}</div>
      </div>
    </section>
  );
}
