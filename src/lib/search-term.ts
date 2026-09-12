/** Prisma の contains は % _ \ をワイルドカード／エスケープとして扱うため、リテラル一致にする。 */
export function escapeLikePattern(term: string): string {
  return term.replace(/[\\%_]/g, "\\$&");
}

/** NUL などの制御文字は Postgres がエラーにするため、検索語として受け付けない。 */
export function hasControlChars(term: string): boolean {
  return [...term].some((ch) => {
    const code = ch.charCodeAt(0);
    return code < 0x20 || code === 0x7f;
  });
}
