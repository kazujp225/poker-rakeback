import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const CONTENT_IMAGE_KEY =
  /^content\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.(?:jpg|png|webp)$/;

export function usesLocalContentImageStorage(
  env: {
    NODE_ENV?: string;
    NEXT_PUBLIC_SUPABASE_URL?: string;
    SUPABASE_SERVICE_ROLE_KEY?: string;
  } = process.env,
): boolean {
  return (
    env.NODE_ENV === "development" &&
    (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY)
  );
}

function localImagePath(key: string, projectRoot = process.cwd()): string {
  if (!CONTENT_IMAGE_KEY.test(key)) {
    throw new Error("Invalid local content image key");
  }
  return join(projectRoot, "public", "uploads", ...key.split("/"));
}

export async function saveLocalContentImage(
  key: string,
  buffer: Buffer,
  projectRoot = process.cwd(),
): Promise<void> {
  const path = localImagePath(key, projectRoot);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, buffer, { flag: "wx" });
}

export async function readLocalContentImage(
  key: string,
  projectRoot = process.cwd(),
): Promise<Buffer | null> {
  try {
    return await readFile(localImagePath(key, projectRoot));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export function localContentImageType(key: string): string {
  if (key.endsWith(".jpg")) return "image/jpeg";
  if (key.endsWith(".png")) return "image/png";
  return "image/webp";
}
