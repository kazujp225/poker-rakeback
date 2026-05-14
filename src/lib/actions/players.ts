"use server"

import { db } from "@/lib/db"
import { requireAuth } from "@/lib/auth/require-role"

export async function getMyPlayerProfile() {
  const user = await requireAuth()
  if (user.role !== "player") return null

  return db.player.findUnique({
    where: { id: user.id },
    select: {
      id: true,
      email: true,
      realNameAlpha: true,
      dateOfBirth: true,
      screenName: true,
      phone: true,
      status: true,
      registrationStage: true,
      lastActiveAt: true,
      createdAt: true,
    },
  })
}
