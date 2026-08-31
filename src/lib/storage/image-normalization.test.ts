import sharp from "sharp"
import { describe, expect, test } from "vitest"
import {
  assertImageUploadLimits,
  MAX_IMAGE_FILE_BYTES,
  MAX_IMAGE_PIXELS,
  normalizeImageFile,
} from "@/lib/storage/image-normalization"

async function imageFile(
  format: "jpeg" | "png" | "webp",
  name: string,
  declaredType: string,
): Promise<File> {
  const pipeline = sharp({
    create: {
      width: 3,
      height: 2,
      channels: 3,
      background: { r: 24, g: 80, b: 160 },
    },
  })
  const buffer = await pipeline.toFormat(format).toBuffer()
  return new File([Uint8Array.from(buffer)], name, { type: declaredType })
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

async function pngWithDimensions(width: number, height: number): Promise<Uint8Array> {
  const source = new Uint8Array(
    await sharp({
      create: {
        width: 1,
        height: 1,
        channels: 3,
        background: { r: 0, g: 0, b: 0 },
      },
    }).png().toBuffer(),
  )
  const view = new DataView(source.buffer, source.byteOffset, source.byteLength)
  view.setUint32(16, width)
  view.setUint32(20, height)
  view.setUint32(29, crc32(source.subarray(12, 29)))
  return source
}

describe("safe image normalization", () => {
  test("許可file数を超えるFormDataを413で拒否する", () => {
    const form = new FormData()
    form.set("one", new File([new Uint8Array([1])], "one.png"))
    form.set("two", new File([new Uint8Array([1])], "two.png"))

    expect(() => assertImageUploadLimits(form, 1)).toThrow(
      expect.objectContaining({ status: 413 }),
    )
  })

  test("file payload合計が12MiBを超えたら413で拒否する", () => {
    const form = new FormData()
    form.set("one", new File([new Uint8Array(6 * 1024 * 1024)], "one.png"))
    form.set(
      "two",
      new File([new Uint8Array(6 * 1024 * 1024 + 1)], "two.png"),
    )

    expect(() => assertImageUploadLimits(form, 2)).toThrow(
      expect.objectContaining({ status: 413 }),
    )
  })

  test.each([
    ["jpeg", "passport.php", "text/x-php", "jpg", "image/jpeg"],
    ["png", "a.jpg%00.html", "image/jpeg", "png", "image/png"],
    ["webp", "../../x.jpg", "application/octet-stream", "webp", "image/webp"],
  ] as const)(
    "filename/MIMEではなくdecoded %sから出力を決める",
    async (format, name, declaredType, extension, contentType) => {
      const normalized = await normalizeImageFile(
        await imageFile(format, name, declaredType),
      )

      expect(normalized.extension).toBe(extension)
      expect(normalized.contentType).toBe(contentType)
      expect(normalized.buffer.byteLength).toBeLessThanOrEqual(MAX_IMAGE_FILE_BYTES)
      const metadata = await sharp(normalized.buffer).metadata()
      expect(metadata.format).toBe(format)
      expect(metadata.exif).toBeUndefined()
    },
  )

  test("EXIF orientationを適用してから再encodeする", async () => {
    const oriented = await sharp({
      create: {
        width: 2,
        height: 3,
        channels: 3,
        background: { r: 10, g: 20, b: 30 },
      },
    })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer()

    const normalized = await normalizeImageFile(
      new File([Uint8Array.from(oriented)], "rotated.jpg", { type: "image/jpeg" }),
    )
    const metadata = await sharp(normalized.buffer).metadata()

    expect(metadata.width).toBe(3)
    expect(metadata.height).toBe(2)
    expect(metadata.orientation).toBeUndefined()
  })

  test.each([
    new File([new TextEncoder().encode("<?php echo 'x'; ?>")], "passport.jpg", {
      type: "image/jpeg",
    }),
    new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], "truncated.jpg", {
      type: "image/jpeg",
    }),
  ])("PHP偽装またはdecode failureを400で拒否する", async (file) => {
    await expect(normalizeImageFile(file)).rejects.toMatchObject({ status: 400 })
  })

  test("valid画像末尾のpolyglot payloadを再encodeで除去する", async () => {
    const source = await sharp({
      create: {
        width: 2,
        height: 2,
        channels: 3,
        background: { r: 1, g: 2, b: 3 },
      },
    })
      .png()
      .toBuffer()
    const marker = new TextEncoder().encode("<?php echo 'polyglot'; ?>")
    const polyglot = new Uint8Array(source.byteLength + marker.byteLength)
    polyglot.set(source)
    polyglot.set(marker, source.byteLength)

    const normalized = await normalizeImageFile(
      new File([polyglot], "polyglot.php", { type: "image/png" }),
    )

    expect(normalized.buffer.includes(Buffer.from(marker))).toBe(false)
    await expect(sharp(normalized.buffer).metadata()).resolves.toMatchObject({
      format: "png",
    })
  })

  test("2-frame animated WebPを400で拒否する", async () => {
    const first = await sharp({
      create: {
        width: 2,
        height: 2,
        channels: 3,
        background: { r: 255, g: 0, b: 0 },
      },
    })
      .png()
      .toBuffer()
    const second = await sharp({
      create: {
        width: 2,
        height: 2,
        channels: 3,
        background: { r: 0, g: 0, b: 255 },
      },
    })
      .png()
      .toBuffer()
    const animated = await sharp([first, second], {
      join: { animated: true },
    })
      .webp({ loop: 0, delay: [100, 100] })
      .toBuffer()

    await expect(sharp(animated).metadata()).resolves.toMatchObject({ pages: 2 })
    await expect(
      normalizeImageFile(
        new File([Uint8Array.from(animated)], "animated.webp", {
          type: "image/webp",
        }),
      ),
    ).rejects.toMatchObject({ status: 400 })
  })

  test("10MiBを1byteでも超えるfileを413で拒否する", async () => {
    const file = new File(
      [new Uint8Array(MAX_IMAGE_FILE_BYTES + 1)],
      "oversized.png",
      { type: "image/png" },
    )

    await expect(normalizeImageFile(file)).rejects.toMatchObject({ status: 413 })
  })

  test("pixel上限を超える画像headerをdecode前に拒否する", async () => {
    const width = Math.floor(Math.sqrt(MAX_IMAGE_PIXELS)) + 1
    const height = width
    const bomb = await pngWithDimensions(width, height)

    await expect(
      normalizeImageFile(
        new File([Uint8Array.from(bomb)], "bomb.png", { type: "image/png" }),
      ),
    ).rejects.toMatchObject({ status: 400 })
  })
})
