import sharp from "sharp"
import { MAX_UPLOAD_BODY_BYTES } from "@/lib/api/body-guard"
import {
  contentTypeForImageFormat,
  detectImageFormat,
  extensionForImageFormat,
  type ImageFormat,
} from "@/lib/storage/file-extensions"

export const MAX_IMAGE_FILE_BYTES = 10 * 1024 * 1024
export const MAX_IMAGE_PIXELS = 20_000_000

const INVALID_IMAGE_MESSAGE = "有効なJPEG・PNG・WebP画像を選択してください"
const IMAGE_TOO_LARGE_MESSAGE = "画像ファイルは10MB以下にしてください"
const TOO_MANY_IMAGES_MESSAGE = "ファイル数が上限を超えています"
const IMAGE_AGGREGATE_TOO_LARGE_MESSAGE =
  "画像ファイルの合計は12MB以下にしてください"

export class ImageNormalizationError extends Error {
  constructor(
    readonly status: 400 | 413,
    message: string,
  ) {
    super(message)
    this.name = "ImageNormalizationError"
  }
}

export type NormalizedImage = {
  buffer: Buffer
  contentType: string
  extension: "jpg" | "png" | "webp"
}

type SharpImage = ReturnType<typeof sharp>

export function assertImageUploadLimits(
  formData: FormData,
  maxFiles: number,
): void {
  const files = Array.from(formData.values()).filter(
    (value): value is File => value instanceof File,
  )
  if (files.length > maxFiles) {
    throw new ImageNormalizationError(413, TOO_MANY_IMAGES_MESSAGE)
  }

  let total = 0
  for (const file of files) {
    if (file.size > MAX_IMAGE_FILE_BYTES) {
      throw new ImageNormalizationError(413, IMAGE_TOO_LARGE_MESSAGE)
    }
    total += file.size
    if (total > MAX_UPLOAD_BODY_BYTES) {
      throw new ImageNormalizationError(413, IMAGE_AGGREGATE_TOO_LARGE_MESSAGE)
    }
  }
}

function encodeImage(image: SharpImage, format: ImageFormat): SharpImage {
  if (format === "jpeg") return image.jpeg({ quality: 85, mozjpeg: true })
  if (format === "png") return image.png({ compressionLevel: 9 })
  return image.webp({ quality: 85 })
}

export async function normalizeImageFile(file: File): Promise<NormalizedImage> {
  if (file.size > MAX_IMAGE_FILE_BYTES) {
    throw new ImageNormalizationError(413, IMAGE_TOO_LARGE_MESSAGE)
  }
  if (file.size === 0) {
    throw new ImageNormalizationError(400, INVALID_IMAGE_MESSAGE)
  }

  const input = Buffer.from(await file.arrayBuffer())
  const format = detectImageFormat(input)
  if (!format) {
    throw new ImageNormalizationError(400, INVALID_IMAGE_MESSAGE)
  }

  try {
    const image = sharp(input, {
      failOn: "error",
      limitInputPixels: MAX_IMAGE_PIXELS,
      sequentialRead: true,
    })
    const metadata = await image.metadata()
    if (
      metadata.format !== format ||
      !metadata.width ||
      !metadata.height ||
      (metadata.pages ?? 1) !== 1
    ) {
      throw new ImageNormalizationError(400, INVALID_IMAGE_MESSAGE)
    }

    const buffer = await encodeImage(image.rotate(), format).toBuffer()
    if (buffer.byteLength > MAX_IMAGE_FILE_BYTES) {
      throw new ImageNormalizationError(413, IMAGE_TOO_LARGE_MESSAGE)
    }

    return {
      buffer,
      extension: extensionForImageFormat(format),
      contentType: contentTypeForImageFormat(format),
    }
  } catch (error) {
    if (error instanceof ImageNormalizationError) throw error
    throw new ImageNormalizationError(400, INVALID_IMAGE_MESSAGE)
  }
}
