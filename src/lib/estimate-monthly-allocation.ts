import type { WorkspaceDraft } from "@/components/workspace/workspace-foundation"
import { addDaysISO, isValidISODate } from "@/lib/dates"
import {
  roleRateForCode,
  roundCurrency,
  type EstimateTotals,
  type WorkCode,
} from "@/lib/estimate-totals"
import type { AdminMonthlyValueAllocation } from "@/lib/admin-estimate-overview"

const UNDATED_MONTH = "undated"

/**
 * Distributes one estimate across calendar months without changing its total.
 *
 * Staff labor follows the exact TR/OS assignment date. Undated area charges
 * land in the area's first on-site month, while reconciliation lands in its
 * last on-site month. Global tax adjustments are allocated proportionally and
 * a final cent reconciliation protects the estimate total.
 */
export function buildEstimateMonthlyValueAllocations(
  draft: WorkspaceDraft,
  totals: EstimateTotals,
  targetTotal = totals.eventTotal
): AdminMonthlyValueAllocation[] {
  const amounts = new Map<string, number>()
  const fallbackMonth = monthKey(draft.startDate)
  const areaAnchors = new Map<string, { first: string; last: string }>()
  let allocatedAreaTotal = 0

  for (const areaTotal of totals.areas) {
    const area = areaTotal.area
    const areaCodes = draft.codes[area.id] ?? {}
    const anchors = areaMonthAnchors(draft.startDate, area.positions.length, areaCodes)
    areaAnchors.set(area.id, anchors)

    for (let rowIndex = 0; rowIndex < area.positions.length; rowIndex += 1) {
      const role = area.positions[rowIndex]
      for (const [key, rawCode] of Object.entries(areaCodes)) {
        const parsed = parseCodeKey(key)
        if (!parsed || parsed.rowIndex !== rowIndex || !isWorkCode(rawCode)) continue
        addAmount(amounts, monthKey(addDaysISO(draft.startDate, parsed.dayIndex)), roleRateForCode(role, rawCode))
      }
    }

    addAmount(
      amounts,
      anchors.first,
      areaTotal.projectMgmt
        + areaTotal.inventory
        + areaTotal.preEventConfig
        + areaTotal.expense.total
        + areaTotal.equipment
        + areaTotal.miscellaneousTotal
        + areaTotal.tax.total
        - areaTotal.eventDiscount
    )
    addAmount(amounts, anchors.last, areaTotal.postEventRecon)
    allocatedAreaTotal = roundCurrency(allocatedAreaTotal + areaTotal.eventTotal)
  }

  // Global shipping tax and its discount are not allocated to individual area
  // totals. Put that net adjustment into the first on-site month of the areas
  // carrying the shipping charge.
  const globalAdjustment = roundCurrency(totals.discountedProjectTotal - allocatedAreaTotal)
  if (Math.abs(globalAdjustment) >= 0.005) {
    const shippingWeights = totals.areas.map((area) => ({
      key: areaAnchors.get(area.areaId)?.first ?? fallbackMonth,
      weight: Math.max(0, area.shipping),
    }))
    allocateAmount(amounts, globalAdjustment, shippingWeights, fallbackMonth)
  }

  if (Math.abs(totals.overallProjectTax) >= 0.005) {
    allocateAmount(
      amounts,
      totals.overallProjectTax,
      [...amounts.entries()].map(([key, amount]) => ({ key, weight: Math.max(0, amount) })),
      fallbackMonth
    )
  }

  const expectedTotal = roundCurrency(targetTotal)
  const currentTotal = sumAmounts(amounts)
  addAmount(amounts, fallbackMonth, roundCurrency(expectedTotal - currentTotal))

  return [...amounts.entries()]
    .map(([month, amount]) => ({ monthKey: month, amount: roundCurrency(amount) }))
    .filter((entry) => Math.abs(entry.amount) >= 0.005)
    .sort((left, right) => left.monthKey.localeCompare(right.monthKey))
}

function areaMonthAnchors(
  startDate: string,
  positionCount: number,
  areaCodes: Record<string, WorkCode>
) {
  const onsiteDays: number[] = []
  const staffedDays: number[] = []

  for (let rowIndex = 0; rowIndex < positionCount; rowIndex += 1) {
    for (const [key, code] of Object.entries(areaCodes)) {
      const parsed = parseCodeKey(key)
      if (!parsed || parsed.rowIndex !== rowIndex || !isWorkCode(code)) continue
      staffedDays.push(parsed.dayIndex)
      if (code === "OS") onsiteDays.push(parsed.dayIndex)
    }
  }

  const anchorDays = onsiteDays.length ? onsiteDays : staffedDays
  if (!anchorDays.length) {
    const fallback = monthKey(startDate)
    return { first: fallback, last: fallback }
  }

  return {
    first: monthKey(addDaysISO(startDate, Math.min(...anchorDays))),
    last: monthKey(addDaysISO(startDate, Math.max(...anchorDays))),
  }
}

function allocateAmount(
  amounts: Map<string, number>,
  total: number,
  candidates: Array<{ key: string; weight: number }>,
  fallbackMonth: string
) {
  const weightsByMonth = new Map<string, number>()
  for (const candidate of candidates) {
    if (!Number.isFinite(candidate.weight) || candidate.weight <= 0) continue
    weightsByMonth.set(candidate.key, (weightsByMonth.get(candidate.key) ?? 0) + candidate.weight)
  }

  const weighted = [...weightsByMonth.entries()]
  const weightTotal = weighted.reduce((sum, [, weight]) => sum + weight, 0)
  if (!weightTotal) {
    addAmount(amounts, fallbackMonth, total)
    return
  }

  let allocated = 0
  weighted.forEach(([key, weight], index) => {
    const share = index === weighted.length - 1
      ? roundCurrency(total - allocated)
      : roundCurrency(total * (weight / weightTotal))
    addAmount(amounts, key, share)
    allocated = roundCurrency(allocated + share)
  })
}

function addAmount(amounts: Map<string, number>, key: string, amount: number) {
  if (!Number.isFinite(amount) || Math.abs(amount) < 0.005) return
  amounts.set(key, roundCurrency((amounts.get(key) ?? 0) + amount))
}

function sumAmounts(amounts: Map<string, number>) {
  return roundCurrency([...amounts.values()].reduce((sum, amount) => sum + amount, 0))
}

function monthKey(value: string) {
  return isValidISODate(value) ? value.slice(0, 7) : UNDATED_MONTH
}

function parseCodeKey(value: string) {
  const match = /^(\d+)_(\d+)$/.exec(value)
  if (!match) return null
  return { rowIndex: Number(match[1]), dayIndex: Number(match[2]) }
}

function isWorkCode(value: unknown): value is WorkCode {
  return value === "TR" || value === "OS"
}
