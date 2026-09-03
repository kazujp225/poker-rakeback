import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import {
  localContentImageType,
  readLocalContentImage,
  saveLocalContentImage,
  usesLocalContentImageStorage,
} from "@/lib/storage/local-content-images";

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
  );
});

describe("local content image storage", () => {
  test("Supabase未設定のdevelopmentだけローカル保存を使う", () => {
    expect(usesLocalContentImageStorage({ NODE_ENV: "development" })).toBe(true);
    expect(usesLocalContentImageStorage({ NODE_ENV: "production" })).toBe(false);
    expect(
      usesLocalContentImageStorage({
        NODE_ENV: "development",
        NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "secret",
      }),
    ).toBe(false);
  });

  test("検証済みkeyの画像を保存して読み戻せる", async () => {
    const root = await mkdtemp(join(tmpdir(), "poker-banana-content-image-"));
    temporaryRoots.push(root);
    const key = "content/admin-1/image-1.png";
    const image = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

    await saveLocalContentImage(key, image, root);

    await expect(readLocalContentImage(key, root)).resolves.toEqual(image);
    expect(localContentImageType(key)).toBe("image/png");
  });

  test("パストラバーサルを拒否する", async () => {
    const root = await mkdtemp(join(tmpdir(), "poker-banana-content-image-"));
    temporaryRoots.push(root);

    await expect(
      saveLocalContentImage("content/admin-1/../../outside.png", Buffer.from("x"), root),
    ).rejects.toThrow("Invalid local content image key");
  });
});
