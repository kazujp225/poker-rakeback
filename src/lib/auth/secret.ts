// JWT 署名鍵。ハードコードの fallback を持たせると、環境変数の設定ミス1つで
// 公開値の鍵に落ち、管理者JWTを偽造されうる（監査 I-03）。ビルド時であっても
// プレースホルダへ落とさない（それ自体がハードコード秘密になり、NEXT_PHASE の
// 誤設定で実行時に混入しうるため）。未設定なら常に起動を失敗させる。
// ビルド環境でも AUTH_SECRET を必ず与えること（CI は使い捨てのダミー値でよい）。
export function resolveAuthSecret(): string {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET
  if (secret?.trim()) return secret
  throw new Error(
    "AUTH_SECRET (または NEXTAUTH_SECRET) が設定されていません。`openssl rand -base64 32` で生成して設定してください。",
  )
}

