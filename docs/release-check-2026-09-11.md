# 本番稼働前 最終チェック（2026-09-11〜12）

対象: https://poker-rakeback.onrender.com/ 。デプロイ済みコードは `origin/main` = `2cd3b1a`（CSS バンドル内の PR #193 由来トークンで一致を確認）。
修正ブランチ: `final-branch`（`origin/main` を fast-forward した worktree `poker-rakeback-final`）。既存フォルダの未コミット作業は含めていない。
指示書: `refactor-instructions.md`。PM = Claude Fable 5.1、実装・目視レビュー・フロー検証・コードレビュー = Claude Opus 5 のサブエージェント。

## 方法

複数の一次資料（BrowserStack の Website QA / Responsive Breakpoints、Webstacks の Responsive Checklist、aqua と Drizz の i18n テスト、Playwright Visual Testing の各ガイド、W3C WCAG 2.2 SC 2.5.8）を調べ、以下を採用した。

1. **自動スイープ**（Playwright、既存依存のみ。新規 `npm run e2e:release:sweep` → `npm run e2e:release:report`）: 4 役割（未ログイン/プレイヤー/店舗/管理者）× 3 端末（PC 1440×900 Chromium、Pixel 7 Chromium、iPhone 15 WebKit）× 5 言語（ja/en/zh/hk/ko。WebKit は ja/en）。各ページで全画面スクショ、console error / pageerror、同一オリジン HTTP 4xx/5xx、ページ全体の横スクロール、画面外はみ出し要素、クリップされた文字、24px 未満のタップ領域、未翻訳（かな残り）を機械計測し、内部リンクの死活を GET で確認。資格情報は環境変数のみ。
2. **既存の axe 監査**（`npm run audit:browser`）: 公開 11 ルート × 4 幅（320/375/768/1440）× 明暗、ログイン後 3 役割 × 2 幅 × 明暗。
3. **目視レビュー**: スイープの全画面スクショを分割・縮小し、役割×端末ごとに全枚数を閲覧して重なり・ズレ・切れ・未翻訳を判定。管理画面は内部スクロールのため全体を撮り直して下部も確認。
4. **対話フロー検証**: 役割ごとに本番へログインし、ナビ・言語/テーマ切替・検索/絞り込み/ページ送り・ダイアログ開閉・バリデーション（不正値のみ）・ログアウト後の保護を Playwright で操作。承認/作成/削除/決済/セッション開始などの不可逆操作は実行していない。検証前後で主要一覧の件数差分ゼロを確認。なおスイープとフロー検証は本番へのログイン（3 ロールのセッション作成）と GET を行うため副作用ゼロではない。特に `/player/pay` の表示は受付コードを発行し、1 時間 60 回の発行上限を消費する（後述）。
5. Claude in Chrome（computer use）はこの環境でブラウザ拡張が未接続のため使用できず、ヘッドレス実機ブラウザ＋スクショ目視で代替した。

## 観測数

| 項目 | 数 |
|---|---|
| スイープのページ観測 | 828（desktop 345 / mobile 345 / webkit 138） |
| axe 観測 | 公開 88、ログイン後 164 |
| 目視スライス | desktop 500、mobile 1,173、webkit 492、管理画面全体 338 |
| フロー検証スクショ | public 294 / player 258 / shop 272 / admin 294 |

## 修正前の結果サマリ

- ページ全体の横スクロール: 828 観測すべて 0。アプリ由来の console error 0（WebKit の CSP-Report-Only 警告と、存在しないルート `/auth/oauth-complete` の 404 を除く）。HTTP 4xx/5xx 0。
- pageerror: React #418（hydration mismatch）が公開ページで 3 件（断続的）。
- axe: 公開ページ違反 0。ログイン後は `player/session/start` の薄文字と `admin/campaigns` の赤文字ボタンのコントラストのみ。
- フロー: 3 役割ともナビ・ダイアログ・フィルタ・ページ送り・ログアウト保護は正常。HTTP エラー 0。
- 目視: 入力欄が見えないフォーム、多言語の取りこぼしと誤訳（最多）、管理テーブルの EN 崩れ、320px でメニューが画面外、などを検出。

## 修正した問題

1. **入力欄が両テーマで不可視。** `theme.ts` の `BORDER = "transparent"`（借景デザイン）と `background: transparent` の組合せで、問い合わせ・パスワード再設定・登録情報・稼働予定・特典申込など 15 ファイル 28 コントロールに枠も面もなかった。共通 `inputCls` にサーフェス/枠/文字トークンを持たせ、各ページの透明オーバーライドを撤去。両テーマで枠と面を検証する `tests/form-input-visibility.spec.ts` を追加（旧コードで失敗、新コードで成功）。
2. **多言語の取りこぼし・誤訳。** 辞書 `ui-translation-overrides.ts` に 128 エントリ（4 言語 512 訳）を追加し、`ui.{en,zh,hk,ko}.json` の 584 値（en 179 / zh 157 / hk 157 / ko 91）を修正（キー数 2,586 と順序は不変）。誤訳（休憩→打破、セッション→会议、複製→繁殖、テーブル・レートマスタ→表费率大师/테이블 속도 마스터、承認待ち→等待核心、会場→회장、あと◯日→Later ほか）、英語の大小文字・書式ゆれ、韓国語の助詞を修正。`locale === "en"` の三項演算子で zh/hk/ko が日本語に落ちていた player/home・login・theme-menu を辞書経由に変更。「該当 {n} 件」「1〜{a} / {b}件」「承認待ち（{n}件）」など複数テキストノードに分かれて部分翻訳になっていた箇所を単一文字列に統合。社内資料ページ `/estimate` `/system-map` は機械翻訳で金額単位が崩れる（zh で万→百万）ため `data-no-translate` で日本語固定。
3. **管理テーブルの EN 崩れ（PR #193 の回帰）。** `:root[lang]` の `overflow-wrap: anywhere` が全セルの最小幅を 1 文字にして列を潰していた（content の「l/i/n/e/u/p」、promo-applications の列崩壊）。語単位の折返しと表ごとの列幅配分に置き換え、sticky 操作列の `min-width` 超過で隠れていた備考列とバッジ重なりを解消。カード表示の `thead{position:absolute}` が包含ブロックを持たず文書高を伸ばしていた問題（players/[id] の 3,500px）も `position: relative` で修正。管理ヘッダーのブランド名が iPhone 幅で「管…」になる境界も修正。`tests/admin-table-layout.spec.ts` を追加。
4. **React #418（hydration mismatch）。** 描画前に走らせる `<style>` と 2 つのインライン `<script>` を手書き `<head>` に置いていたため、Next.js が chunk の `<script async>` を head に出し入れするタイミングと重なると React が走査位置を失っていた。head から body 先頭へ移動（描画前の適用は不変）。本番のスイープ再現（306 ロードで 2 件）と DOM 変化タイムラインで機序を確認。`tests/language-loading.spec.ts` に TZ 差ありの hydration 回帰テストを追加。
5. **320px で言語/テーマメニューが画面外。** sticky ヘッダー内で下方向にしか開かず、簡/繁/KO と「ダーク」がタップ不能だった。`use-anchored-menu.ts` に共通化し、収まらないときは上に開く／高さを制限。
6. **レイアウト。** 店舗ページの左右余白が 1200px 中央寄せと全幅で混在（`app-frame.tsx` の `max-w-full` が上限を無効化）→ 統一。EN ボトムナビの 3 タブだけ 2 行になる kicker を撤去。EN のポイント承認操作列の折返しとバッジ背景のはみ出し、プレイヤープロフィール EN ヘルプ文の 1 行クランプ、募集カードのルーム名切れ、イベント詳細の関連大会カード幅、signup / email-verified の見出し二重表示、登録ステッパー「1→3」、問い合わせフォームのモバイル配置、ページャの「Next」孤立、各種セレクトの文字切れを修正。大会金額が生値（`5000000000`）で出る件は 5 桁以上の数字列に桁区切りを入れるフォールバックを追加（`src/lib/news.ts`、単体テスト付き。4 桁の `5500` は年号との区別がつかないため整形せず、通貨付きの正しい値へのデータ修正が必要）。
7. **アクセシビリティ・機能。** opacity で薄くしていた文字をトークン色に変更（axe コントラスト）。座席ボタンに aria-label と状態属性。一括選択チェックボックスを 13px から 44px 相当のタップ領域に拡大。稼働履歴「詳細」リンクや副リンクのタップ領域を 24px 以上に。QR 会計で 8 桁未満のまま Enter しても検証文言が出なかった件、存在しないルーム ID で無限ローディングになる件を修正。
8. **検証基盤。** リリーススイープ（`playwright.release-sweep.config.ts`、`tests/release/`、`scripts/release-sweep-report.ts`）を追加。ローカル E2E のポートを `E2E_PORT` で変更可能にした（port 3000 を別プロセスが占有していても実行できる）。

## 報告のみ（コードでは扱わない・判断が必要）

- **本番データ**: `/benefits` と特典詳細に内部移行レコード「参照復元済みプロモーション」が公開表示。キャンペーンに `ghhkkhgkhfh（複製）` `,ngih` `テストアカウンろ` 等のテスト名、プレイヤー名 `阿蘇jだ`。大会「JOPT Manila」の金額に通貨がない。特典カード説明のブランド名重複・絵文字混入。→ 公開前にデータ清掃を推奨。
- **コンテンツ**: `/terms` `/privacy` が「準備中」のまま。
- **公開範囲**: `/estimate` `/system-map` `/design-selector` が公開 URL で到達可能（今回は日本語固定のみ）。
- **仕様確認**: プレイヤーの稼働可能日の追加/削除 UI、お気に入り追加 UI、ポイント履歴の絞り込み、`/player/exchange` `/player/tickets` が `/player/pay` へリダイレクトする点、ホームの店舗スクローラーが未マウント（デッドコード）。管理者一覧の列ヘッダー並べ替え・検索欄の有無。店舗デスクトップにヘッダーナビがない（プレイヤーと不統一）。
- **管理者の承認確認**: 一覧ページの「承認」（単票・一括）に確認ダイアログがなく、ダッシュボードと不整合。今回は未修正（業務フローの判断が必要）。
- **その他**: 未ログインで存在しない URL が 404 ではなく `/login` へ。プレイヤープロフィールの店舗名「-」・ルーム 0（bootstrap API の返却範囲）。レポートのプレイヤー別シートが店舗フィルタを無視。

## 検証上の注記

- 翻訳オーバーライドの重複検出テストは日本語キーと alias のみを対象にしている。実行時の引き当てには en/zh/hk/ko の値も使われるため、他言語の同一値による衝突（後勝ち）は既存分を含め検出していない。

- モバイル目視で「`/player/pay` の QR が表示されない」と出たのは、テストアカウントが 1 時間 60 回の発行上限（`point-payments.ts` `PLAYER_CODE_ISSUE_LIMIT_PER_HOUR`）に達したため。フロー検証（新規ログイン）では QR 正常。仕様どおり。
- 管理画面は `.admin-console-main` の内部スクロールのため fullPage スクショが 1 画面分しか写らない。内部スクロールを解除した再撮影で下部を確認した。
- ヘッドレス WebKit のクラシックスクロールバー、遅延読込画像の空白、CSP-Report-Only 警告は取得環境由来で不具合ではない。
- 本番の React #418 は修正版のデプロイ後にスイープを再実行して 0 件を確認する必要がある（ローカルでは再現しない競合）。

## 修正後の検証

| 検証 | 結果 |
|---|---|
| `npm run typecheck` / `npm run typecheck:qa` / `npm run lint` | 成功 |
| Vitest | 98 ファイル 1,418 件成功（DB 依存 212 件 skip）。`native-bcrypt.test.ts` は高負荷時に既定 5 秒のタイムアウトで落ちることがあるため `--testTimeout=30000` で実行 |
| `next build`（CI 同等のダミー AUTH 環境変数） | 成功（既存のワークスペース警告のみ） |
| Playwright release スイート（`playwright.release.config.ts` の全 spec、desktop-chromium / mobile-chromium / mobile-webkit） | 3 プロジェクトとも全 spec 成功。ローカルのメモリ不足で一括実行が強制終了されたため、`E2E_PORT=3300` で 7 ファイル前後のバッチに分けて順次実行した（desktop 8 バッチ、mobile 6、webkit 8）。初回に落ちた 12 件はすべて再実行で成功: 負荷起因の goto/waitForURL タイムアウト（point-payment、release-readiness、session-revocation、master-create-recovery、point-balance-limit、shop-history-filters）と、開発サーバー＋WebKit 固有の「fetch 中断が access control checks の pageerror になる」既知事象（admin-user-recovery、favorite-integrity、language-loading）。座席ボタンの読み上げ名変更に伴い 3 spec のロケータを更新し、履歴フィルタの競合テストは他 spec のデータに依存しないよう期間を絞った |
| `tests/player-language-integrity.spec.ts`（公開 12 ルート・プレイヤー 9・店舗 2 × en/zh/hk/ko） | 12 件成功 |

## レビュー

push 前に別々の Opus レビュアーが 2 回、読み取り専用で全差分をレビューした（実装担当とは別エージェント。第三者レビューではない）。

1 回目（実装・回帰レビュー）: Blocker 0 / High 6 / Medium 12 / Low 7。High はテスト内のセッション固有スクショパス、`% 達成` の辞書キー不一致（EN 退行）、韓国語「レート→블라인드 레벨」一括置換の為替・付与率・レイトチェックアウトへの巻き込み、zh/hk 為替画面の用語分裂、hk の更新漏れ、zh/hk の誤語残り。25 件すべてに対応した（重複キー検出テストの追加、`E2E_PORT` の検証、本番 URL への無条件フォールバック撤去、rooms/[id] の通信失敗と該当なしの区別、数値整形の年号誤爆回避などを含む）。

2 回目（1 回目の修正確認＋差分全体）: 1 回目 25 件は OK 21 / 部分 4 / NG 0。新規は Blocker 0 / High 0 / Medium 5 / Low 8 で push 可の判断。データ安全性・シークレット・`.gitignore`・`layout.tsx` の head→body 移設・`inputCls` の Tailwind 競合・`E2E_PORT` は問題なしを確認。Medium のうち送信ボタン位置テストの判定式、zh/hk の「テーブル＝表」残り、ko 助詞、ドキュメントの未記入・数値ずれ・副作用注記は対応した。重複検出テストの対象範囲（日本語キーと alias のみ）と、汎用テーブルの `overflow-wrap: anywhere`（`table-layout: fixed` のため実害なし）は既知事項として残す。

## 再実行手順

- 本番スイープ: `RELEASE_BASE_URL`（必須。未設定なら設定が throw する）と `RELEASE_PLAYER_EMAIL` 等 6 変数を環境に入れて `RELEASE_BASE_URL=https://poker-rakeback.onrender.com npm run e2e:release:sweep`、集計は `npm run e2e:release:report`（出力 `tests/artifacts/release-sweep/`、Git 管理外）。
- 検証が済んだら `npm run e2e:release:clean` で `tests/release/.auth/`（本番セッション storageState）と `tests/artifacts/release-sweep/` を削除する。
- axe: `RELEASE_BASE_URL=... npm run audit:browser`。
- ローカル E2E: port 3000 が使用中なら `E2E_PORT=3300 npm run e2e:release`。
