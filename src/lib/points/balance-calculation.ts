export type BalanceEntry = {
  id: string;
  entryType: string;
  pointsDelta: number;
  effectiveAt: Date;
  expiresAt: Date | null;
  createdAt: Date;
};

export type BalanceOrigin = "promo" | "normal";

type CreditBucket = {
  amount: number;
  expiresAt: Date | null;
  origin: BalanceOrigin;
};

export type BalanceDetail = {
  available: number;
  debt: number;
  /** FIFO 消費後に残ったバケットを由来ごとに集計した内訳。合計は available と一致する。 */
  availableByOrigin: Record<BalanceOrigin, number>;
  /** Earliest expiry among credits still available after consumption. */
  nextExpiry: Date | null;
};

/** ミッション完了で確定したプロモポイントだけを promo 由来として扱う。 */
function entryOrigin(entryType: string): BalanceOrigin {
  return entryType === "point2_activate" ? "promo" : "normal";
}

/**
 * クレジット単位で有効期限と消費を突き合わせる。
 *
 * 単純に「期限切れのプラス行を除外してマイナス行を全て足す」と、
 * 既に使ったポイントが期限日にもう一度減るため、消費は期限が近い
 * クレジットから順に充当する。
 */
export function calculateBalanceDetail(
  entries: BalanceEntry[],
  now = new Date(),
): BalanceDetail {
  let debt = 0;
  let buckets: CreditBucket[] = [];

  const discardExpired = (at: Date) => {
    buckets = buckets.filter(
      (bucket) => !bucket.expiresAt || bucket.expiresAt > at,
    );
  };

  // バケットは常に「期限が近い順、無期限は最後」で保持する。
  // 消費のたびに全体をソートし直さないための不変条件。
  const addBucket = (bucket: CreditBucket) => {
    const at = bucket.expiresAt?.getTime();
    const index = buckets.findIndex((existing) => {
      if (existing.expiresAt === null) return true;
      if (at === undefined) return false;
      return existing.expiresAt.getTime() > at;
    });
    if (index < 0) buckets.push(bucket);
    else buckets.splice(index, 0, bucket);
  };

  const consume = (points: number) => {
    let remaining = points;
    for (const bucket of buckets) {
      if (remaining === 0) break;
      const used = Math.min(bucket.amount, remaining);
      bucket.amount -= used;
      remaining -= used;
    }
    buckets = buckets.filter((bucket) => bucket.amount > 0);
    debt += remaining;
  };

  const canonicalEntries = [...entries]
    .filter((entry) => entry.effectiveAt <= now)
    .sort((left, right) => {
      const effectiveOrder = left.effectiveAt.getTime() - right.effectiveAt.getTime();
      if (effectiveOrder !== 0) return effectiveOrder;
      const createdOrder = left.createdAt.getTime() - right.createdAt.getTime();
      if (createdOrder !== 0) return createdOrder;
      if (left.id < right.id) return -1;
      if (left.id > right.id) return 1;
      return 0;
    });

  for (const entry of canonicalEntries) {
    discardExpired(entry.effectiveAt);

    // 明示的な失効行が残る旧データでも、有効期限による除外と二重計上しない。
    if (entry.entryType === "expire" || entry.pointsDelta === 0) continue;

    if (entry.pointsDelta > 0) {
      let credit = entry.pointsDelta;
      if (entry.entryType === "adjust" && debt > 0) {
        const repaid = Math.min(debt, credit);
        debt -= repaid;
        credit -= repaid;
      }
      if (credit > 0) {
        addBucket({
          amount: credit,
          expiresAt: entry.expiresAt,
          origin: entryOrigin(entry.entryType),
        });
      }
    } else {
      consume(-entry.pointsDelta);
    }
  }

  discardExpired(now);
  const availableByOrigin: Record<BalanceOrigin, number> = { promo: 0, normal: 0 };
  for (const bucket of buckets) {
    availableByOrigin[bucket.origin] += bucket.amount;
  }
  return {
    available: availableByOrigin.promo + availableByOrigin.normal,
    debt,
    availableByOrigin,
    nextExpiry: buckets.find((bucket) => bucket.expiresAt !== null)?.expiresAt ?? null,
  };
}

export function calculateAvailableBalance(
  entries: BalanceEntry[],
  now = new Date(),
): number {
  const detail = calculateBalanceDetail(entries, now);
  return detail.available - detail.debt;
}
