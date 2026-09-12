"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import styles from "./system-map.module.css";

type ViewMode = "compare" | "current" | "target";
type Role = "admin" | "shop" | "player" | "system";
type GapStatus = "missing" | "hidden" | "partial" | "fixed";

type FlowStep = {
  no: string;
  role: Role;
  title: string;
  detail: string;
  route?: string;
  detached?: boolean;
};

type Gap = {
  id: string;
  title: string;
  status: GapStatus;
  current: string;
  target: string;
  owner: string;
  priority: "最優先" | "高" | "中";
};

const roleLabel: Record<Role, string> = {
  admin: "管理者",
  shop: "店舗",
  player: "プレイヤー",
  system: "システム",
};

const currentFlow: FlowStep[] = [
  {
    no: "01",
    role: "admin",
    title: "プロモ内容を登録",
    detail: "写真はアップロードできず、画像URLを入力する。",
    route: "/admin/content",
  },
  {
    no: "02",
    role: "player",
    title: "プロモを見て申込",
    detail: "訪問国・日程・パスポート・航空券を提出する。",
    route: "/promotions/[id]",
  },
  {
    no: "03",
    role: "admin",
    title: "申込書類を承認",
    detail: "一覧ではプロモの写真・概要・提出画像を確認できない。",
    route: "/admin/promo-applications",
  },
  {
    no: "04",
    role: "system",
    title: "国の全店舗へ配信",
    detail: "プロモで店舗を選ばず、プレイヤーが選んだ国の全店舗へ送る。",
  },
  {
    no: "05",
    role: "shop",
    title: "店舗が受入認証",
    detail: "自店舗で受け入れるプレイヤーを承認する。",
    route: "/shop/promo-approvals",
  },
  {
    no: "06",
    role: "player",
    title: "店舗で稼働",
    detail: "店舗・テーブル・レート・席を選び、開始・休憩・終了を記録する。",
    route: "/player/session",
  },
  {
    no: "07",
    role: "shop",
    title: "時間とポイントを確認",
    detail: "時間修正は稼働履歴の詳細、ポイントは別の承認画面で処理する。",
    route: "/shop/sessions",
  },
  {
    no: "A",
    role: "admin",
    title: "ポイント条件は別管理",
    detail: "公開プロモとは紐付かないキャンペーン画面で、店舗・レート・条件を設定する。",
    route: "/admin/campaigns",
    detached: true,
  },
];

const targetFlow: FlowStep[] = [
  {
    no: "01",
    role: "admin",
    title: "プロモを1か所で作成",
    detail: "写真アップロード、概要、期間、申込条件をまとめて登録する。",
    route: "/admin/promotions/new",
  },
  {
    no: "02",
    role: "admin",
    title: "店舗・レートを複数選択",
    detail: "対象店舗を複数選び、店舗マスタのレートをそのまま選択する。",
  },
  {
    no: "03",
    role: "admin",
    title: "ポイント条件を設定",
    detail: "通常付与、日次達成、期間累計を同じプロモ内で設定する。",
  },
  {
    no: "04",
    role: "player",
    title: "内容を確認して申込",
    detail: "対象店舗、写真、概要、報酬条件を確認して必要書類を提出する。",
  },
  {
    no: "05",
    role: "admin",
    title: "内容と書類を確認",
    detail: "プロモ概要と提出画像を同じ詳細画面で確認し、承認する。",
  },
  {
    no: "06",
    role: "system",
    title: "対象店舗だけへ配信",
    detail: "プロモ作成時に選んだ店舗だけへ認証依頼を送る。",
  },
  {
    no: "07",
    role: "shop",
    title: "現場情報を確認",
    detail: "受入、テーブル、稼働時間、修正依頼を店舗の作業一覧で処理する。",
  },
  {
    no: "08",
    role: "admin",
    title: "結果を一画面で確認",
    detail: "申込人数、参加者、店舗認証、日別・月別時間、ポイント達成を確認する。",
    route: "/admin/dashboard",
  },
];

const gaps: Gap[] = [
  {
    id: "point-count",
    title: "ポイント承認待ち",
    status: "partial",
    current: "実DB参照には修正済み。ただし承認待ちの「件数」で、重複を除いた「人数」ではない。",
    target: "ダッシュボードに「5件 / 3人」と表示し、押すと対象一覧へ移動する。",
    owner: "管理者",
    priority: "高",
  },
  {
    id: "time-correction",
    title: "時間修正依頼",
    status: "hidden",
    current: "専用一覧がなく、店舗の稼働履歴または管理者のプレイヤー詳細まで探す必要がある。",
    target: "承認待ち作業としてダッシュボードへ表示し、依頼時刻・元時刻・理由を比較して承認する。",
    owner: "店舗 / 管理者",
    priority: "最優先",
  },
  {
    id: "content-photo",
    title: "コンテンツ写真",
    status: "missing",
    current: "外部の画像URLを入力する方式。端末から写真を選んで登録できない。",
    target: "写真選択、プレビュー、差し替え、削除までコンテンツ画面で完結する。",
    owner: "管理者",
    priority: "高",
  },
  {
    id: "public-preview",
    title: "公開ホーム確認",
    status: "hidden",
    current: "ログイン状態のまま `/` は開けるが、管理画面に入口がない。",
    target: "ヘッダーの「公開サイトを見る」から別タブでホームを開く。",
    owner: "管理者",
    priority: "中",
  },
  {
    id: "desktop-layout",
    title: "PCレイアウト",
    status: "missing",
    current: "管理画面の幅が560pxに固定され、多列テーブルと文字が狭い領域へ押し込まれる。",
    target: "PCはサイドナビと広い作業領域、スマホは縦型カードへ切り替える。",
    owner: "全ロール",
    priority: "最優先",
  },
  {
    id: "scope",
    title: "店舗・レート指定",
    status: "partial",
    current: "全店舗または1店舗、全レートまたは手入力した1レート。複数店舗の一括選択はできない。",
    target: "店舗を複数選択し、各店舗に登録済みのレートからポイント条件を設定する。",
    owner: "管理者",
    priority: "最優先",
  },
  {
    id: "daily-points",
    title: "1日達成型ポイント",
    status: "missing",
    current: "達成型は30日単位の累計。2時間50P、4時間100Pを日ごとにリセットできない。",
    target: "日次リセットと最高到達報酬を設定し、4時間なら合計100Pだけを付与する。",
    owner: "管理者",
    priority: "最優先",
  },
  {
    id: "admin-tables",
    title: "テーブル設定",
    status: "partial",
    current: "店舗にはテーブル・レートマスタがあるが、管理者から全店舗を編集できない。",
    target: "管理者は店舗を選んで設定・監査でき、店舗は自店舗だけを日常管理する。",
    owner: "管理者 / 店舗",
    priority: "高",
  },
  {
    id: "time-report",
    title: "稼働時間レポート",
    status: "missing",
    current: "セッション明細と日付絞り込みだけで、日・月・任意期間の合計がない。",
    target: "プレイヤー別・店舗別・レート別に日次、月次、任意期間を集計する。",
    owner: "管理者 / 店舗",
    priority: "高",
  },
  {
    id: "promo-dashboard",
    title: "プロモ参加状況",
    status: "partial",
    current: "申込一覧はあるが、プロモごとの人数・参加者・進捗はまとまっていない。",
    target: "プロモ別カードから、申込者、承認状況、稼働時間、達成率を確認する。",
    owner: "管理者",
    priority: "高",
  },
  {
    id: "application-detail",
    title: "申込内容の確認",
    status: "missing",
    current: "申込承認画面は主にタイトル表示で、プロモ画像・概要・提出画像を開けない。",
    target: "1つの詳細画面でプロモ内容、申込者、書類、対象店舗を確認する。",
    owner: "管理者 / 店舗",
    priority: "最優先",
  },
  {
    id: "promo-room-link",
    title: "プロモと店舗の紐付け",
    status: "missing",
    current: "設定場所は存在せず、申込時に選ばれた国の全店舗へ配信する。",
    target: "プロモ作成時に対象店舗を複数指定し、対象外店舗には配信しない。",
    owner: "管理者",
    priority: "最優先",
  },
];

const statusMeta: Record<GapStatus, { label: string; className: string }> = {
  missing: { label: "未対応", className: styles.statusMissing },
  hidden: { label: "見つけにくい", className: styles.statusHidden },
  partial: { label: "一部対応", className: styles.statusPartial },
  fixed: { label: "対応済み", className: styles.statusFixed },
};

function RoleBadge({ role }: { role: Role }) {
  return (
    <span className={`${styles.roleBadge} ${styles[`role_${role}`]}`}>
      <span className={styles.roleMark}>{roleLabel[role].slice(0, 1)}</span>
      {roleLabel[role]}
    </span>
  );
}

function FlowPanel({
  kind,
  title,
  summary,
  steps,
}: {
  kind: "current" | "target";
  title: string;
  summary: string;
  steps: FlowStep[];
}) {
  return (
    <section className={`${styles.flowPanel} ${styles[kind]}`}>
      <div className={styles.flowPanelHeader}>
        <div>
          <span className={styles.eyebrow}>{kind === "current" ? "CURRENT" : "TARGET"}</span>
          <h2>{title}</h2>
        </div>
        <span className={styles.flowCount}>{steps.filter((step) => !step.detached).length} STEP</span>
      </div>
      <p className={styles.panelSummary}>{summary}</p>

      <div className={styles.flowList}>
        {steps.map((step, index) => (
          <div
            key={`${kind}-${step.no}`}
            className={`${styles.flowStep} ${step.detached ? styles.detachedStep : ""}`}
          >
            {!step.detached && index > 0 && <span className={styles.flowLine} aria-hidden="true" />}
            <div className={styles.stepNumber}>{step.no}</div>
            <div className={styles.stepBody}>
              <div className={styles.stepTop}>
                <RoleBadge role={step.role} />
                {step.route && <code>{step.route}</code>}
              </div>
              <h3>{step.title}</h3>
              <p>{step.detail}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function SplitMap() {
  const currentParts = [
    ["公開コンテンツ", "写真・概要・公開期間"],
    ["プロモ申込", "書類審査・店舗認証"],
    ["ポイントルール", "店舗・レート・達成条件"],
    ["事前付与", "個人別ミッション"],
  ];
  const targetParts = ["写真・概要", "対象店舗", "対象レート", "ポイント条件", "申込者", "稼働実績"];

  return (
    <section className={styles.splitSection}>
      <div className={styles.sectionHeading}>
        <span className={styles.eyebrow}>ROOT CAUSE</span>
        <h2>一番大きな違い</h2>
        <p>現行は「プロモ」が4つに分かれています。目標では、1つのプロモを中心に全情報をつなぎます。</p>
      </div>
      <div className={styles.splitGrid}>
        <div className={styles.splitCurrent}>
          <div className={styles.miniHeader}>
            <span>現行</span>
            <strong>4つが別管理</strong>
          </div>
          <div className={styles.scatteredGrid}>
            {currentParts.map(([title, detail], index) => (
              <div className={styles.scatteredItem} key={title}>
                <span>{String(index + 1).padStart(2, "0")}</span>
                <strong>{title}</strong>
                <small>{detail}</small>
              </div>
            ))}
          </div>
          <p className={styles.warningNote}>同じプロモだと判断できる共通の管理画面がない</p>
        </div>

        <div className={styles.splitTarget}>
          <div className={styles.miniHeader}>
            <span>目標</span>
            <strong>1つのプロモに統合</strong>
          </div>
          <div className={styles.hubMap}>
            <div className={styles.hubCenter}>
              <small>PROMOTION</small>
              <strong>プロモA</strong>
              <span>全情報の中心</span>
            </div>
            <div className={styles.hubItems}>
              {targetParts.map((item) => <span key={item}>{item}</span>)}
            </div>
          </div>
          <p className={styles.successNote}>作成・申込・稼働・集計を同じプロモIDで追跡</p>
        </div>
      </div>
    </section>
  );
}

function GapBoard() {
  const [selectedId, setSelectedId] = useState(gaps[0].id);
  const selected = gaps.find((gap) => gap.id === selectedId) ?? gaps[0];
  const counts = useMemo(
    () => ({
      missing: gaps.filter((gap) => gap.status === "missing").length,
      hidden: gaps.filter((gap) => gap.status === "hidden").length,
      partial: gaps.filter((gap) => gap.status === "partial").length,
    }),
    [],
  );

  return (
    <section className={styles.gapSection}>
      <div className={styles.sectionHeading}>
        <span className={styles.eyebrow}>FEEDBACK MAP</span>
        <h2>FBのどこがずれているか</h2>
      </div>
      <div className={styles.gapStats}>
        <div><strong>{counts.missing}</strong><span>未対応</span></div>
        <div><strong>{counts.hidden}</strong><span>見つけにくい</span></div>
        <div><strong>{counts.partial}</strong><span>一部対応</span></div>
      </div>

      <div className={styles.gapLayout}>
        <div className={styles.gapList}>
          {gaps.map((gap, index) => {
            const meta = statusMeta[gap.status];
            return (
              <button
                key={gap.id}
                type="button"
                className={`${styles.gapButton} ${selectedId === gap.id ? styles.gapButtonActive : ""}`}
                onClick={() => setSelectedId(gap.id)}
              >
                <span className={styles.gapIndex}>{String(index + 1).padStart(2, "0")}</span>
                <span className={styles.gapTitle}>{gap.title}</span>
                <span className={`${styles.status} ${meta.className}`}>{meta.label}</span>
              </button>
            );
          })}
        </div>

        <div className={styles.gapDetail}>
          <div className={styles.detailHeader}>
            <div>
              <span className={styles.detailLabel}>SELECTED FEEDBACK</span>
              <h3>{selected.title}</h3>
            </div>
            <span className={styles.priority}>優先度 {selected.priority}</span>
          </div>
          <div className={styles.detailCompare}>
            <div className={styles.detailCurrent}>
              <span>いま</span>
              <p>{selected.current}</p>
            </div>
            <div className={styles.detailArrow} aria-hidden="true">→</div>
            <div className={styles.detailTarget}>
              <span>目指すもの</span>
              <p>{selected.target}</p>
            </div>
          </div>
          <dl className={styles.ownerRow}>
            <dt>担当ロール</dt>
            <dd>{selected.owner}</dd>
          </dl>
        </div>
      </div>
    </section>
  );
}

function PolicyExample() {
  return (
    <section className={styles.policySection}>
      <div className={styles.sectionHeading}>
        <span className={styles.eyebrow}>POINT POLICY EXAMPLE</span>
        <h2>「1日2時間で50P、4時間で100P」の意味</h2>
      </div>
      <div className={styles.policyGrid}>
        <div className={styles.currentPolicy}>
          <div className={styles.policyHeader}>
            <span>現行</span>
            <strong>30日累計・加算型</strong>
          </div>
          <div className={styles.thresholdTrack}>
            <div className={styles.trackSegment}><span>0h</span><strong>0P</strong></div>
            <div className={styles.trackSegment}><span>2h達成</span><strong>+50P</strong></div>
            <div className={styles.trackSegmentBad}><span>4h達成</span><strong>さらに+100P</strong></div>
          </div>
          <p>4時間時点で合計150Pになり得て、翌日0時間へ戻りません。</p>
        </div>
        <div className={styles.targetPolicy}>
          <div className={styles.policyHeader}>
            <span>目標</span>
            <strong>日次・最高到達型</strong>
          </div>
          <div className={styles.thresholdTrack}>
            <div className={styles.trackSegment}><span>0〜119分</span><strong>0P</strong></div>
            <div className={styles.trackSegment}><span>120〜239分</span><strong>50P</strong></div>
            <div className={styles.trackSegmentGood}><span>240分以上</span><strong>100P</strong></div>
          </div>
          <p>店舗の現地日付ごとにリセットし、到達した一番高い報酬だけを付与します。</p>
        </div>
      </div>
    </section>
  );
}

function RoleMap() {
  const roles = [
    {
      role: "admin" as const,
      title: "全体を設計・監査する",
      duties: ["プロモ作成と公開", "対象店舗・レート・ポイント条件", "申込書類の審査", "全店舗の集計と例外対応"],
      notDuty: "通常の座席操作や現場の稼働確認",
    },
    {
      role: "shop" as const,
      title: "店舗で起きた事実を確認する",
      duties: ["自店舗のテーブル・レート", "プレイヤーの受入認証", "座席・休憩・終了時刻", "時間修正と店舗ポイント確認"],
      notDuty: "全体プロモの条件設計",
    },
    {
      role: "player" as const,
      title: "自分の申込と稼働を記録する",
      duties: ["プロモ内容の確認と申込", "本人書類の提出", "店舗・テーブル・席の選択", "開始・休憩・終了・修正依頼"],
      notDuty: "自分のポイントや稼働時間の確定",
    },
  ];

  return (
    <section className={styles.roleSection}>
      <div className={styles.sectionHeading}>
        <span className={styles.eyebrow}>ROLE OWNERSHIP</span>
        <h2>3つのアカウントの役割</h2>
      </div>
      <div className={styles.roleGrid}>
        {roles.map((item) => (
          <article className={`${styles.roleCard} ${styles[`roleCard_${item.role}`]}`} key={item.role}>
            <RoleBadge role={item.role} />
            <h3>{item.title}</h3>
            <ul>
              {item.duties.map((duty) => <li key={duty}>{duty}</li>)}
            </ul>
            <div className={styles.notDuty}>
              <span>担当しない</span>
              <p>{item.notDuty}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export default function SystemMapPage() {
  const [view, setView] = useState<ViewMode>("compare");
  const showCurrent = view !== "target";
  const showTarget = view !== "current";

  return (
    // 社内向け資料。機械翻訳で日英が混在し読めなくなるため日本語固定にする。
    <main className={styles.page} data-no-translate>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <div className={styles.brand}>
            <span className={styles.brandMark}>PB</span>
            <div>
              <strong>POKER BANANA</strong>
              <span>SYSTEM BLUEPRINT</span>
            </div>
          </div>
          <div className={styles.headerLinks}>
            <Link href="/">公開ホーム</Link>
            <Link href="/admin/dashboard">管理画面</Link>
          </div>
        </div>
      </header>

      <div className={styles.content}>
        <section className={styles.intro}>
          <div>
            <span className={styles.eyebrow}>CURRENT vs TARGET</span>
            <h1>今の仕組みと、<br />目指す仕組み。</h1>
            <p>
              「機能があるか」だけではなく、誰が・どの順番で・どこを操作するかを比較します。
              一番の問題は、プロモに関する情報が複数画面へ分断されていることです。
            </p>
          </div>
          <div className={styles.introSummary}>
            <div>
              <span>現行</span>
              <strong>4</strong>
              <small>分断されたプロモ機能</small>
            </div>
            <div>
              <span>目標</span>
              <strong>1</strong>
              <small>統合されたプロモ管理</small>
            </div>
          </div>
        </section>

        <nav className={styles.viewSwitch} aria-label="比較表示">
          {([
            ["compare", "左右で比較"],
            ["current", "現行だけ見る"],
            ["target", "目標だけ見る"],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setView(value)}
              className={view === value ? styles.viewActive : ""}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className={`${styles.flowCompare} ${view !== "compare" ? styles.singleFlow : ""}`}>
          {showCurrent && (
            <FlowPanel
              kind="current"
              title="いまの業務フロー"
              summary="必要な機能は一部ありますが、画面とデータが分かれているため、次に何をすべきか分かりにくい状態です。"
              steps={currentFlow}
            />
          )}
          {showTarget && (
            <FlowPanel
              kind="target"
              title="目指す業務フロー"
              summary="プロモを中心に、作成・申込・店舗認証・稼働・ポイント・集計までを一本につなぎます。"
              steps={targetFlow}
            />
          )}
        </div>

        <SplitMap />
        <GapBoard />
        <PolicyExample />
        <RoleMap />

        <section className={styles.nextSection}>
          <div>
            <span className={styles.eyebrow}>RECOMMENDED ORDER</span>
            <h2>直す順番</h2>
          </div>
          <ol>
            <li><span>01</span><strong>プロモ管理を統合</strong><small>写真・概要・店舗・レート・ポイント条件</small></li>
            <li><span>02</span><strong>時間修正の承認一覧</strong><small>店舗と管理者の作業待ちを可視化</small></li>
            <li><span>03</span><strong>PC管理画面を再設計</strong><small>560px制限を外し、多列情報を整理</small></li>
            <li><span>04</span><strong>集計ダッシュボード</strong><small>プロモ別・日別・月別・期間別</small></li>
          </ol>
        </section>
      </div>
    </main>
  );
}
