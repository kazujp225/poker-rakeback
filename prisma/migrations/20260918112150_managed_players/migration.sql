-- AlterTable
ALTER TABLE "players" ADD COLUMN     "accountType" TEXT NOT NULL DEFAULT 'self',
ALTER COLUMN "email" DROP NOT NULL,
ALTER COLUMN "passwordHash" DROP NOT NULL;
