"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { Prisma } from "@/generated/prisma/client"
import { db } from "@/lib/db"
import { requireAdmin, requireRole, requireShopStaff } from "@/lib/auth/require-role"
import type { ActionResult } from "./types"

const productCategorySchema = z.enum(["lodging", "meal", "other"])
const productStatusSchema = z.enum(["active", "archived"])
const productPriceTypeSchema = z.enum(["fixed", "quote"])

// 決済履歴があるため物理削除できない商品は、この状態にして一覧・決済から外す（論理削除）。
const DELETED_STATUS = "deleted"
const NOT_DELETED = { status: { not: DELETED_STATUS } }

const storeProductSchema = z.object({
  name: z.string().trim().min(1, "商品名を入力してください").max(120, "商品名は120文字以内で入力してください"),
  description: z.string().trim().max(500, "説明は500文字以内で入力してください").optional(),
  // 要見積り（quote）の商品は価格を持たず、決済時に店舗が金額を入力する。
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

const productIdSchema = z.string().trim().min(1, "商品IDが不正です").max(128, "商品IDが不正です")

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

  return db.storeProduct.findMany({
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
      { roomId: "asc" },
      { sortOrder: "asc" },
      { createdAt: "asc" },
    ],
  })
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
        pricePoints: parsed.data.pricePoints,
        priceType: parsed.data.priceType,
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
        pricePoints: parsed.data.pricePoints,
        priceType: parsed.data.priceType,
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

function revalidateProductPages() {
  revalidatePath("/shop/products")
  revalidatePath("/admin/store-products")
}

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
    const result = await db.$transaction(async (tx): Promise<ActionResult<{ count: number }>> => {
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
          pricePoints: parsed.data.pricePoints,
          priceType: parsed.data.priceType,
          stockQuantity: parsed.data.stockQuantity,
          category: parsed.data.category,
          status: parsed.data.status,
          sortOrder: parsed.data.sortOrder,
        })),
      })
      return { success: true, data: { count: created.count } }
    })
    if (result.success) revalidateProductPages()
    return result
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
        pricePoints: parsed.data.pricePoints,
        priceType: parsed.data.priceType,
        stockQuantity: parsed.data.stockQuantity,
        category: parsed.data.category,
        status: parsed.data.status,
        sortOrder: parsed.data.sortOrder,
      },
    })
    if (result.count === 0) {
      return { success: false, error: "商品が見つかりません" }
    }
    revalidateProductPages()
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
    revalidateProductPages()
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
      revalidateProductPages()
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
    revalidateProductPages()
    return { success: true, data: { mode: "hidden" } }
  } catch (error) {
    console.error("[store-products] admin soft delete failed", error)
    return { success: false, error: "商品の削除に失敗しました" }
  }
}
