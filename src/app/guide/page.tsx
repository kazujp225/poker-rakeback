import Image from "next/image";
import Link from "next/link";
import { SiteHeader } from "@/components/top/site-header";
import { SiteFooter } from "@/components/top/site-footer";
import {
  ADMIN_MASTER_SHOTS,
  ADMIN_OPS_SHOTS,
  CHECKOUT_STEPS,
  DEMO_ACCOUNTS,
  FAQ,
  PLAYER_STEPS,
  POINT_TYPES,
  ROLES,
  SCREEN_ROWS,
  SHOP_SHOTS,
  type Shot,
} from "./guide-data";

export const metadata = {
  title: "使い方 | Poker Banana",
  description:
    "稼働の記録からポイントの貯まり方、QRでのポイント決済まで。プレイヤー・店舗スタッフ・管理者それぞれの使い方を実際の画面で説明します。",
};

// 役割ごとの文字色。ダーク／ライトのどちらでも読めるトークンだけを使う。
const ROLE_INK: Record<string, string> = {
  all: "var(--ink-4)",
  player: "var(--accent-ink)",
  shop: "var(--info-ink)",
  admin: "var(--danger-ink)",
};

const SHOT_W = 720;
const SHOT_H = 1611;

function Screenshot({ shot, priority = false }: { shot: Shot; priority?: boolean }) {
  return (
    <figure className="m-0 flex min-w-0 flex-col gap-2">
      <Image
        src={shot.src}
        alt={shot.alt}
        width={SHOT_W}
        height={SHOT_H}
        priority={priority}
        sizes="(max-width: 640px) 80vw, 240px"
        className="h-auto w-full rounded-[10px] border border-[color:rgba(var(--overlay-rgb),0.14)] bg-[color:var(--canvas)]"
      />
      <figcaption className="text-[11.5px] leading-6 text-[color:var(--ink-4)]">
        {shot.caption}
      </figcaption>
    </figure>
  );
}

function SectionHead({
  eyebrow,
  title,
  lead,
}: {
  eyebrow: string;
  title: string;
  lead?: string;
}) {
  return (
    <div className="mb-7 border-b border-[color:rgba(var(--overlay-rgb),0.10)] pb-4">
      <p className="text-[11px] font-bold tracking-[0.22em] text-[color:var(--ink-4)]">{eyebrow}</p>
      <h2 className="mt-1.5 text-[21px] font-black text-[color:var(--ink)] sm:text-[26px]">{title}</h2>
      {lead && (
        <p className="mt-2 max-w-[64ch] text-[14px] leading-7 text-[color:var(--ink-3)]">{lead}</p>
      )}
    </div>
  );
}

function PathChip({ path }: { path: string }) {
  return (
    <Link
      href={path}
      className="inline-block max-w-full break-all rounded-[4px] border border-[color:rgba(var(--overlay-rgb),0.10)] bg-[color:var(--surface-4)] px-2 py-0.5 font-mono text-[12px] text-[color:var(--ink-2)] transition-colors hover:border-[color:var(--accent)] hover:text-[color:var(--accent-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]"
    >
      {path}
    </Link>
  );
}

export default function GuidePage() {
  return (
    <div className="min-h-screen bg-[color:var(--canvas)] font-sans text-[color:var(--ink-1)]">
      <SiteHeader />

      <main className="mx-auto max-w-[1000px] px-4 pb-20 sm:px-6">
        {/* ---------------- Hero ---------------- */}
        <header className="border-b border-[color:rgba(var(--overlay-rgb),0.10)] pb-1 pt-12 sm:pt-16">
          <p className="text-[12px] font-black tracking-[0.26em] text-[color:var(--accent-ink)]">
            HOW TO USE
          </p>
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
                className="inline-flex items-center gap-2 rounded-full border border-[color:rgba(var(--overlay-rgb),0.18)] px-3 py-1.5 text-[13px] text-[color:var(--ink-2)]"
              >
                <i
                  aria-hidden
                  className="h-[7px] w-[7px] shrink-0 rounded-full"
                  style={{ background: ROLE_INK[r.key] }}
                />
                <b className="font-bold text-[color:var(--ink)]">{r.ja}</b>
              </span>
            ))}
          </div>
        </header>

        {/* ---------------- お試しアカウント ---------------- */}
        <div className="mt-9 border border-[color:rgba(var(--overlay-rgb),0.18)] bg-[color:var(--surface-2)] p-5">
          <p className="text-[10.5px] font-bold tracking-[0.2em] text-[color:var(--ink-4)]">
            お試しアカウント
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[340px] border-collapse text-[13px]">
              <thead>
                <tr>
                  {["役割", "ID（メールアドレス）", "パスワード"].map((h) => (
                    <th
                      key={h}
                      className="whitespace-nowrap border-b border-[color:rgba(var(--overlay-rgb),0.10)] bg-[color:var(--surface-4)] px-3 py-2 text-left text-[11px] font-bold tracking-[0.14em] text-[color:var(--ink-3)]"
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
                      className="whitespace-nowrap border-b border-[color:rgba(var(--overlay-rgb),0.10)] px-3 py-2.5 font-bold"
                      style={{ color: ROLE_INK[a.role] }}
                    >
                      {a.roleLabel}
                    </td>
                    <td className="border-b border-[color:rgba(var(--overlay-rgb),0.10)] px-3 py-2.5">
                      <code className="whitespace-nowrap rounded-[3px] bg-[color:var(--surface-4)] px-1.5 py-0.5 font-mono text-[12.5px] text-[color:var(--ink)]">
                        {a.email}
                      </code>
                    </td>
                    <td className="border-b border-[color:rgba(var(--overlay-rgb),0.10)] px-3 py-2.5">
                      <code className="whitespace-nowrap rounded-[3px] bg-[color:var(--surface-4)] px-1.5 py-0.5 font-mono text-[12.5px] text-[color:var(--ink)]">
                        {a.password}
                      </code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[12.5px] leading-6 text-[color:var(--ink-3)]">
            ログイン画面は3つとも同じです。入力したIDから役割が自動判別され、それぞれの画面に入ります。
          </p>
        </div>

        {/* ---------------- 01 役割 ---------------- */}
        <section className="mt-16">
          <SectionHead
            eyebrow="01 — ROLES"
            title="3つの役割"
            lead="ログイン画面は全員共通です。IDとパスワードを入れると、システムが役割を自動判別して、その人に必要な画面だけを表示します。役割を選ぶ操作はありません。"
          />

          <div className="grid gap-7 md:grid-cols-[220px_minmax(0,1fr)]">
            <div className="max-w-[260px]">
              <Screenshot
                priority
                shot={{
                  src: "/guide/login.webp",
                  alt: "ログイン画面。メールアドレスとパスワードの入力欄がある",
                  caption: "ログイン画面（全ロール共通）",
                }}
              />
            </div>

            <div className="flex flex-col gap-5">
              <div className="grid gap-px border border-[color:rgba(var(--overlay-rgb),0.10)] bg-[color:rgba(var(--overlay-rgb),0.10)] sm:grid-cols-3">
                {ROLES.map((r) => (
                  <div key={r.key} className="flex flex-col gap-3 bg-[color:var(--surface-2)] p-5">
                    <p
                      className="text-[13px] font-bold tracking-[0.18em]"
                      style={{ color: ROLE_INK[r.key] }}
                    >
                      {r.en.toUpperCase()}
                    </p>
                    <h3 className="text-[16px] font-black text-[color:var(--ink)]">{r.ja}</h3>
                    <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[13.5px] leading-6 text-[color:var(--ink-3)]">
                      {r.items.map((it) => (
                        <li key={it} className="relative pl-4">
                          <span
                            aria-hidden
                            className="absolute left-0 top-[11px] h-px w-1.5 bg-[color:var(--ink-4)]"
                          />
                          {it}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-1 break-words border-t border-[color:rgba(var(--overlay-rgb),0.10)] pt-2.5 font-mono text-[11.5px] leading-6 text-[color:var(--ink-4)]">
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

        {/* ---------------- 02 プレイヤー ---------------- */}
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
                className={`grid grid-cols-[44px_minmax(0,1fr)] items-start gap-x-3.5 gap-y-2 border-t border-[color:rgba(var(--overlay-rgb),0.10)] py-7 sm:grid-cols-[58px_minmax(0,1fr)_208px] sm:gap-5 ${
                  i === PLAYER_STEPS.length - 1
                    ? "border-b border-[color:rgba(var(--overlay-rgb),0.10)]"
                    : ""
                }`}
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
                          className="rounded-[3px] border border-dashed border-[color:rgba(var(--overlay-rgb),0.18)] px-2 py-0.5 text-[12px] text-[color:var(--ink-3)]"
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

                <div className="col-start-2 mt-1 max-w-[260px] sm:col-start-3 sm:mt-0 sm:max-w-none">
                  <Screenshot shot={s.shot} />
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

          <div className="grid gap-7 md:grid-cols-[220px_minmax(0,1fr)]">
            <div className="max-w-[260px]">
              <Screenshot
                shot={{
                  src: "/guide/shop-checkout.webp",
                  alt: "店舗のQR会計画面。読取・確認・商品・決済・完了の5ステップ表示とカメラ枠",
                  caption:
                    "店舗側のQR会計。上部に5ステップが常時表示される。カメラが使えない端末では受付コード入力に切り替わる",
                }}
              />
            </div>

            <div className="flex flex-col gap-5">
              <p className="text-[14px] leading-7 text-[color:var(--ink-3)]">
                まずプレイヤーが <PathChip path="/player/pay" /> でQRか8桁コードを表示します。
                あとは店舗スタッフの操作です。
              </p>

              <div className="grid gap-px border border-[color:rgba(var(--overlay-rgb),0.10)] bg-[color:rgba(var(--overlay-rgb),0.10)] sm:grid-cols-2 lg:grid-cols-5">
                {CHECKOUT_STEPS.map((c) => (
                  <div key={c.n} className="flex flex-col gap-2 bg-[color:var(--surface-2)] p-4">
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

          <p className="mb-4 mt-9 text-[11px] font-bold tracking-[0.2em] text-[color:var(--ink-4)]">
            支払い対象の商品を登録する
          </p>
          <div className="grid gap-7 md:grid-cols-[minmax(0,1fr)_220px]">
            <div className="flex flex-col gap-3">
              <p className="max-w-[62ch] text-[14px] leading-7 text-[color:var(--ink-3)]">
                商品は店舗ごとに「宿泊 / 食事 / その他」の区分で登録します。必要ポイントと、必要なら在庫数も設定できます。
                店舗スタッフが自店舗分を、管理者が全店舗分を管理できます。
              </p>
              <div className="flex flex-wrap gap-1.5">
                <PathChip path="/shop/products" />
                <PathChip path="/admin/store-products" />
              </div>
            </div>
            <div className="max-w-[260px]">
              <Screenshot
                shot={{
                  src: "/guide/shop-products.webp",
                  alt: "店舗商品の登録画面。区分と必要ポイント、在庫の設定",
                  caption: "店舗商品の登録",
                }}
              />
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

          <div className="grid gap-px border border-[color:rgba(var(--overlay-rgb),0.10)] bg-[color:rgba(var(--overlay-rgb),0.10)] sm:grid-cols-2">
            {POINT_TYPES.map((pt) => (
              <div key={pt.title} className="flex flex-col gap-3 bg-[color:var(--surface-2)] p-5">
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

          <p className="mb-4 mt-9 text-[11px] font-bold tracking-[0.2em] text-[color:var(--ink-4)]">
            付与から利用まで
          </p>
          <div className="flex flex-wrap items-center gap-2.5 border border-[color:rgba(var(--overlay-rgb),0.10)] bg-[color:var(--surface-3)] px-4 py-4 text-[13.5px] text-[color:var(--ink-2)]">
            {["稼働終了", "ポイント自動計算", "店舗 または 管理者が承認", "残高に反映", "QRで利用"].map(
              (node, i, arr) => (
                <span key={node} className="flex items-center gap-2.5">
                  <span className="rounded-[3px] border border-[color:rgba(var(--overlay-rgb),0.18)] px-2.5 py-1">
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
            承認は
            <b className="font-bold text-[color:var(--ink)]">店舗スタッフか管理者のどちらか一方でOK</b>
            です（両方は不要）。ポイントの有効期限は
            <b className="font-bold text-[color:var(--ink)]">最後にポイントが付いた日から1年</b>
            で、新しく付与があるたびに期限は延びます。
          </p>

          <p className="mb-4 mt-9 text-[11px] font-bold tracking-[0.2em] text-[color:var(--ink-4)]">
            通貨の扱い
          </p>
          <div className="grid gap-7 md:grid-cols-[minmax(0,1fr)_220px]">
            <div className="grid gap-px border border-[color:rgba(var(--overlay-rgb),0.10)] bg-[color:rgba(var(--overlay-rgb),0.10)] sm:grid-cols-2">
              <div className="flex flex-col gap-2 bg-[color:var(--surface-2)] p-5">
                <h3 className="text-[15px] font-black text-[color:var(--ink)]">店舗 → 運営</h3>
                <p className="text-[13.5px] leading-7 text-[color:var(--ink-2)]">
                  現地通貨（ペソ等）で集計します。店舗スタッフには自店舗の支払金額だけが見えます。
                </p>
              </div>
              <div className="flex flex-col gap-2 bg-[color:var(--surface-2)] p-5">
                <h3 className="text-[15px] font-black text-[color:var(--ink)]">運営 → プレイヤー</h3>
                <p className="text-[13.5px] leading-7 text-[color:var(--ink-2)]">
                  円建ての統一ポイントで表示します。国ごとの換算レートは管理者が設定し、変更履歴も残ります。
                </p>
              </div>
            </div>
            <div className="max-w-[260px]">
              <Screenshot
                shot={{
                  src: "/guide/admin-exchange-rates.webp",
                  alt: "管理者の換算レート画面。国別の現行レートと履歴",
                  caption: "換算レートの管理（管理者）",
                }}
              />
            </div>
          </div>
        </section>

        {/* ---------------- 05 店舗 ---------------- */}
        <section className="mt-16">
          <SectionHead
            eyebrow="05 — SHOP"
            title="店舗スタッフの使い方"
            lead="現場でスマホを持ったまま操作する前提の画面です。中心になるのは席マップとQR会計の2つです。"
          />

          <div className="grid gap-7 md:grid-cols-[220px_minmax(0,1fr)]">
            <div className="max-w-[260px]">
              <Screenshot
                shot={{
                  src: "/guide/shop-dashboard.webp",
                  alt: "店舗の席マップ。稼働中・休憩中・空席のサマリと、卓を上から見た円形の席配置",
                  caption: "席マップ。卓を上から見た配置で、席に在席者の頭文字が入る",
                }}
              />
            </div>

            <div className="flex flex-col gap-5">
              <p className="max-w-[62ch] text-[14px] leading-7 text-[color:var(--ink-3)]">
                上部に「稼働中 / 休憩中 / 空席」の数が出ます。卓タブを切り替えると、その卓の席が実際の並びで表示されます。
                席をタップすると
                <strong className="font-bold text-[color:var(--ink-2)]">
                  {" "}休憩 / 復帰 / 席移動 / テーブル移動 / 退出{" "}
                </strong>
                の操作メニューが開きます。すでに人が座っている席を選ぼうとすると、衝突として検知されます。
              </p>

              <div className="flex flex-wrap gap-x-6 gap-y-2.5 text-[13.5px] text-[color:var(--ink-2)]">
                {[
                  { label: "着席中（プレイ中）", bg: "rgba(59,130,246,0.25)", bd: "rgba(59,130,246,0.85)" },
                  { label: "休憩中", bg: "rgba(239,68,68,0.25)", bd: "rgba(239,68,68,0.85)" },
                  { label: "空席", bg: "transparent", bd: "rgba(var(--overlay-rgb),0.18)" },
                ].map((s) => (
                  <div key={s.label} className="flex items-center gap-2.5">
                    <span
                      aria-hidden
                      className="h-[30px] w-[30px] shrink-0 rounded-full border-2"
                      style={{ background: s.bg, borderColor: s.bd }}
                    />
                    {s.label}
                  </div>
                ))}
              </div>

              <p className="border-l-2 border-[color:var(--tone-info-line)] bg-[color:var(--tone-info-bg)] px-4 py-3.5 text-[13.5px] leading-7 text-[color:var(--tone-info-ink)]">
                席数はこの画面から直接増減できます（「+ 席を追加」「− 席を減らす」）。卓のレートもここに表示されます。
              </p>
            </div>
          </div>

          <p className="mb-4 mt-9 text-[11px] font-bold tracking-[0.2em] text-[color:var(--ink-4)]">
            そのほかの店舗画面
          </p>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {SHOP_SHOTS.map((s) => (
              <div key={s.src} className="max-w-[300px] sm:max-w-none">
                <Screenshot shot={s} />
              </div>
            ))}
          </div>
        </section>

        {/* ---------------- 06 管理者 ---------------- */}
        <section className="mt-16">
          <SectionHead
            eyebrow="06 — ADMIN"
            title="管理者の使い方"
            lead="全店舗を横断して運営する画面です。日々触るのは承認系、初期設定で触るのがマスタ系です。管理者画面だけはアクセントが赤で、他ロールと見分けられるようになっています。"
          />

          <p className="mb-4 text-[11px] font-bold tracking-[0.2em] text-[color:var(--ink-4)]">
            日々の運用
          </p>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {ADMIN_OPS_SHOTS.map((s) => (
              <div key={s.src} className="max-w-[300px] sm:max-w-none">
                <Screenshot shot={s} />
              </div>
            ))}
          </div>

          <p className="mb-4 mt-9 text-[11px] font-bold tracking-[0.2em] text-[color:var(--ink-4)]">
            マスタ・コンテンツ
          </p>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {ADMIN_MASTER_SHOTS.map((s) => (
              <div key={s.src} className="max-w-[300px] sm:max-w-none">
                <Screenshot shot={s} />
              </div>
            ))}
          </div>
        </section>

        {/* ---------------- 07 画面一覧 ---------------- */}
        <section className="mt-16">
          <SectionHead
            eyebrow="07 — SCREENS"
            title="画面一覧"
            lead="説明や動作確認のときに、直接開くためのURL一覧です。ログインが必要な画面は、未ログインだとログイン画面に移ります。"
          />

          <div className="overflow-x-auto border border-[color:rgba(var(--overlay-rgb),0.10)]">
            <table className="w-full min-w-[580px] border-collapse text-[13.5px]">
              <thead>
                <tr>
                  {["役割", "画面", "URL", "用途"].map((h) => (
                    <th
                      key={h}
                      className="whitespace-nowrap border-b border-[color:rgba(var(--overlay-rgb),0.10)] bg-[color:var(--surface-4)] px-3.5 py-2.5 text-left text-[11px] font-bold tracking-[0.16em] text-[color:var(--ink-3)]"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {SCREEN_ROWS.map((r) => (
                  <tr key={r.path + r.screen}>
                    <td
                      className="whitespace-nowrap border-b border-[color:rgba(var(--overlay-rgb),0.10)] px-3.5 py-2.5 align-top font-bold"
                      style={{ color: ROLE_INK[r.role] }}
                    >
                      {r.roleLabel}
                    </td>
                    <td className="border-b border-[color:rgba(var(--overlay-rgb),0.10)] px-3.5 py-2.5 align-top text-[color:var(--ink-1)]">
                      {r.screen}
                    </td>
                    <td className="border-b border-[color:rgba(var(--overlay-rgb),0.10)] px-3.5 py-2.5 align-top">
                      <PathChip path={r.path} />
                    </td>
                    <td className="border-b border-[color:rgba(var(--overlay-rgb),0.10)] px-3.5 py-2.5 align-top text-[color:var(--ink-3)]">
                      {r.use}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* ---------------- 08 FAQ ---------------- */}
        <section className="mt-16">
          <SectionHead eyebrow="08 — FAQ" title="よくある質問" />

          <div className="flex flex-col">
            {FAQ.map((f, i) => (
              <div
                key={f.q}
                className={`flex flex-col gap-2 border-t border-[color:rgba(var(--overlay-rgb),0.10)] py-5 ${
                  i === FAQ.length - 1
                    ? "border-b border-[color:rgba(var(--overlay-rgb),0.10)]"
                    : ""
                }`}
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

        <p className="mt-16 border-t border-[color:rgba(var(--overlay-rgb),0.10)] pt-6 text-[12.5px] leading-7 text-[color:var(--ink-4)]">
          掲載している画面は実際のアプリのスクリーンショットです（データはテスト用）。
          <br />
          本ガイドは現行のMVP機能を対象としています。多言語対応・LINE連携・ネイティブアプリ化は今後の対応範囲です。
        </p>
      </main>

      <SiteFooter />
    </div>
  );
}
