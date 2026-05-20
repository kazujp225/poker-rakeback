const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export function validateImageFile(
  file: File
): { valid: true } | { valid: false; message: string } {
  if (file.size > MAX_FILE_SIZE) {
    return { valid: false, message: "ファイルは10MB以下にしてください" };
  }
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return { valid: false, message: "JPEG / PNG / WebP のみ対応しています" };
  }
  return { valid: true };
}
