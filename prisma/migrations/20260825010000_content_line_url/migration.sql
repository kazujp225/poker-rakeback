-- プロモごとの公式LINE URL。未設定時はアプリ側の既定URLを使う。
-- 4e89454 で schema.prisma にのみ追加され、マイグレーションが無かったため
-- 本番DBにカラムが存在せず content_items への全クエリが失敗していた。
ALTER TABLE "content_items" ADD COLUMN IF NOT EXISTS "lineUrl" TEXT;
