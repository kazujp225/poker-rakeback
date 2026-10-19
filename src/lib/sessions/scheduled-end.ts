import { MAX_SESSION_MINUTES } from "./session-span"
import { localParts } from "@/lib/time/zoned-date"

export const SCHEDULED_END_EVENT = "scheduled_end"

/** The schedule is persisted as an event, independently of the player's browser. */
export function scheduledEnd(events: readonly { eventType: string; occurredAt: Date | string }[]): Date | null {
  const dates = events.filter(event => event.eventType === SCHEDULED_END_EVENT)
    .map(event => new Date(event.occurredAt)).filter(date => Number.isFinite(date.getTime()))
  return dates.length ? new Date(Math.min(...dates.map(date => date.getTime()))) : null
}

export function boundedEndTime(events: readonly { eventType: string; occurredAt: Date | string }[], now: Date): Date {
  const deadline = scheduledEnd(events)
  return deadline && deadline < now ? deadline : now
}

export function validateScheduledEnd(end: Date, start: Date, now: Date): string | null {
  if (!Number.isFinite(end.getTime())) return "終了予定時刻を入力してください"
  if (end <= now || end <= start) return "終了予定時刻は現在時刻より後にしてください"
  if (end.getTime() - start.getTime() > MAX_SESSION_MINUTES * 60_000) return "終了予定時刻は開始から24時間以内にしてください"
  return null
}

/** Interpret a datetime-local value in the store's timezone, not the device's. */
export function parseStoreEndTime(value: string, timezone: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value)
  if (!match) return null
  const [, year, month, day, hour, minute] = match.map(Number)
  const desired = Date.UTC(year, month - 1, day, hour, minute)
  let candidate = desired
  for (let i = 0; i < 3; i++) {
    const parts = localParts(candidate, timezone)
    candidate += desired - Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second)
  }
  const parts = localParts(candidate, timezone)
  if (parts.year !== year || parts.month !== month || parts.day !== day || parts.hour !== hour || parts.minute !== minute) return null
  return new Date(candidate)
}
