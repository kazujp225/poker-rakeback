export const PROMO_APPROVAL_COMMUNICATION_ERROR =
  "通信に失敗しました。もう一度お試しください。"

const PROMO_APPROVAL_RELOAD_ERROR =
  "承認は完了しましたが、一覧の再読み込みに失敗しました。"

const PROMO_REJECTION_RELOAD_ERROR =
  "却下は完了しましたが、一覧の再読み込みに失敗しました。"

type ApprovalResponse = {
  ok: boolean
  json: () => Promise<unknown>
}

type ApprovalOptions = {
  request: (applicationId: string) => Promise<ApprovalResponse>
  refresh: () => Promise<void> | void
  notify: (message: string, tone: "success" | "danger") => void
  onInFlightChange: (applicationId: string, inFlight: boolean) => void
}

type ApprovalResult = "success" | "failure" | "ignored"

export async function handleSuccessfulPromoRejection(options: {
  refresh: () => Promise<void> | void
  notify: (message: string, tone: "info" | "warning") => void
}): Promise<void> {
  try {
    options.notify("申込を却下しました", "info")
  } catch {
    // 通知側の例外を未処理 rejection にしない。
  }

  try {
    await options.refresh()
  } catch {
    try {
      options.notify(PROMO_REJECTION_RELOAD_ERROR, "warning")
    } catch {
      // 通知側の例外を未処理 rejection にしない。
    }
  }
}

function errorMessage(payload: unknown): string | null {
  if (
    typeof payload === "object" &&
    payload !== null &&
    "error" in payload &&
    typeof payload.error === "string" &&
    payload.error.length > 0
  ) {
    return payload.error
  }
  return null
}

export function createPromoApprovalSingleFlight(options: ApprovalOptions) {
  const inFlight = new Set<string>()

  const notify = (message: string, tone: "success" | "danger") => {
    try {
      options.notify(message, tone)
    } catch {
      // 通知側の例外で承認フローを未処理 rejection にしない。
    }
  }

  async function approve(applicationId: string): Promise<ApprovalResult> {
    if (inFlight.has(applicationId)) return "ignored"

    inFlight.add(applicationId)
    try {
      options.onInFlightChange(applicationId, true)
      const response = await options.request(applicationId)
      const payload = await response.json()
      const safeError = errorMessage(payload)

      if (!response.ok || safeError) {
        notify(safeError ?? PROMO_APPROVAL_COMMUNICATION_ERROR, "danger")
        return "failure"
      }

      notify("プロモ申込を承認しました", "success")
      try {
        await options.refresh()
      } catch {
        notify(PROMO_APPROVAL_RELOAD_ERROR, "danger")
      }
      return "success"
    } catch {
      notify(PROMO_APPROVAL_COMMUNICATION_ERROR, "danger")
      return "failure"
    } finally {
      inFlight.delete(applicationId)
      try {
        options.onInFlightChange(applicationId, false)
      } catch {
        // 状態通知側の例外でも再試行可能な内部状態を維持する。
      }
    }
  }

  return {
    approve,
    isInFlight: (applicationId: string) => inFlight.has(applicationId),
  }
}
