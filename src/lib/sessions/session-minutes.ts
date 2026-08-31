export type SessionTimelineEvent = {
  eventType: string
  occurredAt: Date
}

export function calculateSessionMinutes(
  events: SessionTimelineEvent[],
  endTime: Date,
): { totalPlayMinutes: number; totalBreakMinutes: number } {
  // 区間ごとに0でクランプし、イベントの逆行や不正な endTime が
  // 負の稼働分数として台帳へ流れ込むのを防ぐ。
  const span = (from: Date, to: Date) => Math.max(0, to.getTime() - from.getTime())
  let totalPlayMs = 0
  let totalBreakMs = 0
  let lastPlayStart: Date | null = null
  let lastBreakStart: Date | null = null

  for (const event of events) {
    const t = new Date(event.occurredAt)
    switch (event.eventType) {
      case "start":
      case "resume":
        if (lastBreakStart) {
          totalBreakMs += span(lastBreakStart, t)
          lastBreakStart = null
        }
        lastPlayStart = t
        break
      case "break":
        if (lastPlayStart) {
          totalPlayMs += span(lastPlayStart, t)
          lastPlayStart = null
        }
        lastBreakStart = t
        break
      case "end":
      case "force_end":
        if (lastPlayStart) {
          totalPlayMs += span(lastPlayStart, t)
          lastPlayStart = null
        }
        if (lastBreakStart) {
          totalBreakMs += span(lastBreakStart, t)
          lastBreakStart = null
        }
        break
    }
  }

  if (lastPlayStart) {
    totalPlayMs += span(lastPlayStart, endTime)
  }
  if (lastBreakStart) {
    totalBreakMs += span(lastBreakStart, endTime)
  }

  return {
    totalPlayMinutes: Math.max(0, Math.floor(totalPlayMs / 60000)),
    totalBreakMinutes: Math.max(0, Math.floor(totalBreakMs / 60000)),
  }
}
