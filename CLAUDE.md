# Gitルール

- `main` / `develop` 上では絶対に作業しない。開始前に `feature/<内容>` ブランチを切る。
- 今のブランチが `main` なら、作業せずまずブランチを切る。
- `git push` は明示的に頼まれた時だけ実行する。force push は絶対にしない。
- 作業開始時に `git config --local core.hooksPath .githooks` を設定し、`--no-verify` でhookを回避しない。

- 作業終了時に「ブランチ名・変更内容・pushしたか」を報告する。

# UIルール

- ヒーロー画像内のタイトル（POKER BANANA等）は、いかなる画面幅でも見切れてはならない。`object-position` は必ず `left` 基準にし、タイトルの左端が切れないことを確認する。
