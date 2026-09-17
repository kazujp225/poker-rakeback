// /guide（使い方）ページの掲載内容。
// 画面キャプチャは public/guide/*.webp（実機の画面をそのまま縮小したもの）。
// 文言は実際のUI表記に合わせること。ここを直せばページ全体に反映される。

export type Shot = { src: string; alt: string; caption: string };

export type Step = {
  no: string;
  title: string;
  body: string;
  fields?: string[];
  paths?: string[];
  shot: Shot;
};

export type ScreenRow = {
  role: "all" | "player" | "shop" | "admin";
  roleLabel: string;
  screen: string;
  path: string;
  use: string;
};

export const DEMO_ACCOUNTS = [
  { role: "admin" as const, roleLabel: "管理者", email: "admin@p.test", password: "admin1234" },
  { role: "shop" as const, roleLabel: "店舗スタッフ", email: "shop@p.test", password: "shop1234" },
  { role: "player" as const, roleLabel: "プレイヤー", email: "user@p.test", password: "user1234" },
];

export const ROLES = [
  {
    key: "player" as const,
    en: "Player",
    ja: "プレイヤー",
    items: [
      "登録・特典（プロモ）申込",
      "稼働可能日の登録",
      "稼働の開始／休憩／終了",
      "ポイント残高・履歴の確認",
      "QRでポイント決済",
    ],
    nav: "ホーム・予定・稼働・ポイント・使う・マイページ",
  },
  {
    key: "shop" as const,
    en: "Shop Staff",
    ja: "店舗スタッフ",
    items: [
      "席マップで稼働中を把握",
      "QR会計（ポイント決済）",
      "ポイント付与の承認",
      "稼働ログの修正・強制終了",
      "自店舗の支払金額の確認",
    ],
    nav: "QR会計・席・ポイント・履歴・その他",
  },
  {
    key: "admin" as const,
    en: "Admin",
    ja: "管理者",
    items: [
      "特典申込の承認",
      "ポイント付与の承認",
      "店舗・テーブル・レート管理",
      "換算レート・キャンペーン設計",
      "記事・広告のCMS",
    ],
    nav: "ダッシュボード・特典認証・ポイント・コンテンツ・その他",
  },
];

export const PLAYER_STEPS: Step[] = [
  {
    no: "01",
    title: "仮登録してログインする",
    body: "メールアドレスとパスワードを登録します。管理者の承認は不要で、メール認証が終わればすぐログインできます。",
    fields: ["本名（アルファベット大文字・パスポートと同一）", "スクリーンネーム", "メール", "パスワード"],
    paths: ["/signup"],
    shot: { src: "/guide/signup.webp", alt: "新規登録画面", caption: "新規登録（①仮登録）" },
  },
  {
    no: "02",
    title: "特典（プロモ）を申し込む",
    body: "書類をアップロードして申し込みます。管理者が承認すると、対象地域の店舗へ一斉にリクエストが飛びます。そこで受け入れOKを出した店舗だけが、あとの稼働開始画面に選択肢として出てきます。",
    fields: ["パスポート顔写真", "フライトチケット画像", "訪問予定日", "対象の国・地域"],
    paths: ["/player/profile"],
    shot: {
      src: "/guide/player-profile.webp",
      alt: "マイページ。3段階の登録状況が表示されている",
      caption: "マイページ（②申込・③カード登録）",
    },
  },
  {
    no: "03",
    title: "プレイヤーズカード番号を登録する",
    body: "現地の店舗で発行されたカードの番号を入力します。本人・現地スタッフ・運営のいずれでも入力／編集できるので、現地で代行してもらっても構いません。着席前に済ませます。",
    paths: ["/player/profile/registration"],
    shot: {
      src: "/guide/player-home.webp",
      alt: "プレイヤーのホーム画面。次の行動と残高が並ぶ",
      caption: "ホーム。次にやることが上に出る",
    },
  },
  {
    no: "04",
    title: "稼働可能日を登録する",
    body: "「この期間、この時間帯なら打てる」を登録します。日付の範囲は複数まとめて登録できます。承認済みの店舗にだけ共有されます。",
    fields: ["午前", "午後", "夕方", "夜"],
    paths: ["/player/availability"],
    shot: {
      src: "/guide/player-availability.webp",
      alt: "稼働可能日の登録画面。カレンダーと時間帯の選択",
      caption: "稼働可能日（予定）の登録",
    },
  },
  {
    no: "05",
    title: "稼働を開始する",
    body: "上から順に 特典 → 訪問国 → ポーカールーム → テーブル → レート → 席番号 を選ぶだけです。すべてマスタからの選択式で、キーボード入力は一切ありません。レートは店舗が登録した選択肢から選びます。1日に何回でも開始できますが、同時に進行できる稼働は1つだけです。",
    paths: ["/player/session/start"],
    shot: {
      src: "/guide/player-session-start.webp",
      alt: "稼働開始画面。特典・訪問国・ルーム・テーブル・レート・席番号の選択欄が縦に並ぶ",
      caption: "稼働開始。全項目が選択式",
    },
  },
  {
    no: "06",
    title: "稼働中の操作",
    body: "経過時間のタイマーが動きます。ここから休憩・復帰・席移動・テーブル移動・終了を記録します。テーブル移動ではレートも一緒に切り替わります。休憩時間は稼働時間から差し引かれます。稼働中はどの画面にいても、画面下部に稼働バー（経過時間・店舗・席番号）が出ます。",
    paths: ["/player/session/active"],
    shot: {
      src: "/guide/player-session-active.webp",
      alt: "稼働中画面。経過タイマーと休憩・移動・終了の操作ボタン",
      caption: "稼働中。タイマーと各種操作",
    },
  },
  {
    no: "07",
    title: "ポイントを確認する",
    body: "合計残高・有効期限・通常ポイント・特典ポイント・履歴が並びます。稼働終了直後は「承認待ち」に入り、店舗か管理者の承認後に残高へ反映されます。",
    paths: ["/player/points"],
    shot: {
      src: "/guide/player-points.webp",
      alt: "ポイント画面。合計残高と通常・特典の内訳",
      caption: "残高・有効期限・種別ごとの内訳",
    },
  },
  {
    no: "08",
    title: "ポイントで支払う",
    body: "店舗で宿泊や食事を受け取るときに、決済用のQRコード（または8桁の受付コード）を表示してスタッフに見せます。残高と有効期限のカウントダウンが同じ画面に出ます。",
    paths: ["/player/pay"],
    shot: {
      src: "/guide/player-pay.webp",
      alt: "ポイント支払い画面。残高、QRコード、8桁の受付コードと残り時間",
      caption: "QR＋8桁コード＋残り時間",
    },
  },
];

export const CHECKOUT_STEPS = [
  { n: 1, title: "読取", body: "カメラでQRを読み取るか、8桁コードを入力します。" },
  { n: 2, title: "確認", body: "プレイヤー名と現在の残高が表示されます。" },
  { n: 3, title: "商品", body: "宿泊・食事・その他から、渡す商品を選びます。" },
  { n: 4, title: "決済", body: "必要ポイントと決済後の残高を確認して確定します。" },
  { n: 5, title: "完了", body: "ポイントと在庫が減算され、プレイヤー側も即時更新されます。" },
];

export const POINT_TYPES = [
  {
    kind: "Standard",
    title: "通常ポイント",
    tone: "accent" as const,
    rows: [
      ["貯まり方", "稼働時間に比例して自動計算（例：1時間で10pt）"],
      ["ボーナス", "通算稼働時間の条件達成で加算（例：通算50時間で500pt）"],
      ["集計期間", "特典申込日から30日間で1クール。月末締めではありません"],
      ["レート", "全プレイヤー共通"],
    ],
  },
  {
    kind: "Pre-issued",
    title: "特典ポイント",
    tone: "pink" as const,
    rows: [
      ["貯まり方", "プロモーションで事前に配布。条件達成後に確定します"],
      ["使い方", "先に商品（宿泊など）を選び、その達成条件の稼働時間をクリアする形"],
      ["消化量", "1時間あたりの消化ポイントは商品ごとに異なります"],
      ["注意", "特典ポイントの消化中は、通常ポイントは貯まりません（達成後に再開）"],
    ],
  },
];

export const SHOP_SHOTS: Shot[] = [
  {
    src: "/guide/shop-point-approvals.webp",
    alt: "店舗のポイント承認画面",
    caption: "ポイント承認｜自店舗の稼働で発生した承認待ちを、承認または却下します。",
  },
  {
    src: "/guide/shop-sessions.webp",
    alt: "店舗の稼働履歴一覧",
    caption: "稼働履歴・ログ編集｜タイムラインを表示。時刻やレートの修正、終了忘れの強制終了ができます。",
  },
  {
    src: "/guide/shop-billing.webp",
    alt: "店舗の支払金額画面",
    caption: "支払金額｜運営に支払う金額をプレイヤー別と合計で確認。期間で絞り込めます。",
  },
];

export const ADMIN_OPS_SHOTS: Shot[] = [
  {
    src: "/guide/admin-dashboard.webp",
    alt: "管理者ダッシュボード。承認キューと本日の稼働",
    caption: "ダッシュボード｜承認キュー（特典・ポイント・稼働時間修正）と、本日の稼働・ポイントの動き。",
  },
  {
    src: "/guide/admin-promo-applications.webp",
    alt: "管理者の特典申請一覧",
    caption: "特典申請｜書類を確認して承認。承認すると対象国の店舗へ認証リクエストが一斉配信されます。",
  },
  {
    src: "/guide/admin-point-approvals.webp",
    alt: "管理者のポイント付与承認画面",
    caption: "ポイント付与｜全店舗の承認待ちを横断で処理。店舗側が滞ったときのバックアップにもなります。",
  },
];

export const ADMIN_MASTER_SHOTS: Shot[] = [
  {
    src: "/guide/admin-rooms.webp",
    alt: "管理者の国・ルーム管理画面",
    caption: "国・ルーム｜国の下に店舗をぶら下げる親子構造で管理します。テーブルとレートは別画面。",
  },
  {
    src: "/guide/admin-content.webp",
    alt: "管理者のコンテンツCMS画面",
    caption: "コンテンツ｜トップページの記事・プロモ・広告を投稿します。掲載位置やスポンサー名も設定可能。",
  },
  {
    src: "/guide/top.webp",
    alt: "トップページ。縦スクロールのニュースサイト型",
    caption: "トップページ｜ログインしていない人にも公開。集客の入口として使う前提の設計です。",
  },
];

export const SCREEN_ROWS: ScreenRow[] = [
  { role: "all", roleLabel: "全員", screen: "トップページ", path: "/", use: "記事・プロモ・広告" },
  { role: "all", roleLabel: "全員", screen: "ログイン", path: "/login", use: "全ロール共通。役割は自動判別" },
  { role: "all", roleLabel: "全員", screen: "新規登録", path: "/signup", use: "①仮登録" },
  { role: "player", roleLabel: "プレイヤー", screen: "ホーム", path: "/player/home", use: "次の行動・残高・募集中の案件" },
  { role: "player", roleLabel: "プレイヤー", screen: "マイページ", path: "/player/profile", use: "②特典申込・③カード登録" },
  { role: "player", roleLabel: "プレイヤー", screen: "稼働可能日", path: "/player/availability", use: "日程と時間帯の登録" },
  { role: "player", roleLabel: "プレイヤー", screen: "稼働", path: "/player/session", use: "進行中の稼働と履歴" },
  { role: "player", roleLabel: "プレイヤー", screen: "稼働開始", path: "/player/session/start", use: "特典・国・ルーム・卓・レート・席" },
  { role: "player", roleLabel: "プレイヤー", screen: "ポイント", path: "/player/points", use: "残高・内訳・履歴" },
  { role: "player", roleLabel: "プレイヤー", screen: "ポイント支払い", path: "/player/pay", use: "決済QR・8桁受付コード" },
  { role: "shop", roleLabel: "店舗", screen: "QR会計", path: "/shop/checkout", use: "読取から決済確定まで" },
  { role: "shop", roleLabel: "店舗", screen: "席マップ", path: "/shop/dashboard", use: "卓・席の状態と操作" },
  { role: "shop", roleLabel: "店舗", screen: "ポイント承認", path: "/shop/point-approvals", use: "自店舗分の承認・却下" },
  { role: "shop", roleLabel: "店舗", screen: "稼働履歴", path: "/shop/sessions", use: "ログ編集・強制終了" },
  { role: "shop", roleLabel: "店舗", screen: "支払金額", path: "/shop/billing", use: "プレイヤー別と合計" },
  { role: "shop", roleLabel: "店舗", screen: "店舗商品", path: "/shop/products", use: "ポイントで買える商品の登録" },
  { role: "admin", roleLabel: "管理者", screen: "ダッシュボード", path: "/admin/dashboard", use: "承認キューと本日の稼働" },
  { role: "admin", roleLabel: "管理者", screen: "特典申請", path: "/admin/promo-applications", use: "書類確認と承認" },
  { role: "admin", roleLabel: "管理者", screen: "ポイント付与", path: "/admin/point-approvals", use: "全店舗横断の承認" },
  { role: "admin", roleLabel: "管理者", screen: "国・ルーム", path: "/admin/rooms", use: "店舗マスタ" },
  { role: "admin", roleLabel: "管理者", screen: "テーブル・レート", path: "/admin/tables", use: "卓・席数・レートの選択肢" },
  { role: "admin", roleLabel: "管理者", screen: "換算レート", path: "/admin/exchange-rates", use: "現地通貨→円建て" },
  { role: "admin", roleLabel: "管理者", screen: "店舗アカウント", path: "/admin/shop-staffs", use: "作成・初期パスワード発行" },
  { role: "admin", roleLabel: "管理者", screen: "コンテンツ", path: "/admin/content", use: "記事・ニュースCMS" },
];

export const FAQ = [
  {
    q: "アプリのインストールは必要ですか？",
    a: "不要です。スマホでもPCでも、ブラウザからそのまま使えます。画面はスマホでの操作を前提に作られています。",
  },
  {
    q: "稼働の終了を押し忘れたらどうなりますか？",
    a: "店舗スタッフまたは管理者が強制終了できます。終了後も時刻やレートは編集できるので、実際の稼働時間に合わせて修正できます。",
  },
  {
    q: "休憩の回数や時間に上限はありますか？",
    a: "システム上の上限は設けていません。長すぎる場合は店舗側が退出操作でコントロールする運用です。休憩の時間は稼働時間から除外されます。",
  },
  {
    q: "どの店舗でもプレイできますか？",
    a: "プレイヤーは特定の店舗に所属しません。ただし稼働開始画面に出てくるのは、特典申込を受け入れた店舗だけです。",
  },
  {
    q: "QRを読み取れないときは？",
    a: "プレイヤー側に表示される8桁の受付コードを、スタッフが手入力しても同じ決済ができます。店舗端末にカメラがない場合も、自動でコード入力に切り替わります。こちらも3分で失効します。",
  },
  {
    q: "ポイントの残高がプレイヤー同士で見えることはありますか？",
    a: "ありません。プレイヤーが見られるのは自分のポイントのみです。店舗スタッフには円建てポイントは見えず、自店舗の支払金額だけが見えます。",
  },
];
