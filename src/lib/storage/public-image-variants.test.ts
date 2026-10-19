import { afterEach, describe, expect, test, vi } from "vitest";
import { mkdtemp, readdir, rm, writeFile, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import sharp from "sharp";
import { publicImageSource, publicImageVariant, PublicImageBusyError } from "./public-image-variants";
import { publicImageUrl } from "./public-image-url";

const roots: string[] = [];
async function cache() {
  const root = await mkdtemp(join(tmpdir(), "public-image-test-"));
  roots.push(root);
  return root;
}
async function source() {
  const bytes = await sharp({ create: { width: 2000, height: 1200, channels: 3, background: "orange" } }).png().toBuffer();
  return Readable.from(bytes);
}
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  await Promise.all(roots.splice(0).map((root) => rm(root, { force: true, recursive: true })));
});

describe("public image variants", () => {
  test("resizes existing public images to WebP, deduplicates concurrent work, and reads disk cache", async () => {
    const root = await cache();
    const open = vi.fn(source);
    const [first, second] = await Promise.all([
      publicImageVariant("content/admin/large.png", 480, open, root),
      publicImageVariant("content/admin/large.png", 480, open, root),
    ]);
    expect(first).toEqual(second);
    expect(await sharp(first).metadata()).toMatchObject({ format: "webp", width: 480, height: 288 });
    expect(open).toHaveBeenCalledTimes(1);
    expect(await publicImageVariant("content/admin/large.png", 480, open, root)).toEqual(first);
    expect(open).toHaveBeenCalledTimes(1);
  });

  test("different keys and widths never share a cached image", async () => {
    const root = await cache();
    const open = vi.fn(source);
    await publicImageVariant("content/admin/a.png", 160, open, root);
    await publicImageVariant("content/admin/a.png", 480, open, root);
    await publicImageVariant("content/admin/b.png", 160, open, root);
    expect(open).toHaveBeenCalledTimes(3);
    expect(await readdir(root)).toHaveLength(3);
  });

  test.each(["passport/admin/a.png", "content/../../a.png", "content/admin/a.svg"])("rejects unsupported/private key %s", async (key) => {
    const open = vi.fn(source);
    await expect(publicImageVariant(key, 160, open, await cache())).rejects.toThrow("Invalid public image variant");
    expect(open).not.toHaveBeenCalled();
  });

  test("expired and truncated caches are regenerated", async () => {
    const root = await cache();
    const open = vi.fn(source);
    await publicImageVariant("content/admin/a.png", 160, open, root);
    const file = join(root, (await readdir(root))[0]);
    await utimes(file, new Date(0), new Date(0));
    await publicImageVariant("content/admin/a.png", 160, open, root);
    await writeFile(file, Buffer.from("RIFF\0\0\0\0WEBP"));
    await publicImageVariant("content/admin/a.png", 160, open, root);
    expect(open).toHaveBeenCalledTimes(3);
  });

  test("failed transforms leave no partial cache and a later request can recover", async () => {
    const root = await cache();
    await expect(publicImageVariant("content/admin/a.png", 160, async () => Readable.from("invalid"), root)).rejects.toThrow();
    expect(await readdir(root)).toEqual([]);
    await expect(publicImageVariant("content/admin/a.png", 160, source, root)).resolves.toBeInstanceOf(Buffer);
  });

  test("refuses oversized sources before decoding and non-raster formats", async () => {
    const root = await cache();
    await expect(publicImageVariant("content/admin/huge.png", 160,
      async () => Readable.from(Buffer.alloc(10 * 1024 * 1024 + 1)), root)).rejects.toThrow("byte limit");
    await expect(publicImageVariant("content/admin/svg.png", 160,
      async () => Readable.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'), root)).rejects.toThrow("Unsupported public image format");
    expect(await readdir(root)).toEqual([]);
  });

  test("refuses image pixel bombs before transforming", async () => {
    const oversized = await sharp({ create: { width: 4500, height: 4500, channels: 3, background: "red" } }).png().toBuffer();
    await expect(publicImageVariant("content/admin/pixels.png", 160,
      async () => Readable.from(oversized), await cache())).rejects.toThrow(/pixel limit/i);
  });

  test("caps cache count and removes abandoned partial files", async () => {
    const root = await cache();
    await Promise.all(Array.from({ length: 201 }, (_, index) => writeFile(join(root, `${index.toString(16).padStart(64, "0")}.webp`), "stale")));
    const abandoned = join(root, `${"f".repeat(64)}.123.tmp`);
    await writeFile(abandoned, "partial");
    await utimes(abandoned, new Date(0), new Date(0));
    await publicImageVariant("content/admin/a.png", 160, source, root);
    expect((await readdir(root)).filter((name) => name.endsWith(".webp")).length).toBeLessThanOrEqual(200);
    expect((await readdir(root)).some((name) => name.endsWith(".tmp"))).toBe(false);
  });

  test("caps aggregate cache size as well as file count", async () => {
    const root = await cache();
    const bytes = Buffer.alloc(4 * 1024 * 1024);
    await Promise.all(Array.from({ length: 17 }, (_, index) => writeFile(join(root, `${index.toString(16).padStart(64, "0")}.webp`), bytes)));
    await publicImageVariant("content/admin/a.png", 160, source, root);
    expect((await readdir(root)).length).toBeLessThanOrEqual(16);
  });

  test("bounds active transforms and the wait queue", async () => {
    const root = await cache();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const open = vi.fn(async () => { await gate; return source(); });
    const jobs = Array.from({ length: 18 }, (_, index) => publicImageVariant(`content/admin/a${index}.png`, 160, open, root));
    // Let async disk lookups enter the bounded queue before issuing the extra request.
    await vi.waitFor(() => expect(open).toHaveBeenCalledTimes(2));
    await expect(publicImageVariant("content/admin/overflow.png", 160, open, root)).rejects.toBeInstanceOf(PublicImageBusyError);
    release();
    await Promise.all(jobs);
  });
});

describe("public image source restrictions", () => {
  test.each([
    "https://evil.example/storage/v1/object/sign/kyc/content/a/a.png",
    "https://project.supabase.co/storage/v1/object/sign/kyc/passport/a.png",
    "http://project.supabase.co/storage/v1/object/sign/kyc/content/a/a.png",
    "https://user:pass@project.supabase.co/storage/v1/object/sign/kyc/content/a/a.png",
  ])("does not fetch an untrusted/private URL", async (url) => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    await expect(publicImageSource(url, "https://project.supabase.co")).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });
  test("refuses redirects and caps the advertised body size", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response("oversized", { headers: { "content-length": "10485761" } }));
    vi.stubGlobal("fetch", fetch);
    await expect(publicImageSource("https://project.supabase.co/storage/v1/object/sign/kyc/content/a/a.png?token=secret", "https://project.supabase.co")).rejects.toThrow();
    expect(fetch).toHaveBeenCalledWith(expect.any(URL), expect.objectContaining({ redirect: "error", signal: expect.any(AbortSignal) }));
  });
  test("download deadline remains active until the body finishes", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn(async (_url, options: RequestInit) => new Response(new ReadableStream({
      start(controller) {
        options.signal!.addEventListener("abort", () => controller.error(options.signal!.reason));
      },
    }))));
    const body = await publicImageSource("https://project.supabase.co/storage/v1/object/sign/kyc/content/a/a.png", "https://project.supabase.co");
    const finished = new Promise<void>((resolve, reject) => { body.on("error", reject); body.on("end", resolve); body.resume(); });
    const rejected = expect(finished).rejects.toThrow("timed out");
    await vi.advanceTimersByTimeAsync(15_000);
    await rejected;
  });
  test("URL helper only changes registered public endpoint keys", () => {
    expect(publicImageUrl("/api/content/image?key=content%2Fa%2Fb.png", 480)).toBe("/api/content/image?key=content%2Fa%2Fb.png&w=480");
    expect(publicImageUrl("/api/kyc/image?key=a", 480)).toBe("/api/kyc/image?key=a");
    expect(publicImageUrl("https://external.example/a.png", 480)).toBe("https://external.example/a.png");
    expect(publicImageUrl("/api/content/image?key=passport%2Fa.png", 480)).toBe("/api/content/image?key=passport%2Fa.png");
  });
});
