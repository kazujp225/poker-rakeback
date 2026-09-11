# 本番稼働前の検証記録

対象: https://poker-rakeback.onrender.com/ 。実施日: 2026-09-09〜10 JST。
修正ブランチ: `final-branch`。ベース: `origin/main=4204e7abd30f58aee45d3d0b213f86e50991ffc1`。

既存フォルダの未コミット変更を保全するため、隣の `poker-rakeback-final` に独立worktreeを作成し、最新mainをfetch・pullした。既存のリファクタリング作業は含めていない。修正版の目視・ページ監査は隔離DBと本番モードのHTTPSサーバーで行った。E2Eは各回リセットする別の隔離DBとNext.js開発サーバーを使用し、開発用HMRの影響を除外した。公開サイトへのデプロイは実施していない。

## 方法

複数の一次資料を調べ、以下を採用した。

- [Playwright Best Practices](https://playwright.dev/docs/best-practices): 利用者に見える操作と結果を検証。ロールごとにブラウザコンテキストを分離し、失敗時はスクリーンショット・動画・traceを保存。
- [Playwright Accessibility Testing](https://playwright.dev/docs/accessibility-testing): `@axe-core/playwright` を導入。WCAG A/AAの自動検査に、目視、画面座標でのマウス操作、キーボード・フォーカス確認を組み合わせた。
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/) / [Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html): 320・375・768・1440 CSS px、明暗テーマ、入力ラベル、文字コントラスト、操作領域を確認。表の内部スクロールとページ全体の横はみ出しは区別する。
- [OWASP Authorization Testing Automation](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Testing_Automation_Cheat_Sheet.html): 管理者・店舗・プレイヤーの権限境界、別店舗・別利用者のデータ、未ログイン状態、不正入力を検査。

HoloによるOS操作を2回試したが、Chromeへの入力先の切替が安定せず中断した。代替として専用の画面付きChromiumを開き、スクリーンショットを見て座標を決め、マウス・キーボードで管理者ログイン、モバイルのコンテンツ作成・閉じる操作、ログアウト、店舗の座席ダイアログ、プレイヤーのポイント・QR画面、本人確認審査の確認ダイアログとキャンセルを操作した。これにPlaywrightの自動操作を併用した。スマートフォン実機での操作ではなく、モバイル画面・ブラウザのエミュレーションである。

## 検証範囲

| 範囲 | 検証内容 |
|---|---|
| 公開ページ | トップ、ニュース・特集・イベント・特典の一覧と詳細、見積り、利用規約、プライバシー、ログイン・登録・再設定、デザイン比較・システム図 |
| 管理者 | ダッシュボード、特典申込・本人確認・ポイント承認、コンテンツ作成・編集・公開・公開終了、プレイヤー詳細、店舗・テーブル・スタッフ、稼働・修正、ポイント・商品・為替・大会などの管理画面 |
| 店舗 | フロア・座席、来店予定、プレイヤー・稼働履歴、ポイント承認、支払額、商品、QR会計、その他メニュー |
| プレイヤー | ホーム、プロフィール・登録情報・本人確認、特典申込、稼働開始・休憩・終了、ポイント、交換・チケット・QR、言語切替 |
| 境界・異常系 | ロール・店舗の分離、未認証アクセス、ログアウト後のアクセス、重複送信、競合、遅い応答、ネットワーク失敗、レート制限、ファイル形式・サイズ、期限・ポイント台帳 |

本番URLでは提供された3アカウントでログインし、51ルート×2幅の102観測を確認した。画像保存の実接続確認として、管理者で `QA release check 20260910 image upload` という下書きを1件作成し、検証用PNGをアップロードした。アップロード応答200、保存後の画像表示成功を確認し、その下書きを終了状態にした。一般公開はしていない。終了済みレコードと検証画像はサーバーに残っている。既存のパスポート・航空券画像4枚の表示と、375pxでの拡大・閉じる操作も確認した。

決済、承認、取消、在庫やポイントを変更するジャーニーはローカルの隔離PostgreSQLで行った。E2EのDBリセットには既存の安全ガードを使用し、QAデータ操作の安全性テストも実行した。

## 修正した問題

1. **ログアウト後に認証が復活する競合。** ログアウト前に開始した遅い応答が、Auth.jsのmiddlewareで再発行されたCookieを返していた。middlewareの認証確認ではCookieを再発行させず、認証Route Handlerがログイン・更新・ログアウトのCookieを管理するようにした。3ロールで保護画面302・非公開API401を確認する回帰テストを追加。
2. **入力開始直後に認証フォームの値が消える。** Reactの準備完了までログイン・新規登録・再設定の入力欄と送信ボタンを無効化。JavaScriptを意図的に遅らせるテストをChrome・WebKitで追加。
3. **管理者の申込フィルターが古い応答で上書きされる。** リクエストの世代と現在のフィルターを照合し、過去の成功・失敗応答や更新コールバックを無視する。修正前に失敗、修正後に成功する遅延応答テストを追加。
4. **プレイヤーホームの3リンクが404へ遷移する。** ニュースは `/news`、募集中案件は `/benefits` に修正。320pxとPC幅で実際のクリック・遷移を検証。
5. **フォームのラベルと入力欄が対応していない。** 共通FormRowで単一入力にIDを関連付け、独自レイアウトの対象店舗、登録情報、本人確認、特典申込、稼働開始、店舗フィルターにも対応を追加。
6. **薄い文字やホバー時の文字が読みにくい。** プロフィール、ポイント、各管理画面、見積り、特典詳細、デザイン比較、システム図などを修正。意味別の文字色、テーブル行とボタンのホバー色を明暗テーマで確認。
7. **通知領域・本文の構造、タップ・キーボード操作。** 通知にregion、トップ本文にmainを追加。画像リンクの操作領域、画像入力の幅、比較画面の矢印ボタン名・スクロール領域のキーボード操作を修正。
8. **「削除」の表示と実動作が不一致。** 履歴を保持する既存の終了処理に合わせて、コンテンツのボタン・確認・完了表示を「公開終了」に変更。終了後の一覧保持と公開詳細404を検証。
9. **翻訳とテストの追随漏れ。** 分割されたトップ見出し、新しい確認文言の翻訳を追加。現行の画面・権限・台帳仕様に合わせて既存テストの期待値を更新し、操作結果の検証を保持。
10. **QA台帳検査の時点の誤り。** balanceAfterを現在残高と比較していた検査を、承認・記帳時点の残高と比較するよう修正。過去日付承認、期限切れ、同時承認と不正スナップショットを検証。seedの承認時刻も有効時刻と整合させた。業務の台帳計算は変更していない。
11. **本人確認を提出しても管理者が審査画面へ進めない。** プレイヤー側に提出フォームが残る一方、管理者の本人確認URLが特典申込へ転送されていた。本人確認審査画面と「その他」からの導線を復旧。ページングされた申請の取得、画像表示、確認ダイアログ、承認・却下、再試行、二重操作防止を実装し、画像APIの認可エラーも適切なHTTPステータスに修正。DB更新と本人側の結果表示も検証対象に追加。
12. **レポートの操作と読みにくさ。** 3種類の表示モード、店舗・並べ替えのラベル、シートのキーボードスクロール、プレイヤー詳細を開く操作を改善。
13. **キャッシュ済み書類画像が透明のままになる。** 画像のonLoad後にeffectが読み込み状態を未完了へ戻す競合を修正。実際の画像のcomplete・naturalWidthから初期状態を同期し、画像が読み込み済みかつopacity=1になることを回帰テストで確認。
14. **開発用HMRによるWebKit E2Eのログイン中断。** 通信traceで認証成功後の自動再読み込みと遷移キャンセルを確認。本番モードのHTTPSではWebKitログインが成功した。QA・決済テストのログインヘルパーで [PlaywrightのWebSocketルーティング](https://playwright.dev/docs/api/class-page#page-route-web-socket) を使い、開発専用 `/_next/webpack-hmr` だけを接続しないようにした。認証・業務APIのモック化やassertionの緩和は行っていない。
15. **依存パッケージの脆弱性。** Prisma経由のmysql2を修正版3.24.4へ固定し、tsxを更新して影響を受けるesbuildを解消。最終npm auditで開発依存を含め0件。

## 最終結果

| 検証 | 結果 |
|---|---|
| production build | 成功 |
| TypeScript（アプリ／QAスクリプト） | 両方成功 |
| リポジトリ指定lint | 成功。既存のlint対象は店舗の3ファイルに限定される |
| Vitest | 80ファイル・1,088件成功。DB依存のI-07、I-08、台帳検査も実行し、skipなし |
| 既存＋追加Playwright全体 | 295件成功。その後に加えた本人確認3件と関連画像プレビュー2件も成功 |
| 最終版の主要ジャーニー | PC Chromium 17/17、Android相当 Chromium 17/17、iPhone相当 WebKit 17/17。最終の連続実行で計51件すべて成功 |
| QAデータ安全性 | 64件成功（全体295件にも含まれる） |
| 修正版のページ監査 | 71の要求URL（旧URLからの転送も含む）×明4幅・暗2幅の426観測。各URL・幅・配色について修正後の最新観測を集約。axe違反0、ページ全体の横はみ出し0、ページJavaScript例外0 |
| データ入り稼働レポート | 4幅×2配色×3表示の24組合せでaxe違反・横はみ出し・例外0。プレイヤー詳細のキーボード開閉も8組合せで成功 |
| npm audit | 本番・開発依存を含め脆弱性0件 |

ビルドには既存のNext.js workspace root推測とESLint設定関連の警告が残る。開発サーバーでのE2Eでは画面遷移・ログアウトに伴うリクエスト中断ログ（aborted/ECONNRESET）が出た。ページ例外・テスト失敗とは分けて記録している。

ローカル監査の6観測（特典申込ページの明4幅・暗2幅）では、架空のQA画像パスとSupabase秘密領域の資格情報が未設定のため `/api/promo/document` が500となる観測が残る。これをアプリの成功結果には含めていない。書類ビューアの表示・エラー処理はE2Eで検証し、公開画像の実アップロードは公開サイトで別途確認した。

公開サイトの計測は375・1440px、トップ・ログイン・ニュース・特典一覧の8観測。LCPは160〜2,212ms、CLSは0〜0.000499。ネットワーク制限なしの単発ラボ計測であり、[Core Web Vitals](https://web.dev/articles/vitals) の実利用者75パーセンタイル、INPや多数同時接続の保証ではない。

## レビュー

1回目（実装・動作レビュー）: 認証middlewareとAuth.js内部のCookie処理、フィルターの非同期競合、ラベルのID保持、台帳の時点、依存修正、E2Eの期待値をコードと再現結果で確認。「削除」と実際の終了処理の不一致を修正し、翻訳追加・整形を反映した。最終追加分の本人確認について、既存API・ページング・二重審査拒否・失敗時の再試行・画像削除の仕様を照合。キャッシュ画像とレポートの修正も回帰テストおよび実画面で確認した。

2回目（差分・証跡レビュー）: 最終差分を読み直し、既存テストの期待値が実装の仕様と一致すること、QAのDB分離、秘密情報・個人情報・自動生成画像をコミットに含めないことを確認。テストログと監査の件数を照合し、中断した試行や重複観測を成功件数に含めていないことを確認した。追加レビューではHMR抑止の対象が開発専用WebSocketに限定されることも確認。フォーカス復帰テストはキーボードで開いたダイアログをキーボードで閉じる手順へ修正した（[Safariはクリックでボタンをフォーカスしない](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/button#clicking_and_focus)ため）。両レビューは同一エージェントによる別工程で、第三者レビューではない。

push前の必須ゲート: `.githooks` を有効にし、変更をコミットした後に `git fetch origin main` → `git merge-tree --write-tree origin/main HEAD` → base SHAの再照合を行う。競合時はpushしない。mainへのマージ・force push・デプロイは行わない。

## 本番稼働前に残る確認

- 認証メールの実受信から登録・パスワード再設定完了までの本番経路。提供された `p.test` アドレスでは受信確認できず、受信可能なテストアドレスを依頼済み。メールの非列挙応答、不正・期限切れトークン等は自動テスト済み。
- 本番の非公開書類ストレージを使った本人確認・特典申込のアップロード・閲覧・審査・画像削除までの一連の実接続確認。既存画像の閲覧と、モックを用いた削除成功／失敗の単体テストは確認済み。
- iPhone/Android実機のカメラ許可とQR読取、実ネットワーク・実運用データ量・想定同時利用者数での確認。
- このブランチをレビュー・デプロイした後の本番スモークテスト。バックアップからの復旧や本番監視の運用確認は今回の検証範囲外。

自動検査の成功は全障害の不存在やWCAGの完全適合を保証するものではない。上記の外部接続・実機・デプロイ後確認を残した状態で、無条件の本番稼働可とは判定しない。

## 再実行と証跡

Node 22を使用。`npm run typecheck`、`npm run typecheck:qa`、`npm run lint`、`npm test`、`npm run test:qa-data-safety`、`npm run e2e`、`npm run e2e:release`。DB依存テストには隔離DBの `I07_TEST_DATABASE_URL`・`I08_TEST_DATABASE_URL`・`LEDGER_INVARIANT_DATABASE_URL` を明示する。I-07は新規DBが必要。E2Eは順次実行し、同じDBを並列リセットしない。

`npm run audit:browser` は `RELEASE_BASE_URL` を必須とし、環境変数で各ロールの資格情報、画面幅、配色、追加ルート、出力先を指定する。`RELEASE_BROWSER=webkit` も利用可能。既定は320・375・768・1440px。証跡はリポジトリ外に保存する。

ローカル証跡（端末の一時ディレクトリ。公開リポジトリには含めない）:

- `/tmp/poker-final-unit-complete.log`、`/tmp/poker-final-build-complete.log`、`/tmp/poker-final-typecheck-complete.log`、`/tmp/poker-final-typecheck-qa-complete.log`、`/tmp/poker-final-lint-complete.log`
- `/tmp/poker-final-e2e-verified.log`、`/tmp/poker-final-kyc-tests2.log`、`/tmp/poker-final-release-stable.log`（最終51件）、`/tmp/poker-final-release-complete.log`・`/tmp/poker-final-webkit-hmr.log`（切り分け前の失敗記録）、`/tmp/poker-final-qa-safety.log`
- `/tmp/poker-final-consolidated-audit.json`（最新結果の集約）、`/tmp/poker-final-report-check/results.json`（データ入りレポート24組合せ）
- `/tmp/poker-final-live/results.json`、`/tmp/poker-final-live-player-public/results.json`、`/tmp/poker-final-live-public/results.json`
- `/tmp/poker-final-live-upload.log`、`/tmp/poker-final-live-private-verified.log`、`/tmp/poker-final-live-preview-verified.log`、`/tmp/poker-final-live-performance.json`
- `/tmp/poker-final-gui-kyc-confirm.png`、`/tmp/poker-final-gui-kyc-cancel.png`、`/tmp/poker-final-visual-*.png`（画面付きブラウザでの操作証跡）

パスワード・Cookie・QR・個人情報を含み得る画面証跡はGitに含めていない。既存の追跡済みスクリーンショットもテスト実行による自動更新を取り消した。

## 2026-09-10 本番反映後の追加確認

ユーザーの本番反映・マージ指示によりPR #156をmainへマージし、Renderの `198300cb` デプロイがliveになったことを確認した。mainのCIも成功。管理者・店舗・プレイヤーのログイン、主要画面、ログアウト後の保護をChromium/WebKitで操作した。実データ読込後のプレイヤー残高とニュース・特典への遷移も確認した。

本番28ルート×375/1440pxの56観測で4観測に問題があったため、追加修正した。

- ポイント履歴の単位 `pt` の不透明度を戻し、金額と同じコントラストで表示する。
- 本人確認「未提出」の文字色をテーマの `--ink-3` に変更する。
- トップページの初回表示でまれにReact 418が発生。ブラウザ内の診断では、ページのルートdivを期待する位置でheadのmetaを参照していた。翻訳によるテキスト書換えは発生していなかった。headに入れるテーマ復元文字列がclient boundary経由の参照になっていたため、共有モジュールへ移してサーバー側で確定させる。復元スクリプト自体と保存キーは変更しない。

追加検証:

- 本番形式ビルド・アプリ／QA型チェック成功。
- 修正前の本番で10回中2回の描画不一致を記録。診断用ブラウザ内でテーマ文字列の参照だけを直接値にした比較では20回エラーなし。本番サービスのコードやデータをこの比較操作で変更していない。
- ローカルの本番形式ビルドで、新規ブラウザコンテキスト30回（ライト／ダーク交互）の初回表示・FAQ操作が描画エラーなし。
- JavaScriptを保留した状態の配色・SSR表示と、その後のFAQ操作を確認する回帰テストを追加。desktop Chromium / mobile Chromium / mobile WebKit × light/darkの6件成功。
- WebKitでページ遷移時の通信キャンセルをaccess-controlエラーとして記録したケースがあった。通信完了を待つ切り分けではこのエラーは消えた。React 418は別途再現したため、通信キャンセルと一括して除外していない。

追加差分のセルフレビューも2回実施した。1回目はテーマのserver/client境界・保存キー・初回表示動作と配色トークンを確認。2回目は差分全体、型チェック／本番ビルド、6件の回帰テスト、30回の初回表示確認を照合した。外部レビュアーによる承認ではない。

証跡: `/private/tmp/poker-production-audit/results.json`、`/private/tmp/poker-production-hydration-fiber.log`、`/private/tmp/poker-production-hydration-inline.log`、`/private/tmp/poker-local-production-hydration.log`、`/private/tmp/poker-followup-playwright.log`。追加修正のマージ・デプロイ後の最終結果は追加PRに記録する。上記のメール実受信・非公開書類の全工程・実機カメラ・運用確認は引き続き残る。

## 2026-09-11 通常ヘッダーの文字重なり

本番の320×568px追加確認で、店舗ヘッダーの文字がテーマ切替アイコンへ重なることを目視で発見した。主要画面・認証の6ケースは成功していたが、ページ全体の横幅やボタン矩形だけでは、ブランド枠から描画文字がはみ出す問題を検出できなかった。

通常のAppFrameでブランドの縮小を許可し、狭い画面では文字を省略して操作ボタンの幅を確保する。店舗とプレイヤーに適用し、管理者専用ヘッダーとデスクトップナビの構造は維持する。全文はDOMに残り、リンクのアクセシブル名を省略しない。

最初の矩形検査だけの2ケースは旧実装でも成功したため、ブランドのscrollWidthとclientWidthも比較する回帰検査を追加した。強化後は修正前の店舗320px日本語で失敗し、プレイヤーは成功した。修正後は店舗・プレイヤー各ケースで6幅（320/359/375/768/1024/1440px）×5言語、高さ568pxの文字はみ出し・操作矩形の重複/画面境界・中心遮蔽・縦横24px以上を確認し、言語/配色切替、別ページからブランドリンクで戻る操作、ログアウト後のAPI401も検証した。

最終のPC Chromium・携帯Chromium・携帯WebKitで新規2件＋既存管理者1件がそれぞれ成功、計9件。新規2件は3ブラウザ計6ケース内で180組合せを観測したもので、180の独立ジャーニーではない。初回の修正後試行はレイアウト検査を通過したが、外部フォント遮断がログアウト先でpageerrorを発生させた。既存テストと同じGoogle Fonts CSSのみの空応答を使い、pageerrorの除外や認証のモック化をせず再検証した。本番フォントや実機キーボードはこの隔離テストでは検証していない。本番反映後は実フォントの読み込みを待って別途確認する。

証跡: `/private/tmp/poker-default-header-red-verified.log`、`/private/tmp/poker-default-header-desktop.log`（途中失敗）、`/private/tmp/poker-default-header-desktop-verified.log`、`/private/tmp/poker-default-header-mobile.log`、`/private/tmp/poker-default-header-webkit.log`と各画像/trace。
