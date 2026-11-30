import type { Area, Role } from "@/lib/estimate-totals"

export const MAX_STAFFING_LABEL_LENGTH = 40

/**
 * Staffing labels are estimate-owned metadata, not rate-card role data. Keep them
 * compact and stable so legacy or hand-edited payloads cannot create unbounded pills.
 */
export function normalizeStaffingLabel(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined
  const label = value.replace(/\s+/g, " ").trim().slice(0, MAX_STAFFING_LABEL_LENGTH).trim()
  return label || undefined
}

export function canonicalStaffingLabel(value: unknown, existingLabels: string[]): string | undefined {
  const label = normalizeStaffingLabel(value)
  if (!label) return undefined
  return existingLabels.find((candidate) => candidate.toLowerCase() === label.toLowerCase()) ?? label
}

/** Existing labels in first-use order make applying the same subgroup to more rows quick. */
export function staffingLabelOptions(areas: Pick<Area, "positions">[]): string[] {
  const labels: string[] = []
  const seen = new Set<string>()

  for (const area of areas) {
    for (const role of area.positions) {
      const label = normalizeStaffingLabel(role.staffingLabel)
      const key = label?.toLowerCase()
      if (!label || !key || seen.has(key)) continue
      seen.add(key)
      labels.push(label)
    }
  }

  return labels
}

/**
 * Role rows on a saved estimate carry the rates they were captured with. Loading an
 * estimate must never re-price those rows against a rate card — that is what makes
 * `estimates.pricing_snapshot` meaningful (see docs/rate-card-lifecycle.md). Re-rating
 * is an explicit user action (`Refresh rates`, market switch), never a side effect of
 * hydrating from storage.
 */

function finiteRate(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined
}

function safeCategory(value: unknown, fallback: string | undefined) {
  return typeof value === "string" && value.trim() ? value : fallback ?? "Onsite Day Rates"
}

/**
 * Current name for a role: its own if the library knows it, else the legacy alias when
 * that alias resolves, else the captured name unchanged. Unknown titles are kept, not
 * coerced onto some default role.
 */
export function resolveRoleName(name: string, roleLibrary: Role[], legacyNames: Record<string, string> = {}) {
  if (roleLibrary.some((candidate) => candidate.name === name)) return name
  const mapped = legacyNames[name]
  return mapped && roleLibrary.some((candidate) => candidate.name === mapped) ? mapped : name
}

/**
 * Normalize a stored role row for load: migrate legacy names and repair a missing rate
 * from the library, but keep every captured rate (`rate`, `trRate`, `osRate`) intact.
 */
export function preserveCapturedRole(role: Role, roleLibrary: Role[], legacyNames: Record<string, string> = {}): Role {
  const name = resolveRoleName(role.name, roleLibrary, legacyNames)
  const libraryRole = roleLibrary.find((candidate) => candidate.name === name)

  const next: Role = {
    id: role.id,
    name,
    category: safeCategory(role.category, libraryRole?.category),
    // Only a row that never stored a usable rate falls back to the library.
    rate: finiteRate(role.rate) ?? libraryRole?.rate ?? 0,
  }

  const trRate = finiteRate(role.trRate)
  const osRate = finiteRate(role.osRate)
  const staffingLabel = normalizeStaffingLabel(role.staffingLabel)
  if (trRate !== undefined) next.trRate = trRate
  if (osRate !== undefined) next.osRate = osRate
  if (staffingLabel) next.staffingLabel = staffingLabel

  return next
}

/**
 * Re-price a role row against a rate card. Only for explicit user actions. A row whose
 * title the card doesn't carry keeps its captured rate rather than being silently
 * repriced onto an unrelated role.
 */
export function reRateRoleToLibrary(role: Role, roleLibrary: Role[], legacyNames: Record<string, string> = {}): Role {
  const name = resolveRoleName(role.name, roleLibrary, legacyNames)
  const libraryRole = roleLibrary.find((candidate) => candidate.name === name)
  if (!libraryRole) return preserveCapturedRole(role, roleLibrary, legacyNames)
  const staffingLabel = normalizeStaffingLabel(role.staffingLabel)
  return {
    ...libraryRole,
    id: role.id,
    ...(staffingLabel ? { staffingLabel } : {}),
  }
}

/** True when the card prices this row differently than it was captured. */
export function roleRateDiffersFromLibrary(role: Role, roleLibrary: Role[], legacyNames: Record<string, string> = {}) {
  const next = reRateRoleToLibrary(role, roleLibrary, legacyNames)
  return next.rate !== role.rate || next.trRate !== role.trRate || next.osRate !== role.osRate
}
