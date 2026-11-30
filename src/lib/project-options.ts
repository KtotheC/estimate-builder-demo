export type ProjectStatus = "active" | "archived"

export type ProjectFields = {
  projectName: string
  projectId: string
  projectLocation: string
  startDate: string
  endDate: string
  customerId: string
  market: string
  clientVendorId: string
  clientPoNumber: string
}

export type CustomerIdentity = {
  id: string
  name: string
}

const PROJECT_KEY_EMPTY = "untitled"

export function optionLabelForIndex(index: number) {
  const normalized = Math.max(0, Math.floor(index))
  let value = normalized
  let label = ""

  do {
    label = String.fromCharCode(65 + (value % 26)) + label
    value = Math.floor(value / 26) - 1
  } while (value >= 0)

  return `Option ${label}`
}

export function projectRecordIdForDraft(draft: Pick<ProjectFields, "customerId" | "projectId" | "projectName" | "startDate" | "endDate">) {
  const key = [
    draft.customerId,
    draft.projectId,
    draft.projectName,
    draft.startDate,
    draft.endDate,
  ]
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean)
    .join("|") || PROJECT_KEY_EMPTY

  return `project-${stableHash(key)}`
}

export function projectFieldsFromDraft(draft: ProjectFields): ProjectFields {
  return {
    projectName: draft.projectName,
    projectId: draft.projectId,
    projectLocation: draft.projectLocation,
    startDate: draft.startDate,
    endDate: draft.endDate,
    customerId: draft.customerId,
    market: draft.market,
    clientVendorId: draft.clientVendorId,
    clientPoNumber: draft.clientPoNumber,
  }
}

/**
 * Fields that move money: they change the day count (and so trim coded staffing days),
 * the planning rates, or the currency. A locked option must never inherit these from a
 * sibling — that is what its lock protects.
 */
export const PRICING_PROJECT_FIELDS = ["startDate", "endDate", "customerId", "market"] as const

const PROJECT_FIELD_KEYS = [
  "projectName",
  "projectId",
  "projectLocation",
  "startDate",
  "endDate",
  "customerId",
  "market",
  "clientVendorId",
  "clientPoNumber",
] as const

export type ApplyProjectFieldsOptions = {
  /** Set for a locked/sent option: shared identity still propagates, pricing fields do not. */
  preservePricingFields?: boolean
}

export type DateIndexedCodes<TValue = unknown> = Record<string, Record<string, TValue>>

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const DAY_MS = 86_400_000

function isoDayNumber(value: string) {
  if (!ISO_DATE_PATTERN.test(value)) return null
  const date = new Date(`${value}T00:00:00.000Z`)
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null
  return Math.floor(date.getTime() / DAY_MS)
}

/**
 * Staffing cells are stored as `row_dayIndex`. When the event start changes, keeping
 * the same index moves the assignment to a different calendar date. Translate every
 * cell through its original ISO date so assignments stay put, dropping only dates that
 * no longer fit inside the new event window.
 */
export function remapStaffingCodesForDateRange<TValue>(
  codes: DateIndexedCodes<TValue>,
  previousStartDate: string,
  nextStartDate: string,
  nextEndDate: string
): DateIndexedCodes<TValue> {
  const previousStartDay = isoDayNumber(previousStartDate)
  const nextStartDay = isoDayNumber(nextStartDate)
  const nextEndDay = isoDayNumber(nextEndDate)
  if (previousStartDay === null || nextStartDay === null || nextEndDay === null || nextEndDay < nextStartDay) {
    return {}
  }

  return Object.fromEntries(
    Object.entries(codes).map(([areaId, areaCodes]) => [
      areaId,
      Object.fromEntries(
        Object.entries(areaCodes).flatMap(([key, code]) => {
          const separator = key.lastIndexOf("_")
          if (separator <= 0) return []
          const row = key.slice(0, separator)
          const previousDayIndex = Number.parseInt(key.slice(separator + 1), 10)
          if (!/^\d+$/.test(row) || !Number.isInteger(previousDayIndex) || previousDayIndex < 0) return []

          const calendarDay = previousStartDay + previousDayIndex
          if (calendarDay < nextStartDay || calendarDay > nextEndDay) return []
          return [[`${row}_${calendarDay - nextStartDay}`, code]]
        })
      ),
    ])
  )
}

function dateIndexedCodes(value: unknown): DateIndexedCodes | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  return value as DateIndexedCodes
}

export function applyProjectFieldsToDraft<TDraft extends ProjectFields>(
  draft: TDraft,
  fields: ProjectFields,
  options: ApplyProjectFieldsOptions = {}
): TDraft {
  let next = { ...draft, ...fields }
  if (!options.preservePricingFields) {
    const codes = dateIndexedCodes((draft as TDraft & { codes?: unknown }).codes)
    if (codes && (draft.startDate !== fields.startDate || draft.endDate !== fields.endDate)) {
      next = {
        ...next,
        codes: remapStaffingCodesForDateRange(codes, draft.startDate, fields.startDate, fields.endDate),
      }
    }
    return next
  }

  for (const key of PRICING_PROJECT_FIELDS) {
    next[key] = draft[key]
  }
  return next
}

export function projectFieldsEqual(a: ProjectFields, b: ProjectFields) {
  return PROJECT_FIELD_KEYS.every((key) => a[key] === b[key])
}

export function recordsOutsideProject<T extends { projectRecordId: string }>(records: T[], projectRecordId: string) {
  return records.filter((record) => record.projectRecordId !== projectRecordId)
}

export function isDemoClientCustomer(customer: CustomerIdentity | null | undefined, demoClientCustomerId = "acme-events") {
  if (!customer) return false
  return customer.id === demoClientCustomerId || customer.name.trim().toLowerCase() === "acme events"
}

function stableHash(value: string) {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}
