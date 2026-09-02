"use client";

import Link from "next/link";
import { use, useEffect, useState, useTransition } from "react";
import { useSession } from "next-auth/react";
import { submitContact } from "@/lib/actions/contact";
import { BORDER, INK, PINK, inputCls, DARK, ACCENT } from "@/lib/theme";

export default function PromotionContactPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { data: session } = useSession();
  const [promotionTitle, setPromotionTitle] = useState("広告へのお問い合わせ");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    fetch(`/api/content/${id}`, { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((item: { title?: string; kind?: string } | null) => {
        if (item?.kind === "ad" && item.title) setPromotionTitle(item.title);
      })
      .catch(() => undefined);
  }, [id]);

  useEffect(() => {
    if (!session?.user) return;
    setName(session.user.name ?? "");
    setEmail(session.user.email ?? "");
  }, [session?.user]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    startTransition(async () => {
      const result = await submitContact({
        name,
        email,
        message,
        subject: `広告問い合わせ: ${promotionTitle}`,
        promotionId: id,
        promotionTitle,
      });
      if (result.success) setDone(true);
      else setError(result.error ?? "送信に失敗しました");
    });
  }

  return (
    <main className="min-h-[100dvh] bg-[color:var(--canvas)] px-4 pb-16 pt-6" style={{ color: INK }}>
      <div className="mx-auto max-w-[640px]">
        <Link
          href={`/promotions/${id}`}
          className="inline-flex min-h-11 items-center text-[12px] font-black"
          style={{ color: PINK }}
        >
          ← 広告詳細へ戻る
        </Link>

        <header className="mt-5 border-b pb-6" style={{ borderColor: BORDER }}>
          <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
            CONTACT
          </p>
          <h1 className="mt-2 text-[30px] font-black">広告主へ問い合わせ</h1>
          <p className="mt-2 text-[14px] leading-6 opacity-65">{promotionTitle}</p>
        </header>

        {done ? (
          <section className="mt-8 rounded-[6px] border p-6 text-center" style={{ borderColor: BORDER }} aria-live="polite">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-full text-[26px] font-black" style={{ background: `color-mix(in srgb, var(--accent) 13%, transparent)`, color: PINK }}>
              ✓
            </div>
            <h2 className="mt-4 text-[20px] font-black">お問い合わせを受け付けました</h2>
            <p className="mt-2 text-[13px] opacity-65">担当者からの連絡をお待ちください。</p>
            <Link href={`/promotions/${id}`} className="mt-6 inline-flex min-h-11 items-center rounded-full px-6 text-[13px] font-black" style={{ background: ACCENT, color: DARK }}>
              広告詳細へ戻る
            </Link>
          </section>
        ) : (
          <form onSubmit={submit} className="mt-8 space-y-5 rounded-[6px] border p-5 sm:p-6" style={{ borderColor: BORDER }}>
            <ContactField label="お名前" id="contact-name" error={false}>
              <input id="contact-name" value={name} onChange={(event) => setName(event.target.value)} className={inputCls} style={{ borderColor: BORDER, background: "transparent", color: INK }} autoComplete="name" required />
            </ContactField>
            <ContactField label="メールアドレス" id="contact-email" error={false}>
              <input id="contact-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} className={inputCls} style={{ borderColor: BORDER, background: "transparent", color: INK }} autoComplete="email" required />
            </ContactField>
            <ContactField label="お問い合わせ内容" id="contact-message" error={Boolean(error)}>
              <textarea id="contact-message" value={message} onChange={(event) => setMessage(event.target.value)} rows={7} minLength={10} maxLength={2000} className={inputCls} style={{ borderColor: error ? "#dc1e32" : BORDER, background: "transparent", color: INK, resize: "vertical" }} required aria-describedby={error ? "contact-error" : undefined} />
            </ContactField>
            {error && <p id="contact-error" className="text-[12px] font-bold text-[color:var(--tone-danger-ink)]" role="alert">{error}</p>}
            <button type="submit" disabled={isPending} className="min-h-12 w-full rounded-full px-6 text-[14px] font-black disabled:opacity-50" style={{ background: ACCENT, color: DARK }}>
              {isPending ? "送信中..." : "送信する"}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}

function ContactField({ label, id, error, children }: { label: string; id: string; error: boolean; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-[11px] font-black" style={{ color: error ? "var(--tone-danger-ink)" : PINK }}>
        {label} <span aria-hidden="true">*</span>
      </label>
      {children}
    </div>
  );
}
