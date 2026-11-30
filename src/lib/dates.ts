const DAY_MS = 86_400_000
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

export const MAX_EVENT_DAYS = 365

export type DateColumn = {
  iso: string
  dow: string
  monthDay: string
  longLabel: string
  isWeekend: boolean
}

function atUTC(iso: string) {
  return new Date(`${iso}T00:00:00.000Z`)
}

export function isValidISODate(iso: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false
  const date = atUTC(iso)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso
}

/**
 * A date a person could plausibly be running an event on.
 *
 * `isValidISODate` is not enough on its own for input handlers. A native `<input type="date">`
 * emits every intermediate value as the year is typed, so 2026 -> 2027 passes through 0002, 0020
 * and 0202 — all well-formed ISO dates. Acting on those is destructive: the staffing remap drops
 * every code outside the resulting ancient range, and the corrected value that arrives a keystroke
 * later has nothing left to restore.
 */
export function isPlausibleEventDate(iso: string) {
  if (!isValidISODate(iso)) return false
  const year = Number.parseInt(iso.slice(0, 4), 10)
  return year >= 2000 && year <= 2100
}

export function addDaysISO(startISO: string, days: number) {
  return new Date(atUTC(startISO).getTime() + days * DAY_MS).toISOString().slice(0, 10)
}

export function daysBetweenInclusive(startISO: string, endISO: string) {
  const diff = Math.round((atUTC(endISO).getTime() - atUTC(startISO).getTime()) / DAY_MS)
  return diff < 0 ? 0 : diff + 1
}

export function normalizeDateRange(startISO: string, endISO: string, maxDays = MAX_EVENT_DAYS) {
  const fallbackStart = isValidISODate(startISO) ? startISO : "2026-07-06"
  let nextEnd = isValidISODate(endISO) ? endISO : fallbackStart
  let clamped = false

  if (nextEnd < fallbackStart) {
    nextEnd = fallbackStart
    clamped = true
  }

  const maxEnd = addDaysISO(fallbackStart, Math.max(0, maxDays - 1))
  if (nextEnd > maxEnd) {
    nextEnd = maxEnd
    clamped = true
  }

  return {
    startDate: fallbackStart,
    endDate: nextEnd,
    numDays: daysBetweenInclusive(fallbackStart, nextEnd),
    clamped,
  }
}

export function buildDateColumns(startISO: string, endISO: string): DateColumn[] {
  const range = normalizeDateRange(startISO, endISO)
  return Array.from({ length: range.numDays }, (_, index) => {
    const iso = addDaysISO(range.startDate, index)
    const date = atUTC(iso)
    const weekday = date.getUTCDay()
    const month = date.getUTCMonth() + 1
    const day = date.getUTCDate()
    return {
      iso,
      dow: WEEKDAYS[weekday],
      monthDay: `${month}/${day}`,
      longLabel: `${WEEKDAYS[weekday]} ${month}/${day}`,
      isWeekend: weekday === 0 || weekday === 6,
    }
  })
}

export function formatDateRange(startISO: string, endISO: string) {
  const range = normalizeDateRange(startISO, endISO)
  const start = atUTC(range.startDate)
  const end = atUTC(range.endDate)
  const formatter = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  })
  return `${formatter.format(start)} - ${formatter.format(end)}, ${end.getUTCFullYear()}`
}
