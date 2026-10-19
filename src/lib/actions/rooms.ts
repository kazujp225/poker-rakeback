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
  const [rooms, liveRooms] = await Promise.all([
    db.pokerRoom.findMany({
      where: { status: "active", ...(where.id ? { id: where.id } : {}) },
      select: {
        id: true,
        name: true,
        address: true,
        imageUrl: true,
        country: { select: { name: true, code: true } },
        _count: { select: { tables: { where: { status: "active" } } } },
      },
      orderBy: { name: "asc" },
    }),
    // LIVE判定には店舗IDだけが必要。DBで重複を集約し、詳細では他店を読まない。
    db.session.groupBy({
      by: ["roomId"],
      where: { status: { in: ["active", "on_break"] }, ...(where.id ? { roomId: where.id } : {}) },
    }),
  ])
  const liveRoomIds = new Set(liveRooms.map((room) => room.roomId))

  return rooms.map((r): PlayerHomeRoom => ({
    id: r.id,
    name: r.name,
    address: r.address ?? "",
    imageUrl: r.imageUrl ?? null,
    countryName: r.country?.name ?? "",
    countryCode: r.country?.code ?? "",
    tableCount: r._count.tables,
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
