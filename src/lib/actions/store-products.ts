"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { Prisma } from "@/generated/prisma/client"
import { db } from "@/lib/db"
import { requireAdmin, requireRole, requireShopStaff } from "@/lib/auth/require-role"
import type { ActionResult } from "./types"
import { groupStoreProducts } from "@/lib/store-products/group"
import { withSerializableRetry } from "@/lib/db/serializable-retry"
import { AppError, actionErrorMessage } from "@/lib/errors"

const productCategorySchema = z.enum(["lodging", "meal", "other"])
const productStatusSchema = z.enum(["active", "archived"])
const productPriceTypeSchema = z.enum(["fixed", "quote"])

// 決済履歴があるため物理削除できない商品は、この状態にして一覧・決済から外す（論理削除）。
const DELETED_STATUS = "deleted"
const CONTENT_IMAGE_URL_PREFIX = "/api/content/image?key="
const NOT_DELETED = { status: { not: DELETED_STATUS } }

const storeProductSchema = z.object({
  name: z.string().trim().min(1, "商品名を入力してください").max(120, "商品名は120文字以内で入力してください"),
  description: z.string().trim().max(500, "説明は500文字以内で入力してください").optional(),
  // 商品写真。管理画面のアップロード（/api/content/upload）が返す同一オリジンURLだけを受け付ける。
  // 未指定（undefined）は「変更しない」、空文字は「写真を外す」。
  imageUrl: z
    .string()
    .trim()
    .max(500, "画像URLが不正です")
    .refine((value) => value === "" || value.startsWith(CONTENT_IMAGE_URL_PREFIX), "画像URLが不正です")
    .optional(),
  // 要見積り（quote）の商品は価格 0 で保存し、決済時に店舗が金額を入力する。
  // 固定価格は1pt以上なので、価格 0 を要見積りの印にする（DB に専用の列を持たない）。
  priceType: productPriceTypeSchema.default("fixed"),
  pricePoints: z
    .number()
    .int("価格は整数で入力してください")
    .min(0, "価格は1ポイント以上で入力してください")
    .max(100_000_000, "価格は1億ポイント以下で入力してください"),
  stockQuantity: z
    .number()
    .int("在庫数は整数で入力してください")
    .min(0, "在庫数は0以上で入力してください")
    .max(1_000_000, "在庫数は100万以下で入力してください")
    .nullable(),
  category: productCategorySchema,
  status: productStatusSchema,
  sortOrder: z
    .number()
    .int("表示順は整数で入力してください")
    .min(0, "表示順は0以上で入力してください")
    .max(9_999, "表示順は9999以下で入力してください"),
}).transform((product, ctx) => {
  if (product.priceType === "quote") return { ...product, pricePoints: 0 }
  if (product.pricePoints < 1) {
    ctx.addIssue({ code: "custom", message: "価格は1ポイント以上で入力してください", path: ["pricePoints"] })
    return z.NEVER
  }
  return product
})

/** imageUrl が指定されたときだけ更新データに含める（店舗側の編集で写真を消さないため）。 */
function productImageData(imageUrl: string | undefined): { imageUrl?: string | null } {
  return imageUrl === undefined ? {} : { imageUrl: imageUrl || null }
}

const productIdSchema = z.string().trim().min(1, "商品IDが不正です").max(128, "商品IDが不正です")

/** 価格 0 の商品は要見積り。 */
function storeProductPriceType(pricePoints: number): "fixed" | "quote" {
  return pricePoints === 0 ? "quote" : "fixed"
}

export type StoreProductInput = z.input<typeof storeProductSchema>

function validationError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "入力内容を確認してください"
}

async function requireActiveProductStaff() {
  const user = await requireShopStaff()
  const staff = await db.shopStaff.findFirst({
    where: {
      id: user.id,
      roomId: user.scopeId,
      status: "active",
      room: { status: "active" },
    },
    select: { id: true, roomId: true },
  })
  if (!staff) {
    throw new Error("店舗アカウントが無効か、店舗情報が変更されています")
  }
  return { user, staff }
}

/**
 * 店舗スタッフには自店舗の商品だけを返す。
 * 管理者は監査用途として全店舗の商品を閲覧できる。
 */
export async function getStoreProducts() {
  const user = await requireRole("shop_staff", "admin")

  if (user.role === "shop_staff" && !user.scopeId) {
    throw new Error("店舗スコープが設定されていません")
  }
  if (user.role === "shop_staff") {
    const staff = await db.shopStaff.findFirst({
      where: { id: user.id, roomId: user.scopeId, status: "active" },
      select: { id: true },
    })
    if (!staff) throw new Error("店舗アカウントが無効です")
  }

  const products = await db.storeProduct.findMany({
    where: user.role === "shop_staff" ? { roomId: user.scopeId, ...NOT_DELETED } : NOT_DELETED,
    include: {
      room: {
        select: {
          id: true,
          name: true,
        },
      },
    },
    orderBy: [
      { sortOrder: "asc" },
      { createdAt: "asc" },
      { id: "asc" },
    ],
  })
  return products.map((product) => ({ ...product, priceType: storeProductPriceType(product.pricePoints) }))
}

/** 同じ商品の各店舗分をまとめて並べ替える。古い一覧からの上書きは拒否する。 */
export async function adminReorderStoreProducts(input: { previousIds: string[]; orderedIds: string[] }): Promise<ActionResult> {
  try {
    await requireAdmin()
    const ids = z.array(z.string().min(1).max(128)).min(1).max(1000)
    const parsed = z.object({ previousIds: ids, orderedIds: ids }).safeParse(input)
    if (!parsed.success) return { success: false, error: "並び順を確認してください" }
    await withSerializableRetry(() => db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('store-product-order', 0))`
      const products = await tx.storeProduct.findMany({
        where: NOT_DELETED,
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      })
      const groups = groupStoreProducts(products)
      const currentIds = groups.map((group) => group.first.id)
      const { previousIds, orderedIds } = parsed.data
      if (JSON.stringify(currentIds) !== JSON.stringify(previousIds)) throw new AppError("商品一覧が更新されています。再取得してから並べ替えてください")
      if (orderedIds.length !== currentIds.length || new Set(orderedIds).size !== currentIds.length || orderedIds.some((id) => !currentIds.includes(id))) throw new AppError("並び順を確認してください")
      const byId = new Map(groups.map((group) => [group.first.id, group]))
      for (const [index, id] of orderedIds.entries()) {
        const group = byId.get(id)!
        const updated = await tx.storeProduct.updateMany({
          where: { id: { in: group.products.map((product) => product.id) }, ...NOT_DELETED },
          data: { sortOrder: index + 1 },
        })
        if (updated.count !== group.products.length) throw new AppError("商品一覧が更新されています。再取得してください")
      }
    }, { isolationLevel: "Serializable" }))
    revalidatePath("/admin/store-products")
    revalidatePath("/player/pay")
    return { success: true, data: undefined }
  } catch (error) {
    return { success: false, error: actionErrorMessage("store-products.reorder", error, "並び替えに失敗しました") }
  }
}

export async function createStoreProduct(
  input: StoreProductInput,
): Promise<ActionResult<{ id: string }>> {
  const { user, staff } = await requireActiveProductStaff()
  const parsed = storeProductSchema.safeParse(input)

  if (!parsed.success) {
    return { success: false, error: validationError(parsed.error) }
  }

  try {
    const product = await db.storeProduct.create({
      data: {
        roomId: staff.roomId,
        createdByStaffId: user.id,
        name: parsed.data.name,
        description: parsed.data.description || null,
        ...productImageData(parsed.data.imageUrl),
        pricePoints: parsed.data.pricePoints,
        stockQuantity: parsed.data.stockQuantity,
        category: parsed.data.category,
        status: parsed.data.status,
        sortOrder: parsed.data.sortOrder,
      },
    })

    revalidatePath("/shop/products")
    return { success: true, data: { id: product.id } }
  } catch {
    return { success: false, error: "商品の追加に失敗しました" }
  }
}

export async function updateStoreProduct(
  productId: string,
  input: StoreProductInput,
): Promise<ActionResult> {
  const { staff } = await requireActiveProductStaff()
  const parsedId = productIdSchema.safeParse(productId)
  const parsed = storeProductSchema.safeParse(input)

  if (!parsedId.success) {
    return { success: false, error: validationError(parsedId.error) }
  }
  if (!parsed.success) {
    return { success: false, error: validationError(parsed.error) }
  }

  try {
    const result = await db.storeProduct.updateMany({
      where: {
        id: parsedId.data,
        roomId: staff.roomId,
        ...NOT_DELETED,
      },
      data: {
        name: parsed.data.name,
        description: parsed.data.description || null,
        ...productImageData(parsed.data.imageUrl),
        pricePoints: parsed.data.pricePoints,
        stockQuantity: parsed.data.stockQuantity,
        category: parsed.data.category,
        status: parsed.data.status,
        sortOrder: parsed.data.sortOrder,
      },
    })

    if (result.count === 0) {
      return { success: false, error: "商品が見つからないか、編集権限がありません" }
    }

    revalidatePath("/shop/products")
    return { success: true, data: undefined }
  } catch {
    return { success: false, error: "商品の更新に失敗しました" }
  }
}

export async function updateStoreProductStatus(
  productId: string,
  status: "active" | "archived",
): Promise<ActionResult> {
  const { staff } = await requireActiveProductStaff()
  const parsedId = productIdSchema.safeParse(productId)
  const parsedStatus = productStatusSchema.safeParse(status)

  if (!parsedId.success) {
    return { success: false, error: validationError(parsedId.error) }
  }
  if (!parsedStatus.success) {
    return { success: false, error: "公開状態が不正です" }
  }

  try {
    const result = await db.storeProduct.updateMany({
      where: {
        id: parsedId.data,
        roomId: staff.roomId,
        ...NOT_DELETED,
      },
      data: {
        status: parsedStatus.data,
      },
    })

    if (result.count === 0) {
      return { success: false, error: "商品が見つからないか、変更権限がありません" }
    }

    revalidatePath("/shop/products")
    return { success: true, data: undefined }
  } catch {
    return { success: false, error: "公開状態の変更に失敗しました" }
  }
}

const PRODUCT_IN_USE_ERROR = "決済履歴がある商品は削除できません。公開停止してください"

/**
 * 決済に一度も使われていない自店舗の商品だけを物理削除する。
 * 決済履歴（point_purchases）は商品を外部キーで参照し、返金時にも商品を使うため、
 * 使われた商品は消さずに公開停止で一覧から外してもらう。
 */
export async function deleteStoreProduct(productId: string): Promise<ActionResult> {
  const { staff } = await requireActiveProductStaff()
  const parsedId = productIdSchema.safeParse(productId)

  if (!parsedId.success) {
    return { success: false, error: validationError(parsedId.error) }
  }

  try {
    const result = await db.storeProduct.deleteMany({
      where: {
        id: parsedId.data,
        roomId: staff.roomId,
        purchases: { none: {} },
      },
    })

    if (result.count === 0) {
      const owned = await db.storeProduct.findFirst({
        where: { id: parsedId.data, roomId: staff.roomId },
        select: { id: true },
      })
      return {
        success: false,
        error: owned ? PRODUCT_IN_USE_ERROR : "商品が見つからないか、削除権限がありません",
      }
    }

    revalidatePath("/shop/products")
    return { success: true, data: undefined }
  } catch (error) {
    // 確認と削除の間に決済された場合は外部キー制約で弾かれる。
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return { success: false, error: PRODUCT_IN_USE_ERROR }
    }
    console.error("[store-products] delete failed", error)
    return { success: false, error: "商品の削除に失敗しました" }
  }
}


// ---------------------------------------------------------------------------
// 管理者用。全店舗または選んだ店舗へ商品を追加し、どの店舗の商品でも編集・公開停止・削除できる。
// 商品は店舗ごとの行なので、複数店舗への追加は店舗ごとに同じ内容の商品を作る。
// ---------------------------------------------------------------------------

const adminProductTargetSchema = z.discriminatedUnion("target", [
  z.object({ target: z.literal("all") }),
  z.object({
    target: z.literal("selected"),
    roomIds: z
      .array(z.string().trim().min(1).max(128))
      .min(1, "追加する店舗を選んでください")
      .max(500, "店舗が多すぎます"),
  }),
])

export type AdminStoreProductTarget = z.infer<typeof adminProductTargetSchema>

// 管理・店舗の商品画面はクライアント側で読み直すため、管理者の操作では revalidatePath を呼ばない。
// 呼ぶと表示中の画面全体がサーバーから再取得され、読み直しと二重になる。

export async function adminCreateStoreProducts(
  target: AdminStoreProductTarget,
  input: StoreProductInput,
): Promise<ActionResult<{ count: number }>> {
  const admin = await requireAdmin()
  const parsedTarget = adminProductTargetSchema.safeParse(target)
  const parsed = storeProductSchema.safeParse(input)

  if (!parsedTarget.success) {
    return { success: false, error: validationError(parsedTarget.error) }
  }
  if (!parsed.success) {
    return { success: false, error: validationError(parsed.error) }
  }

  const roomIds = parsedTarget.data.target === "selected" ? [...new Set(parsedTarget.data.roomIds)] : null

  try {
    return await db.$transaction(async (tx): Promise<ActionResult<{ count: number }>> => {
      const rooms = await tx.pokerRoom.findMany({
        where: { status: "active", ...(roomIds ? { id: { in: roomIds } } : {}) },
        select: { id: true },
      })
      if (rooms.length === 0) {
        return { success: false, error: "追加できる店舗がありません" }
      }
      if (roomIds && rooms.length !== roomIds.length) {
        return { success: false, error: "選んだ店舗に、見つからないか無効な店舗があります" }
      }

      const created = await tx.storeProduct.createMany({
        data: rooms.map((room) => ({
          roomId: room.id,
          createdByStaffId: admin.id,
          name: parsed.data.name,
          description: parsed.data.description || null,
          ...productImageData(parsed.data.imageUrl),
          pricePoints: parsed.data.pricePoints,
          stockQuantity: parsed.data.stockQuantity,
          category: parsed.data.category,
          status: parsed.data.status,
          sortOrder: parsed.data.sortOrder,
        })),
      })
      return { success: true, data: { count: created.count } }
    })
  } catch (error) {
    console.error("[store-products] admin create failed", error)
    return { success: false, error: "商品の追加に失敗しました" }
  }
}

export async function adminUpdateStoreProduct(
  productId: string,
  input: StoreProductInput,
): Promise<ActionResult> {
  await requireAdmin()
  const parsedId = productIdSchema.safeParse(productId)
  const parsed = storeProductSchema.safeParse(input)

  if (!parsedId.success) {
    return { success: false, error: validationError(parsedId.error) }
  }
  if (!parsed.success) {
    return { success: false, error: validationError(parsed.error) }
  }

  try {
    const result = await db.storeProduct.updateMany({
      where: { id: parsedId.data, ...NOT_DELETED },
      data: {
        name: parsed.data.name,
        description: parsed.data.description || null,
        ...productImageData(parsed.data.imageUrl),
        pricePoints: parsed.data.pricePoints,
        stockQuantity: parsed.data.stockQuantity,
        category: parsed.data.category,
        status: parsed.data.status,
        sortOrder: parsed.data.sortOrder,
      },
    })
    if (result.count === 0) {
      return { success: false, error: "商品が見つかりません" }
    }
    return { success: true, data: undefined }
  } catch {
    return { success: false, error: "商品の更新に失敗しました" }
  }
}

export async function adminUpdateStoreProductStatus(
  productId: string,
  status: "active" | "archived",
): Promise<ActionResult> {
  await requireAdmin()
  const parsedId = productIdSchema.safeParse(productId)
  const parsedStatus = productStatusSchema.safeParse(status)

  if (!parsedId.success) {
    return { success: false, error: validationError(parsedId.error) }
  }
  if (!parsedStatus.success) {
    return { success: false, error: "公開状態が不正です" }
  }

  try {
    const result = await db.storeProduct.updateMany({
      where: { id: parsedId.data, ...NOT_DELETED },
      data: { status: parsedStatus.data },
    })
    if (result.count === 0) {
      return { success: false, error: "商品が見つかりません" }
    }
    return { success: true, data: undefined }
  } catch {
    return { success: false, error: "公開状態の変更に失敗しました" }
  }
}

/**
 * 管理者の削除。決済に一度も使われていない商品は物理削除する。
 * 決済履歴がある商品は、履歴と返金に商品が必要なため行は残し、削除済み（論理削除）にして
 * 管理・店舗の一覧、QR会計、プレイヤーの商品一覧から外す。
 */
export async function adminDeleteStoreProduct(
  productId: string,
): Promise<ActionResult<{ mode: "deleted" | "hidden" }>> {
  await requireAdmin()
  const parsedId = productIdSchema.safeParse(productId)

  if (!parsedId.success) {
    return { success: false, error: validationError(parsedId.error) }
  }

  try {
    const removed = await db.storeProduct.deleteMany({
      where: { id: parsedId.data, purchases: { none: {} } },
    })
    if (removed.count > 0) {
      return { success: true, data: { mode: "deleted" } }
    }
  } catch (error) {
    // 確認と削除の間に決済された場合は外部キー制約で弾かれる。下の論理削除に進む。
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003")) {
      console.error("[store-products] admin delete failed", error)
      return { success: false, error: "商品の削除に失敗しました" }
    }
  }

  try {
    const hidden = await db.storeProduct.updateMany({
      where: { id: parsedId.data, ...NOT_DELETED },
      data: { status: DELETED_STATUS },
    })
    if (hidden.count === 0) {
      return { success: false, error: "商品が見つかりません" }
    }
    return { success: true, data: { mode: "hidden" } }
  } catch (error) {
    console.error("[store-products] admin soft delete failed", error)
    return { success: false, error: "商品の削除に失敗しました" }
  }
}

// ---------------------------------------------------------------------------
// 管理者のまとめ操作。全店舗・複数店舗に同じ内容で作った商品（店舗ごとに1行）を、
// 画面では1つの商品として扱い、編集・公開状態の変更・削除を全店舗分まとめて行う。
// ---------------------------------------------------------------------------

const productIdsSchema = z
  .array(productIdSchema)
  .min(1, "商品が選ばれていません")
  .max(500, "商品が多すぎます")

type ProductGroupClient = Pick<Prisma.TransactionClient, "storeProduct">

/** 決済に使われていない商品は物理削除し、使われた商品は削除済み（論理削除）にする。 */
async function removeStoreProducts(client: ProductGroupClient, ids: string[]) {
  if (ids.length === 0) return { deleted: 0, hidden: 0 }
  const deleted = await client.storeProduct.deleteMany({
    where: { id: { in: ids }, purchases: { none: {} } },
  })
  const hidden = await client.storeProduct.updateMany({
    where: { id: { in: ids }, ...NOT_DELETED },
    data: { status: DELETED_STATUS },
  })
  return { deleted: deleted.count, hidden: hidden.count }
}

/**
 * まとめて編集する。内容は選んだ店舗すべてに同じものを入れる。
 * 対象店舗を増やせばその店舗に作り、外した店舗の商品は削除する。
 */
export async function adminSaveStoreProductGroup(
  productIds: string[],
  target: AdminStoreProductTarget,
  input: StoreProductInput,
): Promise<ActionResult<{ updated: number; created: number; removed: number }>> {
  const admin = await requireAdmin()
  const parsedIds = productIdsSchema.safeParse(productIds)
  const parsedTarget = adminProductTargetSchema.safeParse(target)
  const parsed = storeProductSchema.safeParse(input)

  if (!parsedIds.success) return { success: false, error: validationError(parsedIds.error) }
  if (!parsedTarget.success) return { success: false, error: validationError(parsedTarget.error) }
  if (!parsed.success) return { success: false, error: validationError(parsed.error) }

  const roomIds = parsedTarget.data.target === "selected" ? [...new Set(parsedTarget.data.roomIds)] : null

  try {
    return await db.$transaction(async (tx): Promise<ActionResult<{ updated: number; created: number; removed: number }>> => {
      const existing = await tx.storeProduct.findMany({
        where: { id: { in: [...new Set(parsedIds.data)] }, ...NOT_DELETED },
        select: { id: true, roomId: true },
      })
      if (existing.length === 0) {
        return { success: false, error: "商品が見つかりません" }
      }

      const rooms = await tx.pokerRoom.findMany({
        where: { status: "active", ...(roomIds ? { id: { in: roomIds } } : {}) },
        select: { id: true },
      })
      if (rooms.length === 0) {
        return { success: false, error: "対象にできる店舗がありません" }
      }
      if (roomIds && rooms.length !== roomIds.length) {
        return { success: false, error: "選んだ店舗に、見つからないか無効な店舗があります" }
      }

      const targetRoomIds = new Set(rooms.map((room) => room.id))
      const kept = existing.filter((product) => targetRoomIds.has(product.roomId))
      const removedIds = existing.filter((product) => !targetRoomIds.has(product.roomId)).map((product) => product.id)
      const existingRoomIds = new Set(existing.map((product) => product.roomId))
      const newRoomIds = [...targetRoomIds].filter((roomId) => !existingRoomIds.has(roomId))

      const data = {
        name: parsed.data.name,
        description: parsed.data.description || null,
        ...productImageData(parsed.data.imageUrl),
        pricePoints: parsed.data.pricePoints,
        stockQuantity: parsed.data.stockQuantity,
        category: parsed.data.category,
        status: parsed.data.status,
        sortOrder: parsed.data.sortOrder,
      }
      const updated = kept.length
        ? await tx.storeProduct.updateMany({ where: { id: { in: kept.map((product) => product.id) } }, data })
        : { count: 0 }
      const created = newRoomIds.length
        ? await tx.storeProduct.createMany({
            data: newRoomIds.map((roomId) => ({ ...data, roomId, createdByStaffId: admin.id })),
          })
        : { count: 0 }
      const removed = await removeStoreProducts(tx, removedIds)

      return {
        success: true,
        data: { updated: updated.count, created: created.count, removed: removed.deleted + removed.hidden },
      }
    })
  } catch (error) {
    console.error("[store-products] admin group save failed", error)
    return { success: false, error: "商品の保存に失敗しました" }
  }
}

/** まとめて公開・公開停止する。 */
export async function adminUpdateStoreProductGroupStatus(
  productIds: string[],
  status: "active" | "archived",
): Promise<ActionResult<{ count: number }>> {
  await requireAdmin()
  const parsedIds = productIdsSchema.safeParse(productIds)
  const parsedStatus = productStatusSchema.safeParse(status)

  if (!parsedIds.success) return { success: false, error: validationError(parsedIds.error) }
  if (!parsedStatus.success) return { success: false, error: "公開状態が不正です" }

  try {
    const result = await db.storeProduct.updateMany({
      where: { id: { in: parsedIds.data }, ...NOT_DELETED },
      data: { status: parsedStatus.data },
    })
    if (result.count === 0) return { success: false, error: "商品が見つかりません" }
    return { success: true, data: { count: result.count } }
  } catch {
    return { success: false, error: "公開状態の変更に失敗しました" }
  }
}

/** まとめて削除する。決済履歴がある店舗の分は、履歴を残したまま一覧から外す。 */
export async function adminDeleteStoreProductGroup(
  productIds: string[],
): Promise<ActionResult<{ deleted: number; hidden: number }>> {
  await requireAdmin()
  const parsedIds = productIdsSchema.safeParse(productIds)
  if (!parsedIds.success) return { success: false, error: validationError(parsedIds.error) }

  try {
    const result = await db.$transaction((tx) => removeStoreProducts(tx, [...new Set(parsedIds.data)]))
    if (result.deleted + result.hidden === 0) return { success: false, error: "商品が見つかりません" }
    return { success: true, data: result }
  } catch (error) {
    console.error("[store-products] admin group delete failed", error)
    return { success: false, error: "商品の削除に失敗しました" }
  }
}
