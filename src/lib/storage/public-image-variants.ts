import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, stat, unlink } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import sharp from "sharp";
import { MAX_IMAGE_FILE_BYTES, MAX_IMAGE_PIXELS } from "./image-normalization";
import { detectImageFormat } from "./file-extensions";
import { isPublicImageKey, PUBLIC_IMAGE_WIDTHS, type PublicImageWidth } from "./public-image-url";

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE_FILES = 200;
const MAX_CACHE_BYTES = 64 * 1024 * 1024;
const MAX_VARIANT_BYTES = 4 * 1024 * 1024;
const CACHE_ROOT = join(tmpdir(), "poker-public-image-variants-v1");
const inflight = new Map<string, Promise<void>>();
const waiting: Array<() => void> = [];
let running = 0;

export class PublicImageBusyError extends Error {}

async function withImageSlot(work: () => Promise<void>) {
  if (running >= 2) {
    if (waiting.length >= 16) throw new PublicImageBusyError("Image queue is full");
    await new Promise<void>((resolve) => waiting.push(resolve));
  } else {
    running += 1;
  }
  try {
    await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running -= 1;
  }
}

async function cachedImage(path: string): Promise<Buffer | null> {
  try {
    const info = await stat(path);
    if (!info.isFile() || info.size > MAX_VARIANT_BYTES || Date.now() - info.mtimeMs >= CACHE_TTL_MS) return null;
    const bytes = await readFile(path);
    // A partial/corrupt cache file must never be served as a successful image.
    return bytes.length >= 12 && bytes.readUInt32LE(4) + 8 === bytes.length && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP"
      ? bytes : null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

async function pruneCache(root: string) {
  const names = (await readdir(root)).filter((name) => /^[a-f0-9]{64}(?:\.webp|\.[a-f0-9-]+\.tmp)$/.test(name));
  const files = (await Promise.all(names.map(async (name) => {
    const path = join(root, name);
    try { return { path, info: await stat(path) }; } catch { return null; }
  }))).filter((file): file is NonNullable<typeof file> => file !== null);
  files.sort((a, b) => b.info.mtimeMs - a.info.mtimeMs);
  let kept = 0;
  let bytes = 0;
  await Promise.all(files.filter((file) => {
    const age = Date.now() - file.info.mtimeMs;
    // A killed process may leave a partial file. Never remove a currently running transform.
    if (file.path.endsWith(".tmp")) return age >= 10 * 60 * 1000;
    kept += 1;
    bytes += file.info.size;
    return kept > MAX_CACHE_FILES || bytes > MAX_CACHE_BYTES || age >= CACHE_TTL_MS;
  }).map((file) => unlink(file.path).catch(() => undefined)));
}

/** Registered content only. Callers MUST recheck DB registration before each call. */
export async function publicImageVariant(
  key: string,
  width: PublicImageWidth,
  openSource: () => Promise<Readable>,
  root = CACHE_ROOT,
): Promise<Buffer> {
  if (!isPublicImageKey(key) || !PUBLIC_IMAGE_WIDTHS.includes(width)) throw new Error("Invalid public image variant");
  const hash = createHash("sha256").update(`${key}:${width}`).digest("hex");
  const path = join(root, `${hash}.webp`);
  const cached = await cachedImage(path);
  if (cached) return cached;

  const pending = inflight.get(path) ?? withImageSlot(async () => {
    await mkdir(root, { recursive: true });
    await pruneCache(root).catch(() => undefined);
    const temporary = join(root, `${hash}.${randomUUID()}.tmp`);
    try {
      const source = await openSource();
      let sourceBytes = 0;
      let variantBytes = 0;
      let signature = Buffer.alloc(0);
      let checkedSignature = false;
      const limit = (output: boolean) => new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          if (output) variantBytes += chunk.length;
          else sourceBytes += chunk.length;
          if ((output ? variantBytes : sourceBytes) > (output ? MAX_VARIANT_BYTES : MAX_IMAGE_FILE_BYTES)) {
            callback(new Error("Public image exceeds byte limit"));
          } else if (!output && !checkedSignature) {
            signature = Buffer.concat([signature, chunk]);
            if (signature.length < 12) return callback();
            checkedSignature = true;
            if (!detectImageFormat(signature)) return callback(new Error("Unsupported public image format"));
            const first = signature;
            signature = Buffer.alloc(0);
            callback(null, first);
          } else callback(null, chunk);
        },
      });
      await pipeline(
        source,
        limit(false),
        sharp({ limitInputPixels: MAX_IMAGE_PIXELS, sequentialRead: true, failOn: "error" })
          .rotate().resize({ width, height: width, fit: "inside", withoutEnlargement: true })
          .webp({ quality: 78, effort: 3 }).timeout({ seconds: 10 }),
        limit(true),
        createWriteStream(temporary, { flags: "wx", mode: 0o600 }),
      );
      await rename(temporary, path);
      // Cache maintenance must not turn a successfully generated image into an error.
      await pruneCache(root).catch(() => undefined);
    } finally {
      await unlink(temporary).catch(() => undefined);
    }
  });
  inflight.set(path, pending);
  try {
    await pending;
    const result = await cachedImage(path);
    if (!result) throw new Error("Public image variant was not generated");
    return result;
  } finally {
    if (inflight.get(path) === pending) inflight.delete(path);
  }
}

/** Only signed URLs returned by our configured Supabase project are accepted. */
export async function publicImageSource(signedUrl: string, supabaseUrl: string): Promise<Readable> {
  const url = new URL(signedUrl);
  const expected = new URL(supabaseUrl);
  if (url.protocol !== "https:" || url.origin !== expected.origin || url.username || url.password || !url.pathname.startsWith("/storage/v1/object/sign/kyc/content/")) {
    throw new Error("Invalid public image storage URL");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("Public image download timed out")), 15_000);
  try {
    const response = await fetch(url, { signal: controller.signal, redirect: "error", cache: "no-store" });
    if (!response.ok || !response.body || Number(response.headers.get("content-length") ?? "0") > MAX_IMAGE_FILE_BYTES) {
      await response.body?.cancel();
      throw new Error("Public image storage request failed");
    }
    const source = Readable.fromWeb(response.body as import("node:stream/web").ReadableStream<Uint8Array>);
    source.once("close", () => clearTimeout(timer));
    source.once("end", () => clearTimeout(timer));
    source.once("error", () => clearTimeout(timer));
    return source;
  } catch (error) {
    clearTimeout(timer);
    throw error;
  }
}
