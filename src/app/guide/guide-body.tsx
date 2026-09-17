"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ADMIN_GROUPS,
  CHECKOUT_STEPS,
  DEMO_ACCOUNTS,
  DESKTOP_SIZE,
  FAQ,
  MOBILE_SIZE,
  PLAYER_SCREENS,
  PLAYER_STEPS,
  POINT_TYPES,
  PUBLIC_SCREENS,
  ROLES,
  SHOP_SCREENS,
  type Role,
  type ScreenDoc,
} from "./guide-data";

type View = "m" | "d";

// 役割ごとの文字色。ダーク／ライトのどちらでも読めるトークンだけを使う。
const ROLE_INK: Record<string, string> = {
  all: "var(--ink-4)",
  player: "var(--accent-ink)",
  shop: "var(--info-ink)",
  admin: "var(--danger-ink)",
};

const LINE = "rgba(var(--overlay-rgb),0.10)";
const LINE_STRONG = "rgba(var(--overlay-rgb),0.18)";

/** 画像は <id>-m.webp / <id>-d.webp の対で用意されている。 */
function Shot({
  id,
  view,
  caption,
  alt,
  priority = false,
}: {
  id: string;
  view: View;
  caption?: string;
  alt: string;
  priority?: boolean;
}) {
  const size = view === "d" ? DESKTOP_SIZE : MOBILE_SIZE;
  return (
    <figure className="m-0 flex min-w-0 flex-col gap-2">
      <Image
        key={`${id}-${view}`}
        src={`/guide/${id}-${view}.webp`}
        alt={alt}
        width={size.w}
        height={size.h}
        priority={priority}
        sizes={view === "d" ? "(max-width: 900px) 92vw, 620px" : "(max-width: 640px) 70vw, 240px"}
        className="h-auto w-full rounded-[10px] border bg-[color:var(--canvas)]"
        style={{ borderColor: LINE_STRONG }}
      />
      {caption && (
        <figcaption className="text-[11.5px] leading-6 text-[color:var(--ink-4)]">{caption}</figcaption>
      )}
    </figure>
  );
}

function SectionHead({ eyebrow, title, lead }: { eyebrow: string; title: string; lead?: string }) {
  return (
    <div className="mb-7 border-b pb-4" style={{ borderColor: LINE }}>
      <p className="text-[11px] font-bold tracking-[0.22em] text-[color:var(--ink-4)]">{eyebrow}</p>
      <h2 className="mt-1.5 text-[21px] font-black text-[color:var(--ink)] sm:text-[26px]">{title}</h2>
      {lead && <p className="mt-2 max-w-[64ch] text-[14px] leading-7 text-[color:var(--ink-3)]">{lead}</p>}
    </div>
  );
}

function PathChip({ path }: { path: string }) {
  const isDynamic = path.includes("[");
  const cls =
    "inline-block max-w-full break-all rounded-[4px] border bg-[color:var(--surface-4)] px-2 py-0.5 font-mono text-[12px]";
  if (isDynamic) {
    return (
      <span className={`${cls} text-[color:var(--ink-4)]`} style={{ borderColor: LINE }}>
        {path}
      </span>
    );
  }
  return (
    <Link
      href={path}
      className={`${cls} text-[color:var(--ink-2)] transition-colors hover:border-[color:var(--accent)] hover:text-[color:var(--accent-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]`}
      style={{ borderColor: LINE }}
    >
      {path}
    </Link>
  );
}

/** 画面1件ぶんのカード。スクショ＋できることの箇条書き。 */
function ScreenCard({ doc, view, role }: { doc: ScreenDoc; view: View; role: Role }) {
  return (
    <article
      className={`grid items-start gap-5 border-t py-7 ${
        view === "d" ? "lg:grid-cols-[minmax(0,1fr)_620px]" : "sm:grid-cols-[minmax(0,1fr)_230px]"
      }`}
      style={{ borderColor: LINE }}
    >
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h3 className="text-[17px] font-black text-[color:var(--ink)]">{doc.title}</h3>
          <span className="text-[11px] font-bold tracking-[0.14em]" style={{ color: ROLE_INK[role] }}>
            {role === "player" ? "PLAYER" : role === "shop" ? "SHOP" : role === "admin" ? "ADMIN" : "PUBLIC"}
          </span>
        </div>

        <p className="text-[14px] leading-7 text-[color:var(--ink-2)]">{doc.summary}</p>

        <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[13.5px] leading-7 text-[color:var(--ink-3)]">
          {doc.points.map((p) => (
            <li key={p} className="relative pl-4">
              <span
                aria-hidden
                className="absolute left-0 top-[13px] h-px w-2"
                style={{ background: ROLE_INK[role] }}
              />
              {p}
            </li>
          ))}
        </ul>

        <div className="flex flex-wrap gap-1.5">
          <PathChip path={doc.path} />
        </div>
      </div>

      <div className={view === "d" ? "" : "max-w-[300px] sm:max-w-none"}>
        <Shot id={doc.id} view={view} alt={`${doc.title}の画面`} />
      </div>
    </article>
  );
}

function ViewToggle({ view, setView }: { view: View; setView: (v: View) => void }) {
  return (
    <div
      className="inline-flex overflow-hidden rounded-full border"
      style={{ borderColor: LINE_STRONG }}
      role="group"
      aria-label="画面サイズの切り替え"
    >
      {(
        [
          ["m", "スマホ"],
          ["d", "PC"],
        ] as const
      ).map(([v, label]) => {
        const active = view === v;
        return (
          <button
            key={v}
            type="button"
            onClick={() => setView(v)}
            aria-pressed={active}
            className="px-4 py-1.5 text-[13px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]"
            style={{
              background: active ? "var(--accent)" : "transparent",
              color: active ? "var(--canvas)" : "var(--ink-3)",
            }}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

export function GuideBody() {
  const [view, setView] = useState<View>("m");

  return (
    <>
      {/* ---------------- Hero ---------------- */}
      <header className="border-b pb-1 pt-12 sm:pt-16" style={{ borderColor: LINE }}>
        <p className="text-[12px] font-black tracking-[0.26em] text-[color:var(--accent-ink)]">HOW TO USE</p>
        <h1 className="mt-3 text-[30px] font-black leading-[1.15] text-[color:var(--ink)] sm:text-[44px]">
          使い方ガイド
        </h1>
        <p className="mt-5 max-w-[58ch] text-[15px] leading-8 text-[color:var(--ink-2)] sm:text-[16px]">
          海外ポーカールームでのプレイ（稼働）を記録し、稼働時間に応じたポイントを自動計算。
          たまったポイントは、その場でQRを見せるだけで宿泊・食事などの店舗サービスに使えます。
          スマホのブラウザだけで完結し、アプリのインストールは不要です。
        </p>

        <div className="mt-7 flex flex-wrap gap-2.5">
          {ROLES.map((r) => (
            <span
              key={r.key}
              className="inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[13px] text-[color:var(--ink-2)]"
              style={{ borderColor: LINE_STRONG }}
            >
              <i aria-hidden className="h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: ROLE_INK[r.key] }} />
              <b className="font-bold text-[color:var(--ink)]">{r.ja}</b>
            </span>
          ))}
        </div>
      </header>

      {/* ---------------- 表示切替 + アカウント ---------------- */}
      <div
        className="sticky top-0 z-20 -mx-4 mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6"
        style={{ borderColor: LINE, background: "color-mix(in srgb, var(--canvas) 92%, transparent)" }}
      >
        <span className="text-[11px] font-bold tracking-[0.18em] text-[color:var(--ink-4)]">画面サイズ</span>
        <ViewToggle view={view} setView={setView} />
        <span className="text-[12.5px] text-[color:var(--ink-3)]">
          {view === "m"
            ? "スマホで開いたときの画面を表示しています"
            : "パソコンで開いたときの画面を表示しています"}
        </span>
      </div>

      <div className="mt-8 border p-5" style={{ borderColor: LINE_STRONG, background: "var(--surface-2)" }}>
        <p className="text-[10.5px] font-bold tracking-[0.2em] text-[color:var(--ink-4)]">お試しアカウント</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[340px] border-collapse text-[13px]">
            <thead>
              <tr>
                {["役割", "ID（メールアドレス）", "パスワード"].map((h) => (
                  <th
                    key={h}
                    className="whitespace-nowrap border-b bg-[color:var(--surface-4)] px-3 py-2 text-left text-[11px] font-bold tracking-[0.14em] text-[color:var(--ink-3)]"
                    style={{ borderColor: LINE }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {DEMO_ACCOUNTS.map((a) => (
                <tr key={a.email}>
                  <td
                    className="whitespace-nowrap border-b px-3 py-2.5 font-bold"
                    style={{ borderColor: LINE, color: ROLE_INK[a.role] }}
                  >
                    {a.roleLabel}
                  </td>
                  {[a.email, a.password].map((v) => (
                    <td key={v} className="border-b px-3 py-2.5" style={{ borderColor: LINE }}>
                      <code className="whitespace-nowrap rounded-[3px] bg-[color:var(--surface-4)] px-1.5 py-0.5 font-mono text-[12.5px] text-[color:var(--ink)]">
                        {v}
                      </code>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[12.5px] leading-6 text-[color:var(--ink-3)]">
          ログイン画面は3つとも同じです。入力したIDから役割が自動判別され、それぞれの画面に入ります。
          店舗スタッフは1店舗専属なので、ログインするとその店舗のフロア管理画面から始まります。
        </p>
      </div>

      {/* ---------------- 01 役割 ---------------- */}
      <section className="mt-16">
        <SectionHead
          eyebrow="01 — ROLES"
          title="3つの役割"
          lead="ログイン画面は全員共通です。IDとパスワードを入れると、システムが役割を自動判別して、その人に必要な画面だけを表示します。役割を選ぶ操作はありません。"
        />

        <div className={`grid gap-7 ${view === "d" ? "" : "md:grid-cols-[220px_minmax(0,1fr)]"}`}>
          <div className={view === "d" ? "max-w-[620px]" : "max-w-[260px]"}>
            <Shot id="login" view={view} priority alt="ログイン画面" caption="ログイン画面（全ロール共通）" />
          </div>

          <div className="flex flex-col gap-5">
            <div
              className="grid gap-px border sm:grid-cols-3"
              style={{ borderColor: LINE, background: LINE }}
            >
              {ROLES.map((r) => (
                <div key={r.key} className="flex flex-col gap-3 p-5" style={{ background: "var(--surface-2)" }}>
                  <p className="text-[13px] font-bold tracking-[0.18em]" style={{ color: ROLE_INK[r.key] }}>
                    {r.en.toUpperCase()}
                  </p>
                  <h3 className="text-[16px] font-black text-[color:var(--ink)]">{r.ja}</h3>
                  <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[13.5px] leading-6 text-[color:var(--ink-3)]">
                    {r.items.map((it) => (
                      <li key={it} className="relative pl-4">
                        <span aria-hidden className="absolute left-0 top-[11px] h-px w-1.5 bg-[color:var(--ink-4)]" />
                        {it}
                      </li>
                    ))}
                  </ul>
                  <p
                    className="mt-1 break-words border-t pt-2.5 font-mono text-[11.5px] leading-6 text-[color:var(--ink-4)]"
                    style={{ borderColor: LINE }}
                  >
                    {r.nav}
                  </p>
                </div>
              ))}
            </div>

            <p className="border-l-2 border-[color:var(--tone-info-line)] bg-[color:var(--tone-info-bg)] px-4 py-3.5 text-[13.5px] leading-7 text-[color:var(--tone-info-ink)]">
              <b className="font-bold">店舗スタッフは1店舗専属です。</b>
              自店舗のデータしか見えません。複数店舗を横断して見られるのは管理者だけです。
            </p>
          </div>
        </div>
      </section>

      {/* ---------------- 02 プレイヤーの流れ ---------------- */}
      <section className="mt-16">
        <SectionHead
          eyebrow="02 — PLAYER FLOW"
          title="プレイヤーの使い方"
          lead="登録から実際にポイントを使うまでの流れです。①〜③の登録は段階制で、先に進むほどできることが増えます。仮登録だけでもログインして情報は見られます。"
        />

        <div className="flex flex-col">
          {PLAYER_STEPS.map((s, i) => (
            <div
              key={s.no}
              className={`grid grid-cols-[44px_minmax(0,1fr)] items-start gap-x-3.5 gap-y-2 border-t py-7 sm:gap-5 ${
                view === "d"
                  ? "lg:grid-cols-[58px_minmax(0,1fr)_620px]"
                  : "sm:grid-cols-[58px_minmax(0,1fr)_208px]"
              } ${i === PLAYER_STEPS.length - 1 ? "border-b" : ""}`}
              style={{ borderColor: LINE }}
            >
              <div className="pt-0.5 text-[30px] font-normal leading-none tabular-nums text-[color:var(--accent-ink)] sm:text-[38px]">
                {s.no}
              </div>

              <div className="flex min-w-0 flex-col gap-2.5">
                <h3 className="text-[16px] font-black text-[color:var(--ink)]">{s.title}</h3>
                <p className="text-[14px] leading-7 text-[color:var(--ink-3)]">{s.body}</p>

                {s.fields && (
                  <div className="flex flex-wrap gap-1.5">
                    {s.fields.map((f) => (
                      <span
                        key={f}
                        className="rounded-[3px] border border-dashed px-2 py-0.5 text-[12px] text-[color:var(--ink-3)]"
                        style={{ borderColor: LINE_STRONG }}
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                )}

                {s.paths && (
                  <div className="flex flex-wrap gap-1.5">
                    {s.paths.map((p) => (
                      <PathChip key={p} path={p} />
                    ))}
                  </div>
                )}
              </div>

              <div
                className={`col-start-2 mt-1 sm:mt-0 ${
                  view === "d" ? "lg:col-start-3" : "max-w-[300px] sm:col-start-3 sm:max-w-none"
                }`}
              >
                <Shot id={s.shotId} view={view} alt={s.title} caption={s.shotCaption} />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ---------------- 03 QR決済 ---------------- */}
      <section className="mt-16">
        <SectionHead
          eyebrow="03 — CHECKOUT"
          title="QRポイント決済の流れ"
          lead="プレイヤーがコードを見せ、スタッフが5ステップで確定します。申請や後日精算はありません。確定した瞬間に、購入記録・ポイント残高・在庫が同時に動きます。"
        />

        <div className={`grid gap-7 ${view === "d" ? "" : "md:grid-cols-[220px_minmax(0,1fr)]"}`}>
          <div className={view === "d" ? "max-w-[620px]" : "max-w-[260px]"}>
            <Shot
              id="shop-checkout"
              view={view}
              alt="店舗のQR会計画面"
              caption="店舗側のQR会計。上部に5ステップが常時表示される"
            />
          </div>

          <div className="flex flex-col gap-5">
            <p className="text-[14px] leading-7 text-[color:var(--ink-3)]">
              まずプレイヤーが <PathChip path="/player/pay" /> でQRか8桁コードを表示します。あとは店舗スタッフの操作です。
            </p>

            <div
              className="grid gap-px border sm:grid-cols-2 lg:grid-cols-5"
              style={{ borderColor: LINE, background: LINE }}
            >
              {CHECKOUT_STEPS.map((c) => (
                <div key={c.n} className="flex flex-col gap-2 p-4" style={{ background: "var(--surface-2)" }}>
                  <span className="grid h-[22px] w-[22px] place-items-center rounded-full bg-[color:var(--accent)] text-[12px] font-black text-[color:var(--canvas)]">
                    {c.n}
                  </span>
                  <h3 className="text-[14px] font-black text-[color:var(--ink)]">{c.title}</h3>
                  <p className="text-[12.5px] leading-6 text-[color:var(--ink-3)]">{c.body}</p>
                </div>
              ))}
            </div>

            <p className="border-l-2 border-[color:var(--accent)] bg-[color:rgba(250,204,21,0.12)] px-4 py-3.5 text-[13.5px] leading-7 text-[color:var(--ink-2)]">
              <b className="font-bold text-[color:var(--ink)]">
                QR・受付コードは発行から3分で失効し、一度決済すると再利用できません。
              </b>
              通信のやり直しや二度押しがあっても二重決済にならないよう、決済処理はまとめて1件として記録されます。
              残高不足・在庫切れの場合はその場でエラーになり、決済は成立しません。
            </p>
          </div>
        </div>
      </section>

      {/* ---------------- 04 ポイント ---------------- */}
      <section className="mt-16">
        <SectionHead
          eyebrow="04 — POINTS"
          title="ポイントの仕組み"
          lead="ポイントは2種類あります。通常ポイントは稼働時間に応じて後から貯まるもの、特典ポイントはプロモーションで先に配られ、条件を達成して初めて確定するものです。"
        />

        <div className="grid gap-px border sm:grid-cols-2" style={{ borderColor: LINE, background: LINE }}>
          {POINT_TYPES.map((pt) => (
            <div key={pt.title} className="flex flex-col gap-3 p-5" style={{ background: "var(--surface-2)" }}>
              <p className="text-[11px] font-bold tracking-[0.2em] text-[color:var(--ink-4)]">
                {pt.kind.toUpperCase()}
              </p>
              <h3
                className="text-[16px] font-black"
                style={{ color: pt.tone === "accent" ? "var(--accent-ink)" : "var(--pink-ink)" }}
              >
                {pt.title}
              </h3>
              <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-2 text-[13.5px]">
                {pt.rows.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="whitespace-nowrap text-[color:var(--ink-4)]">{k}</dt>
                    <dd className="m-0 leading-7 text-[color:var(--ink-2)]">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>

        <p className="mb-4 mt-9 text-[11px] font-bold tracking-[0.2em] text-[color:var(--ink-4)]">付与から利用まで</p>
        <div
          className="flex flex-wrap items-center gap-2.5 border px-4 py-4 text-[13.5px] text-[color:var(--ink-2)]"
          style={{ borderColor: LINE, background: "var(--surface-3)" }}
        >
          {["稼働終了", "ポイント自動計算", "店舗 または 管理者が承認", "残高に反映", "QRで利用"].map(
            (node, i, arr) => (
              <span key={node} className="flex items-center gap-2.5">
                <span className="rounded-[3px] border px-2.5 py-1" style={{ borderColor: LINE_STRONG }}>
                  {node}
                </span>
                {i < arr.length - 1 && (
                  <span aria-hidden className="font-mono text-[color:var(--accent-ink)]">
                    →
                  </span>
                )}
              </span>
            ),
          )}
        </div>

        <p className="mt-5 border-l-2 border-[color:var(--accent)] bg-[color:rgba(250,204,21,0.12)] px-4 py-3.5 text-[13.5px] leading-7 text-[color:var(--ink-2)]">
          承認は<b className="font-bold text-[color:var(--ink)]">店舗スタッフか管理者のどちらか一方でOK</b>
          です（両方は不要）。ポイントの有効期限は
          <b className="font-bold text-[color:var(--ink)]">最後にポイントが付いた日から1年</b>
          で、新しく付与があるたびに期限は延びます。
        </p>

        <p className="mb-4 mt-9 text-[11px] font-bold tracking-[0.2em] text-[color:var(--ink-4)]">通貨の扱い</p>
        <div className="grid gap-px border sm:grid-cols-2" style={{ borderColor: LINE, background: LINE }}>
          <div className="flex flex-col gap-2 p-5" style={{ background: "var(--surface-2)" }}>
            <h3 className="text-[15px] font-black text-[color:var(--ink)]">店舗 → 運営</h3>
            <p className="text-[13.5px] leading-7 text-[color:var(--ink-2)]">
              現地通貨（ペソ等）で集計します。店舗スタッフには自店舗の支払金額だけが見えます。
            </p>
          </div>
          <div className="flex flex-col gap-2 p-5" style={{ background: "var(--surface-2)" }}>
            <h3 className="text-[15px] font-black text-[color:var(--ink)]">運営 → プレイヤー</h3>
            <p className="text-[13.5px] leading-7 text-[color:var(--ink-2)]">
              円建ての統一ポイントで表示します。国ごとの換算レートは管理者が設定し、変更履歴も残ります。
            </p>
          </div>
        </div>
      </section>

      {/* ---------------- 05 プレイヤー画面カタログ ---------------- */}
      <section className="mt-16">
        <SectionHead
          eyebrow="05 — PLAYER SCREENS"
          title="プレイヤーの全画面"
          lead="プレイヤーがアクセスできる画面を、1つずつ詳しく見ていきます。"
        />
        {PLAYER_SCREENS.map((d) => (
          <ScreenCard key={d.id} doc={d} view={view} role="player" />
        ))}
      </section>

      {/* ---------------- 06 店舗画面カタログ ---------------- */}
      <section className="mt-16">
        <SectionHead
          eyebrow="06 — SHOP SCREENS"
          title="店舗スタッフの全画面"
          lead="現場でスマホを持ったまま操作する前提の画面です。中心になるのは席マップとQR会計の2つです。"
        />
        {SHOP_SCREENS.map((d) => (
          <ScreenCard key={d.id} doc={d} view={view} role="shop" />
        ))}
      </section>

      {/* ---------------- 07 管理画面カタログ ---------------- */}
      <section className="mt-16">
        <SectionHead
          eyebrow="07 — ADMIN SCREENS"
          title="管理者の全画面"
          lead="全店舗を横断して運営する画面です。PCで開くと左にメニューが常時表示され、一覧も広く使えます。管理画面だけはアクセントが赤で、他ロールと見分けられるようになっています。"
        />
        {ADMIN_GROUPS.map((g) => (
          <div key={g.label}>
            <p className="mb-2 mt-10 text-[11px] font-bold tracking-[0.2em] text-[color:var(--ink-4)]">
              {g.label}
            </p>
            {g.screens.map((d) => (
              <ScreenCard key={d.id} doc={d} view={view} role="admin" />
            ))}
          </div>
        ))}
      </section>

      {/* ---------------- 08 公開ページ ---------------- */}
      <section className="mt-16">
        <SectionHead
          eyebrow="08 — PUBLIC PAGES"
          title="ログインしていなくても見られる画面"
          lead="集客の入口になる公開ページです。掲載内容はすべて管理画面のCMSから差し替えられます。"
        />
        {PUBLIC_SCREENS.map((d) => (
          <ScreenCard key={d.id} doc={d} view={view} role="all" />
        ))}
      </section>

      {/* ---------------- 09 FAQ ---------------- */}
      <section className="mt-16">
        <SectionHead eyebrow="09 — FAQ" title="よくある質問" />
        <div className="flex flex-col">
          {FAQ.map((f, i) => (
            <div
              key={f.q}
              className={`flex flex-col gap-2 border-t py-5 ${i === FAQ.length - 1 ? "border-b" : ""}`}
              style={{ borderColor: LINE }}
            >
              <h3 className="text-[15px] font-black text-[color:var(--ink)]">
                <span className="text-[color:var(--accent-ink)]">Q. </span>
                {f.q}
              </h3>
              <p className="text-[13.5px] leading-7 text-[color:var(--ink-3)]">{f.a}</p>
            </div>
          ))}
        </div>
      </section>

      <p className="mt-16 border-t pt-6 text-[12.5px] leading-7 text-[color:var(--ink-4)]" style={{ borderColor: LINE }}>
        掲載している画面は実際のアプリのスクリーンショットです（データはテスト用）。
        <br />
        本ガイドは現行のMVP機能を対象としています。多言語対応・LINE連携・ネイティブアプリ化は今後の対応範囲です。
      </p>
    </>
  );
}
