"use client";

import { useId, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import {
  ADMIN_DAY_STEPS,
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
  SHOP_DAY_STEPS,
  SHOP_SCREENS,
  type Role,
  type ScreenDoc,
  type Step,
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

// 各節の見出し。検索でも同じ文字を対象にする。
const SECTION = {
  roles: {
    eyebrow: "01 — ROLES",
    title: "3つの役割",
    lead: "ログイン画面は全員共通です。メールアドレスとパスワードを入れると、その人の役割に合った画面だけが表示されます。役割を選ぶ操作はありません。",
  },
  playerFlow: {
    eyebrow: "02 — PLAYER FLOW",
    title: "プレイヤーの使い方",
    lead: "登録から実際にポイントを使うまでの流れです。登録は「1. 仮登録」「2. 特典申込」「3. 利用登録」の段階制で、仮登録だけでもログインして情報は見られます。",
  },
  checkout: {
    eyebrow: "03 — CHECKOUT",
    title: "QRポイント決済の流れ",
    lead: "プレイヤーがコードを見せ、店舗スタッフが5つのステップで確定します。確定した瞬間に、購入の記録、ポイントの残高、商品の在庫が同時に動きます。",
  },
  points: {
    eyebrow: "04 — POINTS",
    title: "ポイントの仕組み",
    lead: "プレイヤーのポイント画面では、ポイントが「通常」と「特典」に分かれて表示されます。稼働のあとに付くポイントは、承認されてから残高に入ります。",
  },
  playerScreens: {
    eyebrow: "05 — PLAYER SCREENS",
    title: "プレイヤーの全画面",
    lead: "プレイヤーが下のメニュー（ホーム・予定・稼働・ポイント・使う・マイページ）から開ける画面を、1つずつ説明します。",
  },
  shopDay: {
    eyebrow: "06 — SHOP DAY",
    title: "店舗スタッフの1日",
    lead: "店舗スタッフが営業中に行う作業を、開く順番に並べました。どのメニューから開くか、押したあとにプレイヤーの画面で何が変わるか、やってはいけないことを手順ごとに書いています。",
  },
  shopScreens: {
    eyebrow: "07 — SHOP SCREENS",
    title: "店舗スタッフの全画面",
    lead: "現場でスマホを持ったまま操作する前提の画面です。中心になるのはフロア管理（席）とQR会計の2つです。",
  },
  adminDay: {
    eyebrow: "08 — ADMIN DAY",
    title: "管理者の1日",
    lead: "管理者が毎日確かめる承認や処理を、ダッシュボードから入る順番に並べました。メニューの名前は、画面に出ている表記に合わせています。",
  },
  adminScreens: {
    eyebrow: "09 — ADMIN SCREENS",
    title: "管理者の全画面",
    lead: "全店舗をまとめて運営する画面です。パソコンで開くと左にメニューが出て、一覧も広く使えます。スマホでは下のメニュー（ダッシュボード・特典申請・ポイント・コンテンツ・その他）から開きます。",
  },
  publicPages: {
    eyebrow: "10 — PUBLIC PAGES",
    title: "ログインしていなくても見られる画面",
    lead: "集客の入口になる公開ページです。ニュースと特集は管理画面の「コンテンツ」、大会は「大会情報」から差し替えます。",
  },
  faq: {
    eyebrow: "11 — FAQ",
    title: "よくある質問",
    lead: "",
  },
} as const;

const CHECKOUT_NOTE =
  "QRと受付コードは発行から3分で使えなくなり、一度会計に使うと再利用できません。残高が足りない商品と在庫切れの商品は選べず、会計は成立しません。";
const POINT_FLOW = ["稼働終了", "ポイントを自動計算（承認待ち）", "店舗 または 管理者が承認", "残高に反映", "QRで利用"];
const POINT_NOTE =
  "承認は店舗スタッフか管理者のどちらか一方で済みます（両方は不要）。承認待ちのポイントは、支払いには使えません。";
const CURRENCY_SHOP =
  "店舗が運営に支払う金額は、店舗の国の通貨（PHPなど）で集計します。店舗スタッフの画面に円の金額は出ず、会計やポイント承認ではポイントが「pt」で出ます。";
const CURRENCY_PLAYER =
  "円建てのポイントで表示します。国ごとの換算レートは管理者が設定し、変更の履歴も残ります。ただし、いまの稼働ポイントの計算には換算レートは使われていません。";

// ---------------------------------------------------------------------------
// 検索
// ---------------------------------------------------------------------------

/** ひらがな・カタカナ、全角・半角、大文字・小文字、空白の違いを吸収する。 */
function normalize(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/\s+/g, "");
}

// 「ポイントの承認」のような入力を「ポイント」「承認」に分けて探すための区切り。
// カタカナの語を壊さないよう、ひらがなの助詞と記号だけで分ける。
const PARTICLES = /[のをはがにでとへや、。・]/;

// 本文に添えた画面の住所（/admin/... など）は検索の対象にしない。
const PATH_LIKE = /\/[A-Za-z][A-Za-z0-9\-_\/\[\]]*/g;

type Matcher = (text: string) => boolean;

/**
 * 空白で区切った語をすべて含む項目に当てる。
 * splitParticles のときは、語を助詞でさらに分けて探す（そのままでは1件も当たらなかったときの2回目）。
 */
function buildMatcher(query: string, splitParticles: boolean): Matcher | null {
  const terms = query.normalize("NFKC").trim().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return null;
  const prepared = terms.map((term) =>
    splitParticles ? term.split(PARTICLES).map(normalize).filter(Boolean) : [normalize(term)],
  );
  return (text) => {
    const haystack = normalize(text.replace(PATH_LIKE, " "));
    return prepared.every((parts) => parts.length > 0 && parts.every((part) => haystack.includes(part)));
  };
}

function stepText(s: Step): string {
  return [s.title, s.body, ...(s.howTo ?? []), ...(s.after ?? []), ...(s.cautions ?? []), ...(s.fields ?? []), s.shotCaption].join(
    " ",
  );
}

function screenText(d: ScreenDoc): string {
  return [d.title, d.summary, ...d.points, ...(d.cautions ?? []), d.shotCaption].join(" ");
}

function sectionText(key: keyof typeof SECTION): string {
  return `${SECTION[key].title} ${SECTION[key].lead}`;
}

/** 節の見出しに当たれば節ごと、当たらなければ当たった項目だけを残す。 */
function pick<T>(match: Matcher | null, key: keyof typeof SECTION, items: T[], toText: (item: T) => string): T[] {
  if (!match || match(sectionText(key))) return items;
  return items.filter((item) => match(toText(item)));
}

function findSections(match: Matcher | null) {
  const rolesText = [
    sectionText("roles"),
    ...ROLES.flatMap((r) => [r.ja, ...r.items, r.nav]),
    "店舗スタッフは1店舗専属です。自分の店舗のデータしか見えません。",
  ].join(" ");
  const checkoutText = [sectionText("checkout"), ...CHECKOUT_STEPS.flatMap((c) => [c.title, c.body]), CHECKOUT_NOTE].join(" ");
  const pointsText = [
    sectionText("points"),
    ...POINT_TYPES.flatMap((p) => [p.title, ...p.rows.flat()]),
    ...POINT_FLOW,
    POINT_NOTE,
    CURRENCY_SHOP,
    CURRENCY_PLAYER,
  ].join(" ");
  const adminGroups = ADMIN_GROUPS.map((g) => ({
    ...g,
    screens: match?.(g.label) ? g.screens : pick(match, "adminScreens", g.screens, screenText),
  })).filter((g) => g.screens.length > 0);

  return {
    roles: !match || match(rolesText),
    playerSteps: pick(match, "playerFlow", PLAYER_STEPS, stepText),
    checkout: !match || match(checkoutText),
    points: !match || match(pointsText),
    playerScreens: pick(match, "playerScreens", PLAYER_SCREENS, screenText),
    shopDay: pick(match, "shopDay", SHOP_DAY_STEPS, stepText),
    shopScreens: pick(match, "shopScreens", SHOP_SCREENS, screenText),
    adminDay: pick(match, "adminDay", ADMIN_DAY_STEPS, stepText),
    adminGroups,
    publicScreens: pick(match, "publicPages", PUBLIC_SCREENS, screenText),
    faq: pick(match, "faq", FAQ, (f) => `${f.q} ${f.a}`),
  };
}

type Found = ReturnType<typeof findSections>;

function countHits(found: Found): number {
  return (
    Number(found.roles) +
    found.playerSteps.length +
    Number(found.checkout) +
    Number(found.points) +
    found.playerScreens.length +
    found.shopDay.length +
    found.shopScreens.length +
    found.adminDay.length +
    found.adminGroups.reduce((n, g) => n + g.screens.length, 0) +
    found.publicScreens.length +
    found.faq.length
  );
}

// ---------------------------------------------------------------------------
// 部品
// ---------------------------------------------------------------------------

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
        <figcaption className="text-[12px] leading-6 text-[color:var(--ink-3)]">{caption}</figcaption>
      )}
    </figure>
  );
}

function SectionHead({ section }: { section: (typeof SECTION)[keyof typeof SECTION] }) {
  return (
    <div className="mb-7 border-b pb-4" style={{ borderColor: LINE }}>
      <p className="text-[11px] font-bold tracking-[0.22em] text-[color:var(--ink-4)]">{section.eyebrow}</p>
      <h2 className="mt-1.5 text-[21px] font-black text-[color:var(--ink)] sm:text-[26px]">{section.title}</h2>
      {section.lead && (
        <p className="mt-2 max-w-[64ch] text-[14px] leading-7 text-[color:var(--ink-3)]">{section.lead}</p>
      )}
    </div>
  );
}

function PathChip({ path }: { path: string }) {
  const isDynamic = path.includes("[");
  const cls =
    "inline-block max-w-full break-all rounded-[4px] border bg-[color:var(--surface-4)] px-2 py-0.5 font-mono text-[11px]";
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
      className={`${cls} text-[color:var(--ink-3)] transition-colors hover:border-[color:var(--accent)] hover:text-[color:var(--accent-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]`}
      style={{ borderColor: LINE }}
    >
      {path}
    </Link>
  );
}

function Bullets({ items, ink }: { items: string[]; ink: string }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[13.5px] leading-7 text-[color:var(--ink-3)]">
      {items.map((p) => (
        <li key={p} className="relative pl-4">
          <span aria-hidden className="absolute left-0 top-[13px] h-px w-2" style={{ background: ink }} />
          {p}
        </li>
      ))}
    </ul>
  );
}

function SubHead({ children }: { children: React.ReactNode }) {
  return <p className="text-[12px] font-bold text-[color:var(--ink-2)]">{children}</p>;
}

/** やってはいけないこと、押し忘れで起きること、画面と説明の食い違い。 */
function Cautions({ items }: { items: string[] }) {
  return (
    <div className="border-l-2 border-[color:var(--tone-warning-line)] bg-[color:var(--tone-warning-bg)] px-4 py-3">
      <p className="text-[12px] font-bold text-[color:var(--tone-warning-ink)]">注意</p>
      <ul className="m-0 mt-1.5 flex list-none flex-col gap-1.5 p-0 text-[13px] leading-7 text-[color:var(--tone-warning-ink)]">
        {items.map((c) => (
          <li key={c} className="relative pl-4">
            <span aria-hidden className="absolute left-0 top-[13px] h-px w-2 bg-[color:var(--tone-warning-line)]" />
            {c}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 手順1件ぶん。番号・説明・押す順番・押したあと・注意・画像。 */
function StepList({ steps, view, ink }: { steps: Step[]; view: View; ink: string }) {
  return (
    <div className="flex flex-col">
      {steps.map((s, i) => (
        <article
          key={s.no}
          className={`grid grid-cols-[44px_minmax(0,1fr)] items-start gap-x-3.5 gap-y-2 border-t py-7 sm:gap-5 ${
            view === "d" ? "lg:grid-cols-[58px_minmax(0,1fr)_620px]" : "sm:grid-cols-[58px_minmax(0,1fr)_208px]"
          } ${i === steps.length - 1 ? "border-b" : ""}`}
          style={{ borderColor: LINE }}
        >
          <div className="pt-0.5 text-[26px] font-normal leading-none tabular-nums sm:text-[34px]" style={{ color: ink }}>
            {s.no}
          </div>

          <div className="flex min-w-0 flex-col gap-3">
            <h3 className="text-[16px] font-black text-[color:var(--ink)]">{s.title}</h3>
            <p className="text-[14px] leading-7 text-[color:var(--ink-2)]">{s.body}</p>

            {s.howTo && (
              <div className="flex flex-col gap-1.5">
                <SubHead>押す順番</SubHead>
                <ol className="m-0 flex list-decimal flex-col gap-1.5 pl-5 text-[13.5px] leading-7 text-[color:var(--ink-3)]">
                  {s.howTo.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ol>
              </div>
            )}

            {s.after && (
              <div className="flex flex-col gap-1.5">
                <SubHead>押したあとに起きること</SubHead>
                <Bullets items={s.after} ink={ink} />
              </div>
            )}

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

            {s.cautions && <Cautions items={s.cautions} />}

            {s.paths && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-[color:var(--ink-4)]">画面の住所</span>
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
            <Shot id={s.shotId} view={view} alt={`${s.shotAlt}の画面`} caption={s.shotCaption} />
          </div>
        </article>
      ))}
    </div>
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
            {role === "player" ? "プレイヤー" : role === "shop" ? "店舗スタッフ" : role === "admin" ? "管理者" : "公開ページ"}
          </span>
        </div>

        <p className="text-[14px] leading-7 text-[color:var(--ink-2)]">{doc.summary}</p>

        <Bullets items={doc.points} ink={ROLE_INK[role]} />

        {doc.cautions && <Cautions items={doc.cautions} />}

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-[color:var(--ink-4)]">画面の住所</span>
          <PathChip path={doc.path} />
        </div>
      </div>

      <div className={view === "d" ? "" : "max-w-[300px] sm:max-w-none"}>
        <Shot id={doc.id} view={view} alt={`${doc.title}の画面`} caption={doc.shotCaption} />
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
  const [query, setQuery] = useState("");
  const searchId = useId();
  const statusId = useId();

  // まず入力どおりに探し、1件も当たらなければ助詞で分けて探し直す。
  const { match, found, hitCount } = useMemo(() => {
    const strict = buildMatcher(query, false);
    const strictFound = findSections(strict);
    if (!strict || countHits(strictFound) > 0) {
      return { match: strict, found: strictFound, hitCount: countHits(strictFound) };
    }
    const loose = buildMatcher(query, true);
    const looseFound = findSections(loose);
    return { match: loose, found: looseFound, hitCount: countHits(looseFound) };
  }, [query]);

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

      {/* ---------------- 検索 + 表示切替 ---------------- */}
      <div
        className="sticky top-0 z-20 -mx-4 mt-8 flex flex-col gap-3 border-b px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6"
        style={{ borderColor: LINE, background: "color-mix(in srgb, var(--canvas) 92%, transparent)" }}
      >
        <div role="search" className="flex flex-col gap-1.5">
          <label htmlFor={searchId} className="text-[12px] font-bold text-[color:var(--ink-2)]">
            ガイドの中を探す
          </label>
          <div className="flex items-center gap-2">
            <Input
              id={searchId}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="知りたいことを入力"
              aria-describedby={statusId}
              autoComplete="off"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="h-11 shrink-0 rounded-[8px] border px-3 text-[13px] font-bold text-[color:var(--ink-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]"
                style={{ borderColor: LINE_STRONG }}
              >
                消す
              </button>
            )}
          </div>
          <p id={statusId} role="status" aria-live="polite" className="text-[12px] leading-6 text-[color:var(--ink-3)]">
            {!match
              ? "例：「ポイントの承認」「席の移動」「強制終了」。見出し、説明、ボタンの名前、手順、よくある質問から探します。"
              : hitCount === 0
                ? "見つかりませんでした。別の言葉で探してください"
                : `「${query.trim()}」に当てはまる説明が${hitCount}件あります。`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="text-[11px] font-bold tracking-[0.18em] text-[color:var(--ink-4)]">画面サイズ</span>
          <ViewToggle view={view} setView={setView} />
          <span className="text-[12.5px] text-[color:var(--ink-3)]">
            {view === "m"
              ? "スマホで開いたときの画面を表示しています"
              : "パソコンで開いたときの画面を表示しています"}
          </span>
        </div>
      </div>

      {match && hitCount === 0 && (
        <p className="mt-10 border px-5 py-6 text-center text-[14px] leading-7 text-[color:var(--ink-2)]" style={{ borderColor: LINE }}>
          見つかりませんでした。別の言葉で探してください
        </p>
      )}

      {!match && (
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
            ログイン画面は3つとも同じです。入力したメールアドレスから役割が自動で判別され、それぞれの画面に入ります。
            店舗スタッフは1店舗専属なので、ログインするとその店舗のフロア管理の画面から始まります。
          </p>
        </div>
      )}

      {/* ---------------- 01 役割 ---------------- */}
      {found.roles && (
        <section className="mt-16">
          <SectionHead section={SECTION.roles} />

          <div className={`grid gap-7 ${view === "d" ? "" : "md:grid-cols-[220px_minmax(0,1fr)]"}`}>
            <div className={view === "d" ? "max-w-[620px]" : "max-w-[260px]"}>
              <Shot
                id="login"
                view={view}
                priority
                alt="ログインの画面"
                caption="ログインの画面です。3つの役割で同じ画面を使います（入力欄は空の状態で撮っています）。"
              />
            </div>

            <div className="flex flex-col gap-5">
              <div className="grid gap-px border sm:grid-cols-3" style={{ borderColor: LINE, background: LINE }}>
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
                      className="mt-1 break-words border-t pt-2.5 text-[12px] leading-6 text-[color:var(--ink-4)]"
                      style={{ borderColor: LINE }}
                    >
                      {r.nav}
                    </p>
                  </div>
                ))}
              </div>

              <p className="border-l-2 border-[color:var(--tone-info-line)] bg-[color:var(--tone-info-bg)] px-4 py-3.5 text-[13.5px] leading-7 text-[color:var(--tone-info-ink)]">
                <b className="font-bold">店舗スタッフは1店舗専属です。</b>
                自分の店舗のデータしか見えません。複数の店舗をまとめて見られるのは管理者だけです。
              </p>
            </div>
          </div>
        </section>
      )}

      {/* ---------------- 02 プレイヤーの流れ ---------------- */}
      {found.playerSteps.length > 0 && (
        <section className="mt-16">
          <SectionHead section={SECTION.playerFlow} />
          <StepList steps={found.playerSteps} view={view} ink="var(--accent-ink)" />
        </section>
      )}

      {/* ---------------- 03 QR決済 ---------------- */}
      {found.checkout && (
        <section className="mt-16">
          <SectionHead section={SECTION.checkout} />

          <div className={`grid gap-7 ${view === "d" ? "" : "md:grid-cols-[220px_minmax(0,1fr)]"}`}>
            <div className={view === "d" ? "max-w-[620px]" : "max-w-[260px]"}>
              <Shot
                id="shop-checkout"
                view={view}
                alt="店舗のQR会計の画面"
                caption="店舗のQR会計の画面です。いちばん上の1〜5のステップで、いまどこまで進んだかが分かります。"
              />
            </div>

            <div className="flex flex-col gap-5">
              <p className="text-[14px] leading-7 text-[color:var(--ink-3)]">
                まずプレイヤーが下のメニューの「使う」でQRか8桁の受付コードを表示します。あとは店舗スタッフが「QR会計」で操作します。
              </p>

              <div className="grid gap-px border sm:grid-cols-2 lg:grid-cols-5" style={{ borderColor: LINE, background: LINE }}>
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
                {CHECKOUT_NOTE}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* ---------------- 04 ポイント ---------------- */}
      {found.points && (
        <section className="mt-16">
          <SectionHead section={SECTION.points} />

          <div className="grid gap-px border sm:grid-cols-2" style={{ borderColor: LINE, background: LINE }}>
            {POINT_TYPES.map((pt) => (
              <div key={pt.title} className="flex flex-col gap-3 p-5" style={{ background: "var(--surface-2)" }}>
                <p className="text-[11px] font-bold tracking-[0.2em] text-[color:var(--ink-4)]">{pt.kind.toUpperCase()}</p>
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
            {POINT_FLOW.map((node, i, arr) => (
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
            ))}
          </div>

          <p className="mt-5 border-l-2 border-[color:var(--accent)] bg-[color:rgba(250,204,21,0.12)] px-4 py-3.5 text-[13.5px] leading-7 text-[color:var(--ink-2)]">
            {POINT_NOTE}
          </p>

          <p className="mb-4 mt-9 text-[11px] font-bold tracking-[0.2em] text-[color:var(--ink-4)]">通貨の扱い</p>
          <div className="grid gap-px border sm:grid-cols-2" style={{ borderColor: LINE, background: LINE }}>
            <div className="flex flex-col gap-2 p-5" style={{ background: "var(--surface-2)" }}>
              <h3 className="text-[15px] font-black text-[color:var(--ink)]">店舗 → 運営</h3>
              <p className="text-[13.5px] leading-7 text-[color:var(--ink-2)]">{CURRENCY_SHOP}</p>
            </div>
            <div className="flex flex-col gap-2 p-5" style={{ background: "var(--surface-2)" }}>
              <h3 className="text-[15px] font-black text-[color:var(--ink)]">運営 → プレイヤー</h3>
              <p className="text-[13.5px] leading-7 text-[color:var(--ink-2)]">{CURRENCY_PLAYER}</p>
            </div>
          </div>
        </section>
      )}

      {/* ---------------- 05 プレイヤー画面カタログ ---------------- */}
      {found.playerScreens.length > 0 && (
        <section className="mt-16">
          <SectionHead section={SECTION.playerScreens} />
          {found.playerScreens.map((d) => (
            <ScreenCard key={d.id} doc={d} view={view} role="player" />
          ))}
        </section>
      )}

      {/* ---------------- 06 店舗スタッフの1日 ---------------- */}
      {found.shopDay.length > 0 && (
        <section className="mt-16">
          <SectionHead section={SECTION.shopDay} />
          <StepList steps={found.shopDay} view={view} ink="var(--info-ink)" />
        </section>
      )}

      {/* ---------------- 07 店舗画面カタログ ---------------- */}
      {found.shopScreens.length > 0 && (
        <section className="mt-16">
          <SectionHead section={SECTION.shopScreens} />
          {found.shopScreens.map((d) => (
            <ScreenCard key={d.id} doc={d} view={view} role="shop" />
          ))}
        </section>
      )}

      {/* ---------------- 08 管理者の1日 ---------------- */}
      {found.adminDay.length > 0 && (
        <section className="mt-16">
          <SectionHead section={SECTION.adminDay} />
          <StepList steps={found.adminDay} view={view} ink="var(--danger-ink)" />
        </section>
      )}

      {/* ---------------- 09 管理画面カタログ ---------------- */}
      {found.adminGroups.length > 0 && (
        <section className="mt-16">
          <SectionHead section={SECTION.adminScreens} />
          {found.adminGroups.map((g) => (
            <div key={g.label}>
              <p className="mb-2 mt-10 text-[11px] font-bold tracking-[0.2em] text-[color:var(--ink-4)]">{g.label}</p>
              {g.screens.map((d) => (
                <ScreenCard key={d.id} doc={d} view={view} role="admin" />
              ))}
            </div>
          ))}
        </section>
      )}

      {/* ---------------- 10 公開ページ ---------------- */}
      {found.publicScreens.length > 0 && (
        <section className="mt-16">
          <SectionHead section={SECTION.publicPages} />
          {found.publicScreens.map((d) => (
            <ScreenCard key={d.id} doc={d} view={view} role="all" />
          ))}
        </section>
      )}

      {/* ---------------- 11 FAQ ---------------- */}
      {found.faq.length > 0 && (
        <section className="mt-16">
          <SectionHead section={SECTION.faq} />
          <div className="flex flex-col">
            {found.faq.map((f, i) => (
              <div
                key={f.q}
                className={`flex flex-col gap-2 border-t py-5 ${i === found.faq.length - 1 ? "border-b" : ""}`}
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
      )}

      <p className="mt-16 border-t pt-6 text-[12.5px] leading-7 text-[color:var(--ink-4)]" style={{ borderColor: LINE }}>
        掲載している画面は、本番のサイトにお試しアカウントでログインして撮ったものです。ほかの利用者のメールアドレスが写った箇所は塗りつぶしています。
        <br />
        本ガイドは現在の機能を対象としています。
      </p>
    </>
  );
}
