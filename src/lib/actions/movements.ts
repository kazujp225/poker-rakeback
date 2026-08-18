"use server";

import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/require-role";
import {
  loadMovementPage,
  type MovementPage,
  type MovementPageInput,
  type MovementRepository,
  type MovementSessionEventRow,
  type MovementTableRow,
  type MovementTransferRow,
} from "@/lib/admin/movements";

const movementPageInputSchema = z.object({
  query: z.string().max(200).optional(),
  page: z.number().int().positive(),
  pageSize: z.union([z.literal(25), z.literal(50), z.literal(100)]),
}).strict();

const movementRepository: MovementRepository = {
  countTransfers: (args) =>
    db.sessionEvent.count(args as Prisma.SessionEventCountArgs),
  findTransfers: async (args) => {
    const rows = await db.sessionEvent.findMany(args as Prisma.SessionEventFindManyArgs);
    return rows as unknown as MovementTransferRow[];
  },
  findSessionEvents: async (args) => {
    const rows = await db.sessionEvent.findMany(args as Prisma.SessionEventFindManyArgs);
    return rows as MovementSessionEventRow[];
  },
  findTables: async (args) => {
    const rows = await db.pokerTable.findMany(args as Prisma.PokerTableFindManyArgs);
    return rows as MovementTableRow[];
  },
};

export async function getAdminMovements(input: MovementPageInput): Promise<MovementPage> {
  await requireAdmin();
  const parsed = movementPageInputSchema.parse(input);
  return loadMovementPage(parsed, movementRepository);
}
