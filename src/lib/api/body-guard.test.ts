import { describe, expect, test, vi } from "vitest"
import {
  MAX_UPLOAD_BODY_BYTES,
  UPLOAD_BODY_TOO_LARGE_MESSAGE,
  readBoundedRequest,
  readMultipartFormData,
} from "@/lib/api/body-guard"

function streamingRequest(
  chunks: Uint8Array[],
  headers: HeadersInit = {},
  cancel = vi.fn(),
): Request {
  let index = 0
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks[index++]
      if (chunk) controller.enqueue(chunk)
      else controller.close()
    },
    cancel,
  })
  return new Request("https://example.test/api/upload?source=test", {
    method: "POST",
    headers,
    body,
    duplex: "half",
  } as RequestInit & { duplex: "half" })
}

describe("bounded upload request", () => {
  test.each(["-1", "1.5", "abc", "12, 13", "+12"])(
    "不正なContent-Length=%sを400で拒否する",
    async (contentLength) => {
      const request = streamingRequest([new Uint8Array([1])], {
        "content-length": contentLength,
      })

      await expect(readBoundedRequest(request)).rejects.toMatchObject({
        status: 400,
        message: "Content-Lengthが正しくありません",
      })
    },
  )

  test("Content-Lengthが上限超過ならbodyを読まずcancelして413にする", async () => {
    const cancel = vi.fn()
    const request = streamingRequest(
      [new Uint8Array([1])],
      { "content-length": String(MAX_UPLOAD_BODY_BYTES + 1) },
      cancel,
    )

    await expect(readBoundedRequest(request)).rejects.toMatchObject({
      status: 413,
      message: UPLOAD_BODY_TOO_LARGE_MESSAGE,
    })
    expect(cancel).toHaveBeenCalledTimes(1)
  })

  test("Content-Length欠落でも実streamが上限を超えた時点でcancelして413にする", async () => {
    const cancel = vi.fn()
    const request = streamingRequest(
      [
        new Uint8Array(8 * 1024 * 1024),
        new Uint8Array(4 * 1024 * 1024 + 1),
      ],
      {},
      cancel,
    )

    await expect(readBoundedRequest(request)).rejects.toMatchObject({
      status: 413,
      message: UPLOAD_BODY_TOO_LARGE_MESSAGE,
    })
    expect(cancel).toHaveBeenCalledTimes(1)
  })

  test("Content-Length過少申告でも実streamが上限超過ならcancelして413にする", async () => {
    const cancel = vi.fn()
    const request = streamingRequest(
      [
        new Uint8Array(8 * 1024 * 1024),
        new Uint8Array(4 * 1024 * 1024 + 1),
      ],
      { "content-length": "1" },
      cancel,
    )

    await expect(readBoundedRequest(request)).rejects.toMatchObject({
      status: 413,
      message: UPLOAD_BODY_TOO_LARGE_MESSAGE,
    })
    expect(cancel).toHaveBeenCalledTimes(1)
  })

  test("再構成後もmethod・URL・headers・signalとbodyを維持する", async () => {
    const controller = new AbortController()
    const request = new Request("https://example.test/api/upload?source=test", {
      method: "PUT",
      headers: {
        "content-type": "application/octet-stream",
        "x-upload-test": "kept",
      },
      body: new Uint8Array([1, 2, 3]),
      signal: controller.signal,
    })

    const bounded = await readBoundedRequest(request)

    expect(bounded.method).toBe("PUT")
    expect(bounded.url).toBe("https://example.test/api/upload?source=test")
    expect(bounded.headers.get("content-type")).toBe("application/octet-stream")
    expect(bounded.headers.get("x-upload-test")).toBe("kept")
    await expect(bounded.arrayBuffer()).resolves.toEqual(
      new Uint8Array([1, 2, 3]).buffer,
    )
    controller.abort(new Error("caller aborted"))
    expect(bounded.signal.aborted).toBe(true)
    expect(bounded.signal.reason).toMatchObject({ message: "caller aborted" })
  })

  test("Content-Length欠落の正常multipartだけをFormDataへ渡す", async () => {
    const source = new FormData()
    source.set("name", "safe")
    source.set("image", new File([new Uint8Array([1, 2, 3])], "x.bin"))
    const request = new Request("https://example.test/api/upload", {
      method: "POST",
      body: source,
    })
    expect(request.headers.get("content-length")).toBeNull()

    const formData = await readMultipartFormData(request)

    expect(formData.get("name")).toBe("safe")
    expect(formData.get("image")).toBeInstanceOf(File)
  })

  test("multipartとして解析できないbodyを400へ閉じる", async () => {
    const request = new Request("https://example.test/api/upload", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "not multipart",
    })

    await expect(readMultipartFormData(request)).rejects.toMatchObject({
      status: 400,
      message: "アップロード内容が正しくありません",
    })
  })

  test("stream読取失敗の内部詳細を出さず400へ閉じる", async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.error(new Error("socket detail must not escape"))
      },
    })
    const request = new Request("https://example.test/api/upload", {
      method: "POST",
      headers: { "content-type": "multipart/form-data; boundary=test" },
      body,
      duplex: "half",
    } as RequestInit & { duplex: "half" })

    await expect(readMultipartFormData(request)).rejects.toMatchObject({
      status: 400,
      message: "アップロード内容が正しくありません",
    })
  })
})
