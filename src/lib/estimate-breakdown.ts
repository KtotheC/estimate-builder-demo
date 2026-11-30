import { buildClientEstimateSummaryRows } from "@/lib/client-estimate-pdf"
import { ispSupplierTotals, roundCurrency, type EstimateTotals } from "@/lib/estimate-totals"

export type BreakdownTone = "section" | "pre" | "onsite" | "post" | "expense" | "tax" | "vendor" | "miscellaneous" | "event"

export type BreakdownRow = {
  id: string
  label: string
  tone: BreakdownTone
  values?: Record<string, number>
  total?: number
  section?: boolean
}

export type BreakdownAreaColumn = {
  id: string
  name: string
  code: string
}

export type EstimateBreakdownData = {
  areas: BreakdownAreaColumn[]
  rows: BreakdownRow[]
}

const structuralRowIds = new Set([
  "labor-total",
  "expense-total",
  "project-subtotal",
  "event-discount",
  "overall-project-tax",
  "project-total",
])

export function buildEstimateBreakdownData(
  totals: EstimateTotals,
  customerName: string
): EstimateBreakdownData {
  const sourceAreas = totals.areas.map((item) => item.area)
  const areas = sourceAreas.map((area) => ({
    id: area.id,
    name: area.name,
    code: area.code,
  }))
  const valuesFor = (getter: (area: EstimateTotals["areas"][number], index: number) => number) =>
    totals.areas.reduce<Record<string, number>>((values, area, index) => {
      values[area.areaId] = roundCurrency(getter(area, index))
      return values
    }, {})

  const projectMgmtValues = valuesFor((area) => area.projectMgmt)
  const inventoryValues = valuesFor((area) => area.inventory)
  const preEventConfigValues = valuesFor((area) => area.preEventConfig)
  const onsiteSupportValues = valuesFor((area) => area.onsiteSupport)
  const postEventReconValues = valuesFor((area) => area.postEventRecon)
  const laborTotalValues = valuesFor(
    (area) => area.projectMgmt + area.inventory + area.preEventConfig + area.onsiteSupport + area.postEventRecon
  )
  const equipmentValues = valuesFor((area) => area.equipment)
  const shippingValues = valuesFor((area) => area.miscellaneous.shipping)
  const suppliesValues = valuesFor((area) => area.supplies)
  const ispValues = valuesFor((area) => area.miscellaneous.isp)
  const transportValues = valuesFor((area) => area.expense.transport)
  const mealsValues = valuesFor((area) => area.expense.meals)
  const lodgingValues = valuesFor((area) => area.expense.lodging)
  const miscValues = valuesFor((area) => area.expense.misc)
  const expenseValues = valuesFor((area) => area.expense.total)
  const projectSubtotalValues = valuesFor((area) => area.vendorSubtotal + area.miscellaneousTotal)
  const equipmentTaxValues = valuesFor((area) => area.tax.equipmentTax)
  const laborTaxValues = valuesFor((area) => area.tax.laborTax)
  const eventDiscountValues = valuesFor((area) => -area.eventDiscount)
  const eventAreaValues = valuesFor((area) => area.eventTotal)
  const projectSubtotal = roundCurrency(totals.vendorSubtotal + totals.miscellaneousTotal)
  const ispSupplierNames = ispSupplierTotals(sourceAreas)
    .map((item) => item.supplier)
    .filter(Boolean)
  const ispLabel = ispSupplierNames.length ? `ISP Circuits - ${ispSupplierNames.join(", ")}` : "ISP Circuits"
  const adjustmentValues: Record<string, Record<string, number> | undefined> = {
    "labor-tax": laborTaxValues,
    "rental-sales-tax": equipmentTaxValues,
    "event-discount": eventDiscountValues,
  }
  const adjustmentRows: BreakdownRow[] = buildClientEstimateSummaryRows(totals, customerName)
    .filter((row) => row.group === "adjustment")
    .map((row) => ({
      id: row.id,
      label: row.label,
      tone: "tax",
      values: adjustmentValues[row.id],
      total: row.amount,
    }))

  return {
    areas,
    rows: [
      { id: "labor-section", label: "Labor", tone: "section", section: true },
      { id: "project-mgmt", label: "Project Mgmt", tone: "pre", values: projectMgmtValues },
      { id: "inventory", label: "Inventory", tone: "pre", values: inventoryValues },
      { id: "pre-event-config", label: "Pre-Event Config and Pack", tone: "pre", values: preEventConfigValues },
      { id: "onsite-support", label: "On-Site Support", tone: "onsite", values: onsiteSupportValues },
      { id: "post-event-recon", label: "Post-Event Reconciliation/Reporting", tone: "post", values: postEventReconValues },
      { id: "labor-total", label: "Labor Total", tone: "vendor", values: laborTotalValues },
      { id: "equipment-section", label: "Equipment", tone: "section", section: true },
      { id: "equipment", label: "Equipment", tone: "expense", values: equipmentValues },
      { id: "shipping-section", label: "Shipping / Supplies / ISP Circuits", tone: "section", section: true },
      { id: "shipping", label: "Shipping", tone: "miscellaneous", values: shippingValues, total: totals.shipping },
      { id: "supplies", label: "Supplies", tone: "miscellaneous", values: suppliesValues, total: totals.supplies },
      { id: "isp", label: ispLabel, tone: "miscellaneous", values: ispValues, total: totals.isp },
      { id: "expenses-section", label: "Expenses", tone: "section", section: true },
      { id: "mileage-transportation", label: "Mileage/Transportation", tone: "expense", values: transportValues },
      { id: "meals", label: "Meals", tone: "expense", values: mealsValues },
      { id: "lodging", label: "Lodging", tone: "expense", values: lodgingValues },
      { id: "expense-misc", label: "Miscellaneous", tone: "expense", values: miscValues },
      { id: "expense-total", label: "Expenses Total", tone: "vendor", values: expenseValues },
      { id: "project-subtotal", label: "Project Sub Total", tone: "vendor", values: projectSubtotalValues, total: projectSubtotal },
      ...adjustmentRows,
      { id: "project-total", label: "Project Total", tone: "event", values: eventAreaValues, total: totals.eventTotal },
    ],
  }
}

export function breakdownRowTotal(row: BreakdownRow, areas: BreakdownAreaColumn[]) {
  if (row.total !== undefined) return roundCurrency(row.total)
  if (!row.values) return null
  return roundCurrency(areas.reduce((sum, area) => sum + (row.values?.[area.id] ?? 0), 0))
}

export function isEmptyBreakdownRow(row: BreakdownRow, areas: BreakdownAreaColumn[]) {
  const total = breakdownRowTotal(row, areas)
  return !row.section && !structuralRowIds.has(row.id) && total !== null && Math.abs(total) < 0.005
}

export function visibleBreakdownRows(data: EstimateBreakdownData, showEmptyRows = false) {
  return showEmptyRows ? data.rows : data.rows.filter((row) => !isEmptyBreakdownRow(row, data.areas))
}
