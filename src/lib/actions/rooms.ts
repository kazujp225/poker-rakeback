"use server"

import { db } from "@/lib/db"

export type PlayerHomeRoom = {
  id: string
  name: string
  address: string
  imageUrl: string | null
  countryName: string
  countryCode: string
  tableCount: number
  isLive: boolean
}

async function loadRooms(where: { id?: string }) {
  const rooms = await db.pokerRoom.findMany({
    where: { status: "active", ...(where.id ? { id: where.id } : {}) },
    include: {
      country: { select: { name: true, code: true } },
      tables: { where: { status: "active" }, select: { id: true } },
    },
    orderBy: { name: "asc" },
  })

  // 進行中(active/on_break)のセッションがある店舗を LIVE 扱いにする
  const liveRoomIds = new Set(
    (
      await db.session.findMany({
        where: { status: { in: ["active", "on_break"] } },
        select: { roomId: true },
      })
    ).map((s) => s.roomId),
  )

  return rooms.map((r): PlayerHomeRoom => ({
    id: r.id,
    name: r.name,
    address: r.address ?? "",
    imageUrl: r.imageUrl ?? null,
    countryName: r.country?.name ?? "",
    countryCode: r.country?.code ?? "",
    tableCount: r.tables.length,
    isLive: liveRoomIds.has(r.id),
  }))
}

// プレイヤーホームの店舗横スクロール用。全アクティブ店舗を返す。
export async function getPlayerHomeRooms(): Promise<PlayerHomeRoom[]> {
  try {
    return await loadRooms({})
  } catch (error) {
    console.error("[rooms.getPlayerHomeRooms]", error)
    return []
  }
}

// 店舗詳細ページ用。
export async function getPlayerHomeRoom(id: string): Promise<PlayerHomeRoom | null> {
  try {
    const rooms = await loadRooms({ id })
    return rooms[0] ?? null
  } catch (error) {
    console.error("[rooms.getPlayerHomeRoom]", { id, error })
    return null
  }
}
