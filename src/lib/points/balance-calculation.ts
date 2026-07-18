export type BalanceEntry = {
  id: string;
  entryType: string;
  pointsDelta: number;
  effectiveAt: Date;
  expiresAt: Date | null;
  createdAt: Date;
};

type CreditBucket = {
  amount: number;
  expiresAt: Date | null;
};

/**
 * クレジット単位で有効期限と消費を突き合わせる。
 *
 * 単純に「期限切れのプラス行を除外してマイナス行を全て足す」と、
 * 既に使ったポイントが期限日にもう一度減るため、消費は期限が近い
 * クレジットから順に充当する。
 */
export function calculateAvailableBalance(
  entries: BalanceEntry[],
  now = new Date(),
): number {
  let debt = 0;
  let buckets: CreditBucket[] = [];

  const discardExpired = (at: Date) => {
    buckets = buckets.filter(
      (bucket) => !bucket.expiresAt || bucket.expiresAt > at,
    );
  };

  const consume = (points: number) => {
    let remaining = points;
    buckets.sort((left, right) => {
      if (!left.expiresAt) return right.expiresAt ? 1 : 0;
      if (!right.expiresAt) return -1;
      return left.expiresAt.getTime() - right.expiresAt.getTime();
    });

    for (const bucket of buckets) {
      if (remaining === 0) break;
      const used = Math.min(bucket.amount, remaining);
      bucket.amount -= used;
      remaining -= used;
    }
    buckets = buckets.filter((bucket) => bucket.amount > 0);
    debt += remaining;
  };

  for (const entry of entries) {
    discardExpired(entry.effectiveAt);

    // 明示的な失効行が残る旧データでも、有効期限による除外と二重計上しない。
    if (entry.entryType === "expire" || entry.pointsDelta === 0) continue;

    if (entry.pointsDelta > 0) {
      let credit = entry.pointsDelta;
      if (debt > 0) {
        const repaid = Math.min(debt, credit);
        debt -= repaid;
        credit -= repaid;
      }
      if (credit > 0) {
        buckets.push({ amount: credit, expiresAt: entry.expiresAt });
      }
    } else {
      consume(-entry.pointsDelta);
    }
  }

  discardExpired(now);
  if (debt > 0) return 0;
  return buckets.reduce((sum, bucket) => sum + bucket.amount, 0);
}
