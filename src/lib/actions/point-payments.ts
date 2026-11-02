"use server";

import { createHash, randomBytes, randomInt } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  requireAdmin,
  requireRole,
  requirePlayer,
  requireShopStaff,
} from "@/lib/auth/require-role";
import { getPlayerBalance } from "./points";
import { calculatePlayerBalance, lockPlayerBalance } from "@/lib/points/balance";
import type { ActionResult } from "./types";
import type { Prisma } from "@/generated/prisma/client";
import { actionErrorMessage, AppError } from "@/lib/errors";
import { assertPointBalanceRange } from "@/lib/points/balance-limits";
import { dateKey, zonedMidnightUtc } from "@/lib/time/zoned-date";
import { storeDayRange, uniqueTimezones } from "@/lib/time/store-day";
import { recordTermsConsent } from "@/lib/terms/consent";
import { POINT_EXCHANGE_CONSENT_KEY, POINT_EXCHANGE_CONSENT_TEXT } from "@/lib/terms/banana-point";

const PAYMENT_CODE_TTL_MS = 3 * 60 * 1000;
const PAYMENT_TOKEN_PREFIX = "banana-points://pay/";
const SERIALIZABLE_RETRY_COUNT = 3;
const MANUAL_CODE_WINDOW_MS = 5 * 60 * 1000;
const MANUAL_CODE_ATTEMPT_LIMIT = 60;
const MANUAL_CODE_BLOCK_MS = 15 * 60 * 1000;
const PLAYER_CODE_ISSUE_LIMIT_PER_HOUR = 60;
const POINT_VALIDITY_MS = 365 * 24 * 60 * 60 * 1000;
const CLIENT_IDEMPOTENCY_KEY = z
  .string()
  .min(8)
  .max(100)
  .refine((value) => !value.startsWith("sys:"), {
    message: "予約済みの処理キーです",
  });

type PaymentTokenClient =
  | typeof db
  | Prisma.TransactionClient;

function hashPaymentToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function normalizePaymentCode(value: string) {
  const code = value.trim();
  if (/^\d{8}$/.test(code)) {
    return { shortCode: code };
  }

  if (code.startsWith(PAYMENT_TOKEN_PREFIX)) {
    return { tokenHash: hashPaymentToken(code.slice(PAYMENT_TOKEN_PREFIX.length)) };
  }

  try {
    const url = new URL(code);
    const queryToken = url.searchParams.get("token");
    if (queryToken) {
      return { tokenHash: hashPaymentToken(queryToken) };
    }
    if (url.protocol === "banana-points:" && url.hostname === "pay") {
      const raw = url.pathname.replace(/^\/+/, "");
      if (raw) return { tokenHash: hashPaymentToken(raw) };
    }
  } catch {
    // URLではない場合は、生トークンとして扱う。
  }

  return { tokenHash: hashPaymentToken(code) };
}

function isManualShortCode(value: string) {
  return /^\d{8}$/.test(value.trim());
}

/**
 * 8桁コードだけを永続ストレージでレート制限する。
 * 256-bitのQRトークンは総当たり対象にならないため、店舗の連続会計を妨げない。
 */
async function enforceManualCodeRateLimit(staffId: string, code: string) {
  if (!isManualShortCode(code)) return;

  let state: { blockedUntil: Date | null } | undefined;
  let lastError: unknown;

  for (let attempt = 0; attempt < SERIALIZABLE_RETRY_COUNT; attempt += 1) {
    try {
      state = await db.$transaction(
        async (tx) => {
          const now = new Date();
          const current = await tx.paymentCodeRateLimit.findUnique({
            where: { staffId },
          });

          if (current?.blockedUntil && current.blockedUntil > now) {
            return { blockedUntil: current.blockedUntil };
          }

          const windowExpired =
            !current ||
            current.windowStartedAt.getTime() + MANUAL_CODE_WINDOW_MS <=
              now.getTime();
          const attemptCount = windowExpired
            ? 1
            : current.attemptCount + 1;
          const blockedUntil =
            attemptCount > MANUAL_CODE_ATTEMPT_LIMIT
              ? new Date(now.getTime() + MANUAL_CODE_BLOCK_MS)
              : null;

          await tx.paymentCodeRateLimit.upsert({
            where: { staffId },
            create: {
              staffId,
              windowStartedAt: now,
              attemptCount,
              blockedUntil,
            },
            update: {
              windowStartedAt: windowExpired
                ? now
                : current.windowStartedAt,
              attemptCount,
              blockedUntil,
            },
          });

          return { blockedUntil };
        },
        { isolationLevel: "Serializable" },
      );
      break;
    } catch (error) {
      lastError = error;
      const prismaCode = (error as { code?: string }).code;
      if (prismaCode !== "P2002" && prismaCode !== "P2034") break;
    }
  }

  if (!state) {
    throw lastError ?? new AppError("受付コードを確認できませんでした");
  }
  if (state.blockedUntil && state.blockedUntil > new Date()) {
    throw new AppError(
      "受付コードの試行回数が多すぎます。QRコードを読み取るか、15分後にもう一度お試しください",
    );
  }
}

async function findPaymentToken(client: PaymentTokenClient, code: string) {
  const normalized = normalizePaymentCode(code);
  if ("shortCode" in normalized) {
    const active = await client.paymentQrToken.findUnique({
      where: { activeShortCode: normalized.shortCode },
      include: {
        player: {
          select: {
            id: true,
            screenName: true,
            realNameAlpha: true,
            status: true,
          },
        },
        purchase: {
          select: {
            productName: true,
            pointsUsed: true,
          },
        },
      },
    });
    if (active) return active;

    // 使用済み・期限切れを分かりやすく返すため、同じ表示コードの
    // 最新履歴をフォールバックとして確認する。
    return client.paymentQrToken.findFirst({
      where: { shortCode: normalized.shortCode },
      orderBy: { createdAt: "desc" },
      include: {
        player: {
          select: {
            id: true,
            screenName: true,
            realNameAlpha: true,
            status: true,
          },
        },
        purchase: {
          select: {
            productName: true,
            pointsUsed: true,
          },
        },
      },
    });
  }

  return client.paymentQrToken.findUnique({
    where: { id: normalized.tokenHash },
    include: {
      player: {
        select: {
          id: true,
          screenName: true,
          realNameAlpha: true,
          status: true,
        },
      },
      purchase: {
        select: {
          productName: true,
          pointsUsed: true,
        },
      },
    },
  });
}

function validateUsableToken(
  token: Awaited<ReturnType<typeof findPaymentToken>>,
  now = new Date(),
) {
  if (!token) throw new AppError("QRコードまたは受付コードが正しくありません");
  if (token.usedAt) throw new AppError("このQRコードはすでに使用されています");
  if (token.expiresAt <= now) throw new AppError("QRコードの有効期限が切れています");
  if (token.player.status !== "active") {
    throw new AppError("このプレイヤーのアカウントは現在利用できません");
  }
  return token;
}

async function requireActiveShopStaff() {
  const user = await requireShopStaff();
  const staff = await db.shopStaff.findFirst({
    where: {
      id: user.id,
      roomId: user.scopeId,
      status: "active",
      room: { status: "active" },
    },
    select: { id: true, roomId: true },
  });
  if (!staff) {
    throw new AppError("店舗アカウントが無効か、店舗情報が変更されています");
  }
  return { user, staff };
}

export async function getPlayerWallet() {
  const user = await requirePlayer();

  const [player, balance, products, purchases] = await Promise.all([
    db.player.findUnique({
      where: { id: user.id },
      select: { screenName: true, status: true },
    }),
    getPlayerBalance(user.id),
    db.storeProduct.findMany({
      where: {
        status: "active",
        OR: [{ stockQuantity: null }, { stockQuantity: { gt: 0 } }],
        room: { status: "active" },
      },
      orderBy: [
        { sortOrder: "asc" },
        { room: { name: "asc" } },
        { updatedAt: "desc" },
      ],
      select: {
        id: true,
        name: true,
        description: true,
        imageUrl: true,
        pricePoints: true,
        category: true,
        stockQuantity: true,
        room: { select: { id: true, name: true, country: { select: { id: true, name: true } } } },
      },
    }),
    db.pointPurchase.findMany({
      where: { playerId: user.id },
      orderBy: { purchasedAt: "desc" },
      take: 30,
      select: {
        id: true,
        productName: true,
        productCategory: true,
        pointsUsed: true,
        status: true,
        purchasedAt: true,
        room: { select: { id: true, name: true, country: { select: { timezone: true } } } },
        paymentToken: { select: { shortCode: true } },
        ledger: {
          where: { entryType: "purchase" },
          take: 1,
          select: { createdByActorType: true },
        },
      },
    }),
  ]);

  if (!player || player.status !== "active") {
    throw new AppError("プレイヤー情報を確認できません");
  }

  return {
    balance,
    player: { screenName: player.screenName },
    // 価格 0 の商品は要見積り。
    products: products.map((product) => ({
      ...product,
      priceType: product.pricePoints === 0 ? "quote" : "fixed",
    })),
    // 利用ID（8桁）。公式LINEでの手配やお問い合わせのときに使う。
    purchases: purchases.map(({ paymentToken, ledger, ...purchase }) => ({
      ...purchase,
      useId: paymentToken.shortCode,
      // プレイヤー自身の利用申請か（承認後に公式LINEで手配するもの）。
      fromRequest: ledger[0]?.createdByActorType === "player",
    })),
  };
}

export async function createPlayerPaymentCode(): Promise<
  ActionResult<{
    token: string;
    shortCode: string;
    expiresAt: string;
    playerName: string;
    balance: number;
  }>
> {
  const user = await requirePlayer();

  try {
    const player = await db.player.findUnique({
      where: { id: user.id },
      select: { screenName: true, status: true },
    });
    if (!player || player.status !== "active") {
      return { success: false, error: "プレイヤー情報を確認できません" };
    }

    let created:
      | { rawToken: string; shortCode: string; expiresAt: Date }
      | undefined;

    for (let attempt = 0; attempt < 5 && !created; attempt += 1) {
      const rawToken = randomBytes(32).toString("base64url");
      const tokenHash = hashPaymentToken(rawToken);
      const shortCode = randomInt(0, 100_000_000).toString().padStart(8, "0");

      try {
        const expiresAt = await db.$transaction(
          async (tx) => {
            await lockPlayerBalance(tx, user.id);
            const now = new Date();
            const expiresAt = new Date(now.getTime() + PAYMENT_CODE_TTL_MS);
            const recentIssueCount = await tx.paymentQrToken.count({
              where: {
                playerId: user.id,
                createdAt: {
                  gte: new Date(now.getTime() - 60 * 60 * 1000),
                },
              },
            });
            if (recentIssueCount >= PLAYER_CODE_ISSUE_LIMIT_PER_HOUR) {
              throw new AppError(
                "QRコードの更新回数が多すぎます。しばらく待ってからもう一度お試しください",
              );
            }

            // 全表を触ると無関係なプレイヤー同士が直列化衝突する。自分の行だけを対象にする。
            await tx.paymentQrToken.updateMany({
              where: {
                playerId: user.id,
                OR: [
                  { activePlayerKey: { not: null } },
                  { activeShortCode: { not: null } },
                ],
              },
              data: {
                expiresAt: now,
                activePlayerKey: null,
                activeShortCode: null,
              },
            });
            await tx.paymentQrToken.create({
              data: {
                id: tokenHash,
                playerId: user.id,
                activePlayerKey: user.id,
                shortCode,
                activeShortCode: shortCode,
                expiresAt,
              },
            });

            // 決済・付与に使われなかった古い発行履歴は監査価値がないため削除する。
            // 全表GCはリクエストパスから外し、自分の行だけに限定する
            // （恒久策は定期ジョブでの LIMIT 付き削除）。
            await tx.paymentQrToken.deleteMany({
              where: {
                playerId: user.id,
                expiresAt: {
                  lt: new Date(now.getTime() - 24 * 60 * 60 * 1000),
                },
                purchase: null,
                grantLedgerEntries: { none: {} },
              },
            });
            return expiresAt;
          },
          { isolationLevel: "Serializable" },
        );
        created = { rawToken, shortCode, expiresAt };
      } catch (error) {
        const code = (error as { code?: string }).code;
        if (code !== "P2002" && code !== "P2034") throw error;
      }
    }

    if (!created) {
      return { success: false, error: "受付コードを発行できませんでした。もう一度お試しください" };
    }

    const balance = await getPlayerBalance(user.id);
    return {
      success: true,
      data: {
        token: `${PAYMENT_TOKEN_PREFIX}${created.rawToken}`,
        shortCode: created.shortCode,
        expiresAt: created.expiresAt.toISOString(),
        playerName: player.screenName,
        balance,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: actionErrorMessage("point-payments.createPlayerPaymentCode", error, "QRコードの発行に失敗しました", { context: { playerId: user.id } }),
    };
  }
}

const paymentCodeSchema = z.string().trim().min(8).max(500);

export async function getMyPaymentCodeStatus(
  code: string,
): Promise<
  ActionResult<{
    status: "active" | "used" | "expired";
    productName?: string;
    pointsUsed?: number;
  }>
> {
  try {
    const user = await requirePlayer();
    const parsed = paymentCodeSchema.safeParse(code);
    if (!parsed.success) {
      return { success: false, error: "QRコードが正しくありません" };
    }

    const token = await findPaymentToken(db, parsed.data);
    if (!token || token.playerId !== user.id) {
      return { success: false, error: "QRコードを確認できません" };
    }

    const status = token.usedAt
      ? "used"
      : token.expiresAt <= new Date()
        ? "expired"
        : "active";

    const purchase = token.purchase as { productName?: string; pointsUsed?: number } | null;

    return {
      success: true,
      data: {
        status,
        productName: purchase?.productName,
        pointsUsed: purchase?.pointsUsed,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: actionErrorMessage("point-payments.getMyPaymentCodeStatus", error, "QRコードを確認できません"),
    };
  }
}

export async function lookupPlayerPaymentCode(
  code: string,
): Promise<
  ActionResult<{
    playerName: string;
    balance: number;
    expiresAt: string;
  }>
> {
  try {
    const { user } = await requireActiveShopStaff();
    const parsed = paymentCodeSchema.safeParse(code);
    if (!parsed.success) {
      return { success: false, error: "8桁の受付コードを入力するか、QRコードを読み取ってください" };
    }
    await enforceManualCodeRateLimit(user.id, parsed.data);

    const token = validateUsableToken(await findPaymentToken(db, parsed.data));
    const balance = await calculatePlayerBalance(db, token.playerId);

    return {
      success: true,
      data: {
        playerName: token.player.screenName,
        balance,
        expiresAt: token.expiresAt.toISOString(),
      },
    };
  } catch (error) {
    return {
      success: false,
      error: actionErrorMessage("point-payments.lookupPlayerPaymentCode", error, "プレイヤーを確認できませんでした"),
    };
  }
}

const qrGrantSchema = z.object({
  paymentCode: paymentCodeSchema,
  points: z.number().int().positive().max(100_000_000),
  note: z.string().trim().min(1).max(300),
  idempotencyKey: CLIENT_IDEMPOTENCY_KEY,
});

export async function grantPointsFromPaymentCode(
  input: z.infer<typeof qrGrantSchema>,
): Promise<
  ActionResult<{
    entryId: string;
    playerName: string;
    points: number;
    balanceAfter: number;
  }>
> {
  const parsed = qrGrantSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "付与ポイントと理由を確認してください" };
  }

  try {
    const { user, staff } = await requireActiveShopStaff();
    await enforceManualCodeRateLimit(user.id, parsed.data.paymentCode);
    const requestToken = await findPaymentToken(db, parsed.data.paymentCode);
    if (!requestToken) {
      return { success: false, error: "QRコードまたは受付コードが正しくありません" };
    }

    const matchesRequest = (entry: {
      playerId: string;
      entryType: string;
      pointsDelta: number;
      sourceRoomId: string | null;
      createdByActorType: string | null;
      createdByActorId: string | null;
      note: string | null;
      sourcePaymentTokenId: string | null;
    }) =>
      entry.playerId === requestToken.playerId &&
      entry.entryType === "grant" &&
      entry.pointsDelta === parsed.data.points &&
      entry.sourceRoomId === staff.roomId &&
      entry.createdByActorType === "shop_staff" &&
      entry.createdByActorId === user.id &&
      entry.note === parsed.data.note &&
      entry.sourcePaymentTokenId === requestToken.id;

    const prior = await db.pointLedgerEntry.findUnique({
      where: { idempotencyKey: parsed.data.idempotencyKey },
      select: {
        id: true,
        playerId: true,
        entryType: true,
        pointsDelta: true,
        sourceRoomId: true,
        createdByActorType: true,
        createdByActorId: true,
        note: true,
        sourcePaymentTokenId: true,
        balanceAfter: true,
      },
    });
    if (prior) {
      if (!matchesRequest(prior)) {
        return { success: false, error: "付与キーが別の処理で使用されています" };
      }
      return {
        success: true,
        data: {
          entryId: prior.id,
          playerName: requestToken.player.screenName,
          points: prior.pointsDelta,
          balanceAfter: prior.balanceAfter,
        },
      };
    }

    let result:
      | { entryId: string; playerName: string; points: number; balanceAfter: number }
      | undefined;
    let lastError: unknown;

    for (let attempt = 0; attempt < SERIALIZABLE_RETRY_COUNT; attempt += 1) {
      try {
        result = await db.$transaction(
          async (tx) => {
            const duplicate = await tx.pointLedgerEntry.findUnique({
              where: { idempotencyKey: parsed.data.idempotencyKey },
              select: {
                id: true,
                playerId: true,
                entryType: true,
                pointsDelta: true,
                sourceRoomId: true,
                createdByActorType: true,
                createdByActorId: true,
                note: true,
                sourcePaymentTokenId: true,
                balanceAfter: true,
              },
            });
            if (duplicate) {
              if (!matchesRequest(duplicate)) {
                throw new AppError("付与キーが別の処理で使用されています");
              }
              return {
                entryId: duplicate.id,
                playerName: requestToken.player.screenName,
                points: duplicate.pointsDelta,
                balanceAfter: duplicate.balanceAfter,
              };
            }

            const activeStaff = await tx.shopStaff.findFirst({
              where: {
                id: user.id,
                roomId: staff.roomId,
                status: "active",
                room: { status: "active" },
              },
              select: { id: true },
            });
            if (!activeStaff) {
              throw new AppError("店舗アカウントまたは店舗が現在利用できません");
            }

            const token = validateUsableToken(
              await findPaymentToken(tx, parsed.data.paymentCode),
            );
            if (token.id !== requestToken.id) {
              throw new AppError("受付コードが更新されています。QRコードを読み取り直してください");
            }
            // 購入処理と同じ順序（player → token）でロックし、
            // 同じQRへの「付与」と「購入」の競合を安全に直列化する。
            await lockPlayerBalance(tx, token.playerId);
            // ロック待ち中にも期限は進む。残高と台帳も取得後の同じ時刻で判定する。
            const now = new Date();
            validateUsableToken(token, now);
            const tokenResult = await tx.paymentQrToken.updateMany({
              where: {
                id: token.id,
                usedAt: null,
                expiresAt: { gt: now },
              },
              data: {
                usedAt: now,
                activePlayerKey: null,
                activeShortCode: null,
              },
            });
            if (tokenResult.count !== 1) {
              throw new AppError("QRコードはすでに使用されたか、有効期限が切れています");
            }

            const proposedExpiry = new Date(now.getTime() + POINT_VALIDITY_MS);
            const currentAccountExpiry =
              await tx.pointLedgerEntry.aggregate({
                where: {
                  playerId: token.playerId,
                  pointsDelta: { gt: 0 },
                  status: { in: ["applied", "approved", "pending"] },
                  expiresAt: { gt: now },
                },
                _max: { expiresAt: true },
              });
            const accountExpiresAt =
              currentAccountExpiry._max.expiresAt &&
              currentAccountExpiry._max.expiresAt > proposedExpiry
                ? currentAccountExpiry._max.expiresAt
                : proposedExpiry;
            const currentBalance = await calculatePlayerBalance(tx, token.playerId, now);
            const balanceAfter = currentBalance + parsed.data.points;
            assertPointBalanceRange(balanceAfter);
            const entry = await tx.pointLedgerEntry.create({
              data: {
                playerId: token.playerId,
                entryType: "grant",
                pointsDelta: parsed.data.points,
                balanceAfter,
                idempotencyKey: parsed.data.idempotencyKey,
                status: "applied",
                approvedByActorType: "shop_staff",
                approvedByActorId: user.id,
                approvedAt: now,
                effectiveAt: now,
                expiresAt: accountExpiresAt,
                sourceRoomId: staff.roomId,
                sourcePaymentTokenId: token.id,
                createdByActorType: "shop_staff",
                createdByActorId: user.id,
                note: parsed.data.note,
              },
            });
            await tx.pointLedgerEntry.updateMany({
              where: {
                playerId: token.playerId,
                pointsDelta: { gt: 0 },
                status: { in: ["applied", "approved", "pending"] },
                expiresAt: { gt: now, not: accountExpiresAt },
              },
              data: { expiresAt: accountExpiresAt },
            });
            return {
              entryId: entry.id,
              playerName: token.player.screenName,
              points: parsed.data.points,
              balanceAfter,
            };
          },
          { isolationLevel: "Serializable" },
        );
        break;
      } catch (error) {
        lastError = error;
        const code = (error as { code?: string }).code;
        if (code !== "P2034" && code !== "P2002") break;
      }
    }

    if (!result) {
      const retried = await db.pointLedgerEntry.findUnique({
        where: { idempotencyKey: parsed.data.idempotencyKey },
        select: {
          id: true,
          playerId: true,
          entryType: true,
          pointsDelta: true,
          sourceRoomId: true,
          createdByActorType: true,
          createdByActorId: true,
          note: true,
          sourcePaymentTokenId: true,
          balanceAfter: true,
        },
      });
      if (retried && matchesRequest(retried)) {
        result = {
          entryId: retried.id,
          playerName: requestToken.player.screenName,
          points: retried.pointsDelta,
          balanceAfter: retried.balanceAfter,
        };
      } else {
        throw lastError ?? new AppError("ポイント付与が混み合っています");
      }
    }

    return { success: true, data: result };
  } catch (error) {
    return {
      success: false,
      error: actionErrorMessage("point-payments.grantPointsFromPaymentCode", error, "ポイント付与に失敗しました"),
    };
  }
}

const purchaseSchema = z.object({
  paymentCode: paymentCodeSchema,
  productId: z.string().min(1).max(100),
  // 固定価格の商品は表示中の価格、要見積り（quote）の商品は店舗が入力した見積り額。
  expectedPricePoints: z.number().int().positive().max(100_000_000),
  idempotencyKey: CLIENT_IDEMPOTENCY_KEY,
});

function purchaseRequestHash(
  roomId: string,
  tokenId: string,
  productId: string,
  quotedPoints?: number,
) {
  // 要見積りの商品は金額も決済内容の一部なので、同じ決済キーで別の金額を送れないようにする。
  const base = `${roomId}\u0000${tokenId}\u0000${productId}`;
  return createHash("sha256")
    .update(quotedPoints === undefined ? base : `${base}\u0000quote:${quotedPoints}`)
    .digest("hex");
}

type PurchaseReceipt = {
  purchaseId: string;
  playerName: string;
  productName: string;
  pointsUsed: number;
  balanceAfter: number;
  purchasedAt: string;
  // 利用ID（決済に使ったトークンの8桁コード）。公式LINEでの照合に使う。
  useId: string;
};

async function receiptForPurchase(purchaseId: string): Promise<PurchaseReceipt> {
  const purchase = await db.pointPurchase.findUnique({
    where: { id: purchaseId },
    include: {
      player: { select: { screenName: true } },
      paymentToken: { select: { shortCode: true } },
      ledger: {
        where: { entryType: "purchase", status: "applied" },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { balanceAfter: true },
      },
    },
  });
  if (!purchase) throw new AppError("決済結果を確認できません");
  return {
    purchaseId: purchase.id,
    playerName: purchase.player.screenName,
    productName: purchase.productName,
    pointsUsed: purchase.pointsUsed,
    balanceAfter: purchase.ledger[0]?.balanceAfter ?? 0,
    purchasedAt: purchase.purchasedAt.toISOString(),
    useId: purchase.paymentToken.shortCode,
  };
}

export async function completePointPurchase(
  input: z.infer<typeof purchaseSchema>,
): Promise<ActionResult<PurchaseReceipt>> {
  const parsed = purchaseSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "決済内容を確認してください" };
  }

  try {
    const { user, staff } = await requireActiveShopStaff();
    await enforceManualCodeRateLimit(user.id, parsed.data.paymentCode);
    const requestToken = await findPaymentToken(db, parsed.data.paymentCode);
    if (!requestToken) {
      return { success: false, error: "QRコードまたは受付コードが正しくありません" };
    }
    const requestProduct = await db.storeProduct.findUnique({
      where: { id: parsed.data.productId },
      select: { pricePoints: true },
    });
    // 価格 0 の商品は要見積り（固定価格は1pt以上）。
    const isQuote = requestProduct?.pricePoints === 0;
    const requestHash = purchaseRequestHash(
      staff.roomId,
      requestToken.id,
      parsed.data.productId,
      isQuote ? parsed.data.expectedPricePoints : undefined,
    );
    const prior = await db.pointPurchase.findUnique({
      where: { idempotencyKey: parsed.data.idempotencyKey },
      select: {
        id: true,
        processedByStaffId: true,
        roomId: true,
        requestHash: true,
        status: true,
      },
    });
    if (prior) {
      if (
        prior.processedByStaffId !== user.id ||
        prior.roomId !== staff.roomId ||
        prior.requestHash !== requestHash
      ) {
        return { success: false, error: "決済キーが重複しています" };
      }
      if (prior.status !== "completed") {
        return { success: false, error: "この決済は取り消されています" };
      }
      return { success: true, data: await receiptForPurchase(prior.id) };
    }

    let purchaseId: string | undefined;
    let lastError: unknown;

    for (let attempt = 0; attempt < SERIALIZABLE_RETRY_COUNT; attempt += 1) {
      try {
        purchaseId = await db.$transaction(
          async (tx) => {
            const duplicate = await tx.pointPurchase.findUnique({
              where: { idempotencyKey: parsed.data.idempotencyKey },
              select: {
                id: true,
                processedByStaffId: true,
                roomId: true,
                requestHash: true,
                status: true,
              },
            });
            if (duplicate) {
              if (
                duplicate.processedByStaffId !== user.id ||
                duplicate.roomId !== staff.roomId ||
                duplicate.requestHash !== requestHash
              ) {
                throw new AppError("決済キーが重複しています");
              }
              if (duplicate.status !== "completed") {
                throw new AppError("この決済は取り消されています");
              }
              return duplicate.id;
            }

            const activeStaff = await tx.shopStaff.findFirst({
              where: {
                id: user.id,
                roomId: staff.roomId,
                status: "active",
                room: { status: "active" },
              },
              select: { roomId: true },
            });
            if (!activeStaff) {
              throw new AppError("店舗アカウントまたは店舗が現在利用できません");
            }
            const token = validateUsableToken(
              await findPaymentToken(tx, parsed.data.paymentCode),
            );
            if (token.id !== requestToken.id) {
              throw new AppError("受付コードが更新されています。QRコードを読み取り直してください");
            }
            const product = await tx.storeProduct.findUnique({
              where: { id: parsed.data.productId },
            });
            if (!product || product.roomId !== staff.roomId) {
              throw new AppError("この店舗では選択した商品を決済できません");
            }
            if (product.status !== "active") {
              throw new AppError("この商品は現在販売されていません");
            }
            if ((product.pricePoints === 0) !== isQuote) {
              throw new AppError("商品価格が変更されました。商品を選び直してください");
            }
            // 要見積りの商品は、店舗が入力した見積り額で決済する。
            const price = isQuote ? parsed.data.expectedPricePoints : product.pricePoints;
            if (!isQuote && product.pricePoints !== parsed.data.expectedPricePoints) {
              throw new AppError("商品価格が変更されました。商品を選び直してください");
            }
            if (product.stockQuantity !== null && product.stockQuantity <= 0) {
              throw new AppError("この商品は在庫切れです");
            }

            await lockPlayerBalance(tx, token.playerId);
            const now = new Date();
            validateUsableToken(token, now);
            const balance = await calculatePlayerBalance(tx, token.playerId, now);
            if (balance < price) {
              throw new AppError(
                `ポイントが不足しています（不足 ${(
                  price - balance
                ).toLocaleString()}pt）`,
              );
            }
            const accountExpiry =
              await tx.pointLedgerEntry.aggregate({
                where: {
                  playerId: token.playerId,
                  pointsDelta: { gt: 0 },
                  status: { in: ["approved", "applied"] },
                  effectiveAt: { lte: now },
                  expiresAt: { gt: now },
                },
                _max: { expiresAt: true },
              });
            const pointsExpireAt = accountExpiry._max.expiresAt;
            if (!pointsExpireAt) {
              throw new AppError(
                "ポイント有効期限を確認できません。管理者へお問い合わせください",
              );
            }

            const tokenResult = await tx.paymentQrToken.updateMany({
              where: {
                id: token.id,
                usedAt: null,
                expiresAt: { gt: now },
              },
              data: {
                usedAt: now,
                activePlayerKey: null,
                activeShortCode: null,
              },
            });
            if (tokenResult.count !== 1) {
              throw new AppError("QRコードはすでに使用されたか、有効期限が切れています");
            }

            if (product.stockQuantity !== null) {
              const stockResult = await tx.storeProduct.updateMany({
                where: { id: product.id, stockQuantity: { gt: 0 } },
                data: { stockQuantity: { decrement: 1 } },
              });
              if (stockResult.count !== 1) {
                throw new AppError("この商品は在庫切れです");
              }
            }

            const purchase = await tx.pointPurchase.create({
              data: {
                playerId: token.playerId,
                productId: product.id,
                roomId: staff.roomId,
                productName: product.name,
                productCategory: product.category,
                pointsUsed: price,
                status: "completed",
                paymentNonce: token.id,
                idempotencyKey: parsed.data.idempotencyKey,
                requestHash,
                processedByStaffId: user.id,
                stockConsumed: product.stockQuantity !== null,
                pointsExpireAt,
                purchasedAt: now,
              },
            });

            const balanceAfter = balance - price;
            assertPointBalanceRange(balanceAfter);
            await tx.pointLedgerEntry.create({
              data: {
                playerId: token.playerId,
                entryType: "purchase",
                pointsDelta: -price,
                balanceAfter,
                relatedPurchaseId: purchase.id,
                status: "applied",
                approvedByActorType: "shop_staff",
                approvedByActorId: user.id,
                approvedAt: now,
                effectiveAt: now,
                sourceRoomId: staff.roomId,
                createdByActorType: "shop_staff",
                createdByActorId: user.id,
                note: `${product.name} / 店舗ポイント決済`,
              },
            });

            return purchase.id;
          },
          { isolationLevel: "Serializable" },
        );
        break;
      } catch (error) {
        lastError = error;
        if ((error as { code?: string }).code !== "P2034") break;
      }
    }

    if (!purchaseId) {
      const retried = await db.pointPurchase.findUnique({
        where: { idempotencyKey: parsed.data.idempotencyKey },
        select: {
          id: true,
          processedByStaffId: true,
          roomId: true,
          requestHash: true,
          status: true,
        },
      });
      if (
        retried?.processedByStaffId === user.id &&
        retried.roomId === staff.roomId &&
        retried.requestHash === requestHash &&
        retried.status === "completed"
      ) {
        purchaseId = retried.id;
      } else {
        throw lastError ?? new AppError("決済が混み合っています。もう一度お試しください");
      }
    }

    return { success: true, data: await receiptForPurchase(purchaseId) };
  } catch (error) {
    return {
      success: false,
      error: actionErrorMessage("point-payments.completePointPurchase", error, "決済に失敗しました"),
    };
  }
}

// ---------------------------------------------------------------------------
// 管理者による代行決済。管理者が稼働を管理する代行型(managed)プレイヤーは本人がログインしないため、
// QRコードの代わりに管理者がプレイヤー詳細から店舗の商品を選んでポイントを使う。
// 決済履歴の一度きり利用キー（paymentNonce）には、使用済みの代行用トークンを1件作って使う。
// ---------------------------------------------------------------------------

const adminPurchaseSchema = z.object({
  playerId: z.string().min(1).max(128),
  productId: z.string().min(1).max(100),
  // 固定価格の商品は表示中の価格、要見積りの商品は管理者が入力した見積り額。
  expectedPricePoints: z.number().int().positive().max(100_000_000),
  idempotencyKey: CLIENT_IDEMPOTENCY_KEY,
});

type DirectPurchaseActor = { type: "admin" | "player"; id: string };

/**
 * QR を介さない決済（管理者の代行決済・プレイヤー本人の利用）の共通処理。
 * 決済履歴の一度きり利用キーとして使用済みのトークンを作り、その8桁コードを利用IDにする。
 */
async function runDirectPurchase(
  actor: DirectPurchaseActor,
  input: z.infer<typeof adminPurchaseSchema>,
  options: {
    allowQuote: boolean;
    requireManaged: boolean;
    note: string;
    // requested: プレイヤーの申請。ポイントは申請時に預かり、管理者の承認で completed になる。
    status: "completed" | "requested";
  },
): Promise<ActionResult<PurchaseReceipt>> {
  const { playerId, productId, expectedPricePoints, idempotencyKey } = input;
  const requestProduct = await db.storeProduct.findUnique({
    where: { id: productId },
    select: { pricePoints: true, roomId: true },
  });
  if (!requestProduct) {
    return { success: false, error: "選択した商品が見つかりません" };
  }
  // 価格 0 の商品は要見積り（固定価格は1pt以上）。
  const isQuote = requestProduct.pricePoints === 0;
  if (isQuote && !options.allowQuote) {
    return { success: false, error: "要見積りの商品は、公式LINEで金額をご相談ください" };
  }
  const requestHash = createHash("sha256")
    .update(`${actor.type}\u0000${playerId}\u0000${productId}\u0000${isQuote ? `quote:${expectedPricePoints}` : "fixed"}`)
    .digest("hex");

  const sameRequest = (prior: { processedByStaffId: string; playerId: string; requestHash: string }) =>
    prior.processedByStaffId === actor.id && prior.playerId === playerId && prior.requestHash === requestHash;

  const prior = await db.pointPurchase.findUnique({
    where: { idempotencyKey },
    select: { id: true, processedByStaffId: true, playerId: true, requestHash: true, status: true },
  });
  if (prior) {
    if (!sameRequest(prior)) return { success: false, error: "決済キーが重複しています" };
    if (prior.status === "voided") return { success: false, error: "この決済は取り消されています" };
    return { success: true, data: await receiptForPurchase(prior.id) };
  }

  let purchaseId: string | undefined;
  let lastError: unknown;

  for (let attempt = 0; attempt < SERIALIZABLE_RETRY_COUNT; attempt += 1) {
    try {
      purchaseId = await db.$transaction(
        async (tx) => {
          const duplicate = await tx.pointPurchase.findUnique({
            where: { idempotencyKey },
            select: { id: true, processedByStaffId: true, playerId: true, requestHash: true, status: true },
          });
          if (duplicate) {
            if (!sameRequest(duplicate)) throw new AppError("決済キーが重複しています");
            if (duplicate.status === "voided") throw new AppError("この決済は取り消されています");
            return duplicate.id;
          }

          const player = await tx.player.findUnique({
            where: { id: playerId },
            select: { status: true, accountType: true },
          });
          if (!player || player.status !== "active") {
            throw new AppError("このプレイヤーのアカウントは現在利用できません");
          }
          if (options.requireManaged && player.accountType !== "managed") {
            throw new AppError("管理者が代行で使えるのは、代行プレイヤーのポイントだけです");
          }

          const product = await tx.storeProduct.findUnique({
            where: { id: productId },
            include: { room: { select: { status: true } } },
          });
          if (!product || product.room.status !== "active") {
            throw new AppError("この店舗では選択した商品を決済できません");
          }
          if (product.status !== "active") {
            throw new AppError("この商品は現在販売されていません");
          }
          if ((product.pricePoints === 0) !== isQuote) {
            throw new AppError("商品価格が変更されました。商品を選び直してください");
          }
          const price = isQuote ? expectedPricePoints : product.pricePoints;
          if (!isQuote && product.pricePoints !== expectedPricePoints) {
            throw new AppError("商品価格が変更されました。商品を選び直してください");
          }
          if (product.stockQuantity !== null && product.stockQuantity <= 0) {
            throw new AppError("この商品は在庫切れです");
          }

          await lockPlayerBalance(tx, playerId);
          const now = new Date();
          const balance = await calculatePlayerBalance(tx, playerId, now);
          if (balance < price) {
            throw new AppError(
              `ポイントが不足しています（不足 ${(price - balance).toLocaleString()}pt）`,
            );
          }
          const accountExpiry = await tx.pointLedgerEntry.aggregate({
            where: {
              playerId,
              pointsDelta: { gt: 0 },
              status: { in: ["approved", "applied"] },
              effectiveAt: { lte: now },
              expiresAt: { gt: now },
            },
            _max: { expiresAt: true },
          });
          const pointsExpireAt = accountExpiry._max.expiresAt;
          if (!pointsExpireAt) {
            throw new AppError("ポイント有効期限を確認できません。管理者へお問い合わせください");
          }

          // 決済履歴の一度きり利用キー。QRとしては使えないよう、作成時点で使用済みにする。
          // 8桁のコードは利用IDとしてプレイヤー・管理者の履歴に出す。
          const token = await tx.paymentQrToken.create({
            data: {
              id: hashPaymentToken(randomBytes(32).toString("base64url")),
              playerId,
              shortCode: randomInt(10_000_000, 100_000_000).toString(),
              expiresAt: now,
              usedAt: now,
            },
            select: { id: true },
          });

          if (product.stockQuantity !== null) {
            const stockResult = await tx.storeProduct.updateMany({
              where: { id: product.id, stockQuantity: { gt: 0 } },
              data: { stockQuantity: { decrement: 1 } },
            });
            if (stockResult.count !== 1) {
              throw new AppError("この商品は在庫切れです");
            }
          }

          const purchase = await tx.pointPurchase.create({
            data: {
              playerId,
              productId: product.id,
              roomId: product.roomId,
              productName: product.name,
              productCategory: product.category,
              pointsUsed: price,
              status: options.status,
              paymentNonce: token.id,
              idempotencyKey,
              requestHash,
              processedByStaffId: actor.id,
              stockConsumed: product.stockQuantity !== null,
              pointsExpireAt,
              purchasedAt: now,
            },
          });

          const balanceAfter = balance - price;
          assertPointBalanceRange(balanceAfter);
          await tx.pointLedgerEntry.create({
            data: {
              playerId,
              entryType: "purchase",
              pointsDelta: -price,
              balanceAfter,
              relatedPurchaseId: purchase.id,
              status: "applied",
              approvedByActorType: actor.type,
              approvedByActorId: actor.id,
              approvedAt: now,
              effectiveAt: now,
              sourceRoomId: product.roomId,
              createdByActorType: actor.type,
              createdByActorId: actor.id,
              note: `${product.name} / ${options.note}`,
            },
          });

          return purchase.id;
        },
        { isolationLevel: "Serializable" },
      );
      break;
    } catch (error) {
      lastError = error;
      if ((error as { code?: string }).code !== "P2034") break;
    }
  }

  if (!purchaseId) {
    const retried = await db.pointPurchase.findUnique({
      where: { idempotencyKey },
      select: { id: true, processedByStaffId: true, playerId: true, requestHash: true, status: true },
    });
    if (retried && sameRequest(retried) && retried.status !== "voided") {
      purchaseId = retried.id;
    } else {
      throw lastError ?? new AppError("決済が混み合っています。もう一度お試しください");
    }
  }

  return { success: true, data: await receiptForPurchase(purchaseId) };
}

export async function adminPurchaseForManagedPlayer(
  input: z.infer<typeof adminPurchaseSchema>,
): Promise<ActionResult<PurchaseReceipt>> {
  const parsed = adminPurchaseSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "決済内容を確認してください" };
  }

  try {
    const admin = await requireAdmin();
    return await runDirectPurchase({ type: "admin", id: admin.id }, parsed.data, {
      allowQuote: true,
      requireManaged: true,
      note: "管理者による代行決済",
      status: "completed",
    });
  } catch (error) {
    return {
      success: false,
      error: actionErrorMessage("point-payments.adminPurchaseForManagedPlayer", error, "決済に失敗しました"),
    };
  }
}

const playerPurchaseSchema = adminPurchaseSchema.omit({ playerId: true }).extend({
  // 利用規約第6条（交換条件・キャンセル規定）への同意
  agreedToExchangeTerms: z.boolean().optional(),
});

/**
 * プレイヤーが商品を選んでポイントの利用を申請する。ポイントは申請時に預かり（残高から差し引き）、
 * 管理者が承認すると取引IDが確定し、プレイヤーはそれを公式LINEへ送って手配を進める。
 * 却下されると預かったポイントは返却される。要見積りの商品は金額が決まっていないため
 * 申請できない（公式LINEで相談してもらう）。
 */
export async function playerPurchaseProduct(
  input: z.infer<typeof playerPurchaseSchema>,
): Promise<ActionResult<PurchaseReceipt>> {
  const parsed = playerPurchaseSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "利用内容を確認してください" };
  }
  if (parsed.data.agreedToExchangeTerms !== true) {
    return { success: false, error: "交換条件・キャンセル規定を確認し、同意してください" };
  }

  try {
    const user = await requirePlayer();
    const { agreedToExchangeTerms: _agreed, ...request } = parsed.data;
    const result = await runDirectPurchase({ type: "player", id: user.id }, { ...request, playerId: user.id }, {
      allowQuote: false,
      requireManaged: false,
      note: "プレイヤーの利用申請（管理者の承認後に公式LINEで手配）",
      status: "requested",
    });
    if (result.success) {
      await recordTermsConsent({
        playerId: user.id,
        context: "point_request",
        items: [{ key: POINT_EXCHANGE_CONSENT_KEY, text: POINT_EXCHANGE_CONSENT_TEXT }],
        pointPurchaseId: result.data.purchaseId,
        conditionsSnapshot: `商品：${result.data.productName} / 利用ポイント：${result.data.pointsUsed.toLocaleString()}pt`,
      });
    }
    return result;
  } catch (error) {
    return {
      success: false,
      error: actionErrorMessage("point-payments.playerPurchaseProduct", error, "申請できませんでした"),
    };
  }
}

const approveRequestSchema = z.object({
  purchaseId: z.string().min(1).max(128),
});

/**
 * 管理者がプレイヤーの利用申請を承認する。ポイントは申請時に差し引き済みなので、
 * 状態を completed にして承認した管理者を記録するだけ。却下は voidPointPurchase で返却する。
 */
export async function approvePointRequest(
  input: z.infer<typeof approveRequestSchema>,
): Promise<ActionResult<{ purchaseId: string; useId: string }>> {
  const parsed = approveRequestSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "申請を確認できません" };
  }

  try {
    const admin = await requireAdmin();
    const active = await db.admin.findFirst({
      where: { id: admin.id, status: "active" },
      select: { id: true },
    });
    if (!active) throw new AppError("管理者アカウントが無効です");

    const purchase = await db.pointPurchase.findUnique({
      where: { id: parsed.data.purchaseId },
      select: { id: true, status: true, paymentToken: { select: { shortCode: true } } },
    });
    if (!purchase) return { success: false, error: "申請が見つかりません" };
    if (purchase.status === "voided") return { success: false, error: "この申請は却下・取消されています" };
    if (purchase.status === "requested") {
      const updated = await db.pointPurchase.updateMany({
        where: { id: purchase.id, status: "requested" },
        data: { status: "completed", processedByStaffId: admin.id },
      });
      if (updated.count !== 1) {
        const latest = await db.pointPurchase.findUnique({
          where: { id: purchase.id },
          select: { status: true },
        });
        if (latest?.status !== "completed") {
          return { success: false, error: "申請の状態が変わりました。一覧を更新してください" };
        }
      }
    }
    return { success: true, data: { purchaseId: purchase.id, useId: purchase.paymentToken.shortCode } };
  } catch (error) {
    return {
      success: false,
      error: actionErrorMessage("point-payments.approvePointRequest", error, "承認に失敗しました"),
    };
  }
}

const voidPurchaseSchema = z.object({
  purchaseId: z.string().min(1).max(128),
  reason: z.string().trim().min(1).max(300),
});

// M-23: 店舗スタッフが単独で取り消せる範囲。これを超える取消は管理者に限定する。
const VOID_SELF_SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;
const VOID_SELF_SERVICE_MAX_POINTS = 50_000;

type VoidReceipt = {
  purchaseId: string;
  refundedPoints: number;
  balanceAfter: number;
  voidedAt: string;
};

async function voidReceiptForPurchase(
  purchaseId: string,
  shopRoomId: string | null,
): Promise<VoidReceipt> {
  const purchase = await db.pointPurchase.findUnique({
    where: { id: purchaseId },
    include: {
      ledger: {
        where: { entryType: "purchase_refund", status: "applied" },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { pointsDelta: true, balanceAfter: true, effectiveAt: true },
      },
    },
  });
  if (shopRoomId && purchase?.roomId !== shopRoomId) {
    throw new AppError("自店舗の決済のみ取り消せます");
  }
  const refund = purchase?.ledger[0];
  if (!purchase || purchase.status !== "voided" || !refund) {
    throw new AppError("取消結果を確認できません");
  }
  return {
    purchaseId: purchase.id,
    refundedPoints: refund.pointsDelta,
    balanceAfter: refund.balanceAfter,
    voidedAt: (purchase.voidedAt ?? refund.effectiveAt).toISOString(),
  };
}

/**
 * 誤決済を管理者または決済店舗のスタッフが取り消し、ポイント返却と在庫復元を同一トランザクションで行う。
 */
export async function voidPointPurchase(
  input: z.infer<typeof voidPurchaseSchema>,
): Promise<ActionResult<VoidReceipt>> {
  const user = await requireRole("admin", "shop_staff");
  const shopRoomId = user.role === "shop_staff"
    ? (await requireActiveShopStaff()).staff.roomId
    : null;
  const parsed = voidPurchaseSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "取消理由を入力してください" };
  }

  const refundKey = `sys:purchase-refund:${parsed.data.purchaseId}`;
  let completed = false;
  let lastError: unknown;

  try {
    for (let attempt = 0; attempt < SERIALIZABLE_RETRY_COUNT; attempt += 1) {
      try {
        completed = await db.$transaction(
          async (tx) => {
            const purchase = await tx.pointPurchase.findUnique({
              where: { id: parsed.data.purchaseId },
              select: {
                id: true,
                playerId: true,
                productId: true,
                roomId: true,
                pointsUsed: true,
                pointsExpireAt: true,
                status: true,
                stockConsumed: true,
                voidReason: true,
                purchasedAt: true,
              },
            });
            if (!purchase) throw new AppError("決済が見つかりません");
            if (user.role === "admin") {
              const admin = await tx.admin.findFirst({
                where: { id: user.id, status: "active" },
                select: { id: true },
              });
              if (!admin) throw new AppError("管理者アカウントが無効です");
            } else if (!shopRoomId || purchase.roomId !== shopRoomId) {
              throw new AppError("自店舗の決済のみ取り消せます");
            }

            // 再送でも、取消結果を返す前に現在の権限と店舗を検証する。
            if (purchase.status === "voided") return true;
            // 申請中（requested）の却下は管理者だけ。預かったポイントを同じ手順で返却する。
            const rejectingRequest = purchase.status === "requested" && user.role === "admin";
            if (purchase.status !== "completed" && !rejectingRequest) {
              throw new AppError("この決済は取り消せません");
            }

            await lockPlayerBalance(tx, purchase.playerId);
            const now = new Date();
            // ロック待ちを含む経過時間と金額の上限を超える取消は管理者のみ。
            if (user.role !== "admin") {
              const elapsedMs = now.getTime() - purchase.purchasedAt.getTime();
              if (elapsedMs > VOID_SELF_SERVICE_WINDOW_MS) {
                throw new AppError(
                  "決済から24時間を過ぎた取消は管理者の承認が必要です",
                );
              }
              if (purchase.pointsUsed > VOID_SELF_SERVICE_MAX_POINTS) {
                throw new AppError(
                  `${VOID_SELF_SERVICE_MAX_POINTS.toLocaleString()}ptを超える取消は管理者の承認が必要です`,
                );
              }
            }

            const updated = await tx.pointPurchase.updateMany({
              where: { id: purchase.id, status: purchase.status },
              data: {
                status: "voided",
                voidedAt: now,
                voidedByAdminId: user.role === "admin" ? user.id : null,
                voidReason: parsed.data.reason,
              },
            });
            if (updated.count !== 1) {
              throw new AppError("取消処理が競合しました。履歴を更新してください");
            }

            const balance = await calculatePlayerBalance(tx, purchase.playerId, now);
            // 期限切れ後の取消は残高に戻らない。返却できないのに正の行を残すと
            // レシートで「返却済み」と偽ることになるため 0 で記録する。
            const refundIsSpendable = purchase.pointsExpireAt > now;
            const refundable = refundIsSpendable ? purchase.pointsUsed : 0;
            const balanceAfter = balance + refundable;
            assertPointBalanceRange(balanceAfter);
            await tx.pointLedgerEntry.create({
              data: {
                playerId: purchase.playerId,
                entryType: "purchase_refund",
                pointsDelta: refundable,
                balanceAfter,
                relatedPurchaseId: purchase.id,
                idempotencyKey: refundKey,
                status: "applied",
                approvedByActorType: user.role,
                approvedByActorId: user.id,
                approvedAt: now,
                effectiveAt: now,
                expiresAt: purchase.pointsExpireAt,
                sourceRoomId: purchase.roomId,
                createdByActorType: user.role,
                createdByActorId: user.id,
                note: `${rejectingRequest ? "申請却下" : "決済取消"}${refundIsSpendable ? "" : "(期限切れのため返却なし)"}: ${parsed.data.reason}`,
              },
            });

            // 追記専用の監査イベント（元決済ID・金額・理由・実行者・時刻）。
            await tx.paymentVoidAuditEvent.create({
              data: {
                purchaseId: purchase.id,
                playerId: purchase.playerId,
                roomId: purchase.roomId,
                pointsUsed: purchase.pointsUsed,
                reason: parsed.data.reason,
                requestedBy: user.id,
                requestedRole: user.role,
                approvedBy: user.role === "admin" ? user.id : null,
                approvedRole: user.role === "admin" ? "admin" : null,
                requestedAt: now,
                approvedAt: now,
                outcome: "completed",
              },
            });

            if (purchase.stockConsumed) {
              await tx.storeProduct.update({
                where: { id: purchase.productId },
                data: { stockQuantity: { increment: 1 } },
              });
            }
            return true;
          },
          { isolationLevel: "Serializable" },
        );
        break;
      } catch (error) {
        lastError = error;
        const prismaCode = (error as { code?: string }).code;
        if (prismaCode !== "P2002" && prismaCode !== "P2034") throw error;
      }
    }

    if (!completed) {
      const existing = await db.pointLedgerEntry.findUnique({
        where: { idempotencyKey: refundKey },
        select: {
          relatedPurchaseId: true,
          entryType: true,
          pointsDelta: true,
          status: true,
        },
      });
      if (
        existing?.relatedPurchaseId !== parsed.data.purchaseId ||
        existing.entryType !== "purchase_refund" ||
        existing.status !== "applied" ||
        existing.pointsDelta < 0
      ) {
        throw lastError ?? new AppError("決済取消が混み合っています");
      }
    }

    return {
      success: true,
      data: await voidReceiptForPurchase(parsed.data.purchaseId, shopRoomId),
    };
  } catch (error) {
    return {
      success: false,
      error: actionErrorMessage("point-payments.voidPointPurchase", error, "決済取消に失敗しました", { context: { actorId: user.id } }),
    };
  }
}

export async function getShopRecentPurchases() {
  try {
    const { staff } = await requireActiveShopStaff();
    // 会計の日時は店舗の国の時刻で表示するため、自店舗のタイムゾーンも返す。
    const roomPromise = db.pokerRoom.findUnique({
      where: { id: staff.roomId },
      select: { country: { select: { timezone: true } } },
    });
    const purchases = await db.pointPurchase.findMany({
      // 申請中（管理者の承認待ち）は店舗の会計ではないので出さない。
      where: { roomId: staff.roomId, status: { not: "requested" } },
      orderBy: { purchasedAt: "desc" },
      take: 30,
      select: {
        id: true,
        productName: true,
        productCategory: true,
        pointsUsed: true,
        status: true,
        purchasedAt: true,
        voidedAt: true,
        voidReason: true,
        player: { select: { screenName: true } },
      },
    });
    const room = await roomPromise;
    return { success: true as const, data: purchases, roomTimezone: room?.country?.timezone ?? null };
  } catch (error) {
    return {
      success: false as const,
      error: actionErrorMessage("point-payments.getShopRecentPurchases", error, "会計履歴を読み込めませんでした"),
    };
  }
}

const JST_TIMEZONE = "Asia/Tokyo";
// 本日分の明細は取り切る前提の上限。実運用の日次件数を大きく超える値。
const TODAY_PURCHASE_LIMIT = 2000;

/**
 * 管理ダッシュボードの「本日ポイント利用」向け。
 * 直近N件から画面側で本日分を絞ると、1日の利用がN件を超えた瞬間に
 * KPIが黙って過少計上されるため、日付範囲でサーバー側から取得する。
 */
export async function getAdminTodayPurchases() {
  await requireAdmin();
  const now = Date.now();
  // 「本日」は店舗の国の現地日付。店舗のタイムゾーンごとにその国の本日の範囲を取る。
  const countries = await db.country.findMany({
    select: { timezone: true },
    distinct: ["timezone"],
  });
  const timezones = uniqueTimezones(countries.map((country) => country.timezone));
  const today = dateKey(now, JST_TIMEZONE);
  const from = new Date(zonedMidnightUtc(today, JST_TIMEZONE));
  const to = new Date(zonedMidnightUtc(today, JST_TIMEZONE) + 24 * 60 * 60 * 1000);

  return db.pointPurchase.findMany({
    where: {
      status: "completed",
      ...(timezones.length === 0
        ? { purchasedAt: { gte: from, lt: to } }
        : {
            OR: timezones.map((timezone) => {
              const range = storeDayRange(now, timezone);
              return {
                room: { country: { timezone } },
                purchasedAt: { gte: range.start, lt: range.end },
              };
            }),
          }),
    },
    orderBy: [{ purchasedAt: "desc" }, { id: "desc" }],
    take: TODAY_PURCHASE_LIMIT,
    select: {
      id: true,
      productName: true,
      productCategory: true,
      pointsUsed: true,
      status: true,
      purchasedAt: true,
      voidedAt: true,
      voidReason: true,
      player: { select: { id: true, screenName: true, email: true } },
      // 日時は店舗の国の現地時刻で表示する。
      room: { select: { id: true, name: true, country: { select: { timezone: true } } } },
    },
  });
}

export async function getAdminPurchaseHistory() {
  await requireAdmin();
  const purchases = await db.pointPurchase.findMany({
    orderBy: { purchasedAt: "desc" },
    take: 200,
    select: {
      id: true,
      productName: true,
      productCategory: true,
      pointsUsed: true,
      status: true,
      purchasedAt: true,
      voidedAt: true,
      voidReason: true,
      player: { select: { id: true, screenName: true, email: true } },
      // 日時は店舗の国の現地時刻で表示する。
      room: { select: { id: true, name: true, country: { select: { timezone: true } } } },
      paymentToken: { select: { shortCode: true } },
      ledger: {
        where: { entryType: "purchase" },
        take: 1,
        select: { createdByActorType: true },
      },
    },
  });
  return purchases.map(({ ledger, ...purchase }) => ({
    ...purchase,
    fromRequest: ledger[0]?.createdByActorType === "player",
  }));
}

/** 管理者の承認待ちの利用申請（件数が多くても取りこぼさないよう、履歴とは別に全件取る）。 */
export async function getAdminPendingPointRequests() {
  await requireAdmin();
  return db.pointPurchase.findMany({
    where: { status: "requested" },
    orderBy: { purchasedAt: "asc" },
    take: 500,
    select: {
      id: true,
      productName: true,
      pointsUsed: true,
      purchasedAt: true,
      player: { select: { id: true, screenName: true, email: true } },
      // 日時は店舗の国の現地時刻で表示する。
      room: { select: { id: true, name: true, country: { select: { timezone: true } } } },
      paymentToken: { select: { shortCode: true } },
    },
  });
}
