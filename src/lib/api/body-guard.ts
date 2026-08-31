export const MAX_UPLOAD_BODY_BYTES = 12 * 1024 * 1024
export const UPLOAD_BODY_TOO_LARGE_MESSAGE =
  "アップロードは12MB以下にしてください"

const INVALID_CONTENT_LENGTH_MESSAGE = "Content-Lengthが正しくありません"
const INVALID_MULTIPART_MESSAGE = "アップロード内容が正しくありません"

export class UploadRequestError extends Error {
  constructor(
    readonly status: 400 | 413,
    message: string,
  ) {
    super(message)
    this.name = "UploadRequestError"
  }
}

async function cancelBody(request: Request): Promise<void> {
  try {
    await request.body?.cancel()
  } catch {
    // The response status is more useful than a transport-specific cancel error.
  }
}

function parseContentLength(value: string | null): number | null {
  if (value === null) return null
  if (!/^(0|[1-9]\d*)$/.test(value)) {
    throw new UploadRequestError(400, INVALID_CONTENT_LENGTH_MESSAGE)
  }

  const length = Number(value)
  if (!Number.isSafeInteger(length)) {
    throw new UploadRequestError(400, INVALID_CONTENT_LENGTH_MESSAGE)
  }
  return length
}

async function readBody(request: Request): Promise<Uint8Array<ArrayBuffer>> {
  if (!request.body) return new Uint8Array()

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue

      total += value.byteLength
      if (total > MAX_UPLOAD_BODY_BYTES) {
        try {
          await reader.cancel()
        } catch {
          // The upload is rejected even if the transport cannot be cancelled.
        }
        throw new UploadRequestError(413, UPLOAD_BODY_TOO_LARGE_MESSAGE)
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  const body = new Uint8Array(new ArrayBuffer(total))
  let offset = 0
  for (const chunk of chunks) {
    body.set(chunk, offset)
    offset += chunk.byteLength
  }
  return body
}

export async function readBoundedRequest(request: Request): Promise<Request> {
  let declaredLength: number | null
  try {
    declaredLength = parseContentLength(request.headers.get("content-length"))
  } catch (error) {
    await cancelBody(request)
    throw error
  }

  if (declaredLength !== null && declaredLength > MAX_UPLOAD_BODY_BYTES) {
    await cancelBody(request)
    throw new UploadRequestError(413, UPLOAD_BODY_TOO_LARGE_MESSAGE)
  }

  const body = await readBody(request)
  const canHaveBody = request.method !== "GET" && request.method !== "HEAD"
  return new Request(request.url, {
    method: request.method,
    headers: request.headers,
    body: canHaveBody ? body.buffer : undefined,
    signal: request.signal,
  })
}

export async function readMultipartFormData(request: Request): Promise<FormData> {
  try {
    const bounded = await readBoundedRequest(request)
    return await bounded.formData()
  } catch (error) {
    if (error instanceof UploadRequestError) throw error
    throw new UploadRequestError(400, INVALID_MULTIPART_MESSAGE)
  }
}
