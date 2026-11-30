import { roundCurrency, type Currency, type EstimateTotals } from "@/lib/estimate-totals"
import { normalizeEstimateNote } from "@/lib/estimate-note"

export const invoiceLineKeys = [
  "projectManagement",
  "inventoryManagement",
  "technicalSupport",
  "equipmentRentals",
  "equipmentTax",
  "shipping",
  "shippingTax",
  "supplies",
  "ispCircuits",
  "logistics",
  "miscellaneousExpenses",
  "laborTax",
  "eventDiscount",
  "overallProjectTax",
] as const

export type InvoiceLineKey = (typeof invoiceLineKeys)[number]
export type InvoiceLines = Record<InvoiceLineKey, number>

export const invoiceLineDefinitions: Array<{
  key: InvoiceLineKey
  label: string
  group: "labor" | "equipment" | "shipping" | "expenses" | "tax"
}> = [
  { key: "projectManagement", label: "Project Management", group: "labor" },
  { key: "inventoryManagement", label: "Inventory Management", group: "labor" },
  { key: "technicalSupport", label: "Technical Support Fees", group: "labor" },
  { key: "equipmentRentals", label: "Equipment Rentals", group: "equipment" },
  { key: "shipping", label: "Shipping", group: "shipping" },
  { key: "supplies", label: "Supplies", group: "shipping" },
  { key: "ispCircuits", label: "ISP Circuits", group: "shipping" },
  { key: "logistics", label: "Logistics and Expenses", group: "expenses" },
  { key: "miscellaneousExpenses", label: "Misc. Expenses", group: "expenses" },
  { key: "laborTax", label: "Labor Tax", group: "tax" },
  { key: "equipmentTax", label: "Rental Sales Tax", group: "tax" },
  { key: "shippingTax", label: "Shipping Tax", group: "tax" },
  { key: "eventDiscount", label: "Customer Event Discount", group: "tax" },
  { key: "overallProjectTax", label: "Overall Project Tax", group: "tax" },
]

const invoiceLabelsByKey = new Map(invoiceLineDefinitions.map((line) => [line.key, line.label]))

export function invoiceLineLabel(key: InvoiceLineKey) {
  return invoiceLabelsByKey.get(key) ?? key
}

export function nonZeroInvoiceLineKeys(keys: readonly InvoiceLineKey[], lines: InvoiceLines) {
  return keys.filter((key) => Math.abs(lines[key]) >= 0.005)
}

export type InvoiceRecord = {
  id: string
  number: string
  date: string
  providedFor: string
  customerAddress: string
  projectIdLabel: string
  note: string
  clientPoNumber?: string
  lines: InvoiceLines
  createdAt: string
  updatedAt: string
}

export type InvoiceRecordUpdate = Partial<Pick<
  InvoiceRecord,
  "number" | "date" | "providedFor" | "customerAddress" | "projectIdLabel" | "note" | "clientPoNumber" | "lines"
>>

export function emptyInvoiceLines(): InvoiceLines {
  return Object.fromEntries(invoiceLineKeys.map((key) => [key, 0])) as InvoiceLines
}

export function normalizeInvoiceLines(value: unknown): InvoiceLines {
  const source = value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
  return Object.fromEntries(invoiceLineKeys.map((key) => [
    key,
    roundCurrency(typeof source[key] === "number" && Number.isFinite(source[key]) ? source[key] : 0),
  ])) as InvoiceLines
}

export function normalizeInvoiceRecord(value: unknown): InvoiceRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const candidate = value as Partial<InvoiceRecord>
  if (typeof candidate.id !== "string" || !candidate.id.trim()) return null
  const createdAt = safeText(candidate.createdAt)
  const updatedAt = safeText(candidate.updatedAt, createdAt)
  return {
    id: candidate.id,
    number: safeText(candidate.number),
    date: safeDate(candidate.date),
    providedFor: safeText(candidate.providedFor),
    customerAddress: safeText(candidate.customerAddress, "", 800),
    projectIdLabel: safeText(candidate.projectIdLabel),
    note: normalizeEstimateNote(candidate.note),
    clientPoNumber: safeText(candidate.clientPoNumber) || undefined,
    lines: normalizeInvoiceLines(candidate.lines),
    createdAt,
    updatedAt,
  }
}

export function normalizeInvoiceRecords(value: unknown): InvoiceRecord[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    const invoice = normalizeInvoiceRecord(item)
    return invoice ? [invoice] : []
  })
}

export function invoiceTotal(invoice: Pick<InvoiceRecord, "lines">) {
  return roundCurrency(invoiceLineKeys.reduce((sum, key) => sum + invoice.lines[key], 0))
}

export function invoiceLinesFromEstimate(totals: EstimateTotals): InvoiceLines {
  const sumArea = (key: "projectMgmt" | "inventory" | "preEventConfig" | "onsiteSupport") =>
    roundCurrency(totals.areas.reduce((sum, area) => sum + area[key], 0))
  const sumExpense = (key: "transport" | "meals" | "lodging" | "misc") =>
    roundCurrency(totals.expenseBreakdown.reduce((sum, expense) => sum + expense[key], 0))
  const equipmentTax = roundCurrency(totals.taxBreakdown.reduce((sum, tax) => sum + tax.equipmentTax, 0))
  const laborTax = roundCurrency(totals.taxBreakdown.reduce((sum, tax) => sum + tax.laborTax, 0))

  return {
    projectManagement: sumArea("projectMgmt"),
    inventoryManagement: sumArea("inventory"),
    technicalSupport: roundCurrency(
      sumArea("preEventConfig") + sumArea("onsiteSupport") + totals.postEventRecon
    ),
    equipmentRentals: roundCurrency(totals.equipment),
    equipmentTax,
    shipping: roundCurrency(totals.shipping),
    shippingTax: roundCurrency(totals.shippingTax ?? 0),
    supplies: roundCurrency(totals.supplies),
    ispCircuits: roundCurrency(totals.isp),
    logistics: roundCurrency(sumExpense("transport") + sumExpense("meals") + sumExpense("lodging")),
    miscellaneousExpenses: sumExpense("misc"),
    laborTax,
    eventDiscount: roundCurrency(-totals.eventDiscount),
    overallProjectTax: roundCurrency(totals.overallProjectTax),
  }
}

export function sumInvoiceLines(invoices: Array<Pick<InvoiceRecord, "lines">>): InvoiceLines {
  return Object.fromEntries(invoiceLineKeys.map((key) => [
    key,
    roundCurrency(invoices.reduce((sum, invoice) => sum + invoice.lines[key], 0)),
  ])) as InvoiceLines
}

export function remainingInvoiceLines(
  estimateLines: InvoiceLines,
  invoices: Array<Pick<InvoiceRecord, "lines">>
): InvoiceLines {
  const invoiced = sumInvoiceLines(invoices)
  return Object.fromEntries(invoiceLineKeys.map((key) => {
    const remainder = roundCurrency(estimateLines[key] - invoiced[key])
    return [key, key === "eventDiscount" ? Math.min(0, remainder) : Math.max(0, remainder)]
  })) as InvoiceLines
}

export function invoiceSummary(estimateTotal: number, invoices: Array<Pick<InvoiceRecord, "lines">>) {
  const invoiced = roundCurrency(invoices.reduce((sum, invoice) => sum + invoiceTotal(invoice), 0))
  return {
    estimate: roundCurrency(estimateTotal),
    invoiced,
    remaining: roundCurrency(estimateTotal - invoiced),
  }
}

export function parseInvoiceAmount(value: string, allowNegative = false) {
  const normalized = value.replace(/[^0-9.-]/g, "")
  const parsed = Number.parseFloat(normalized)
  if (!Number.isFinite(parsed)) return 0
  return roundCurrency(allowNegative ? parsed : Math.max(0, parsed))
}

export function nextInvoiceNumber(invoices: InvoiceRecord[]) {
  const highest = invoices.reduce((max, invoice) => {
    const number = invoice.number.trim()
    return /^\d+$/.test(number) ? Math.max(max, Number(number)) : max
  }, 0)
  return highest ? String(highest + 1) : ""
}

export function nextInvoiceSequence(invoices: InvoiceRecord[]) {
  const highest = invoices.reduce((max, invoice) => {
    const match = invoice.projectIdLabel.match(/\bInvoice\s+(\d+)\s*$/i)
    return match ? Math.max(max, Number(match[1])) : max
  }, 0)
  return Math.max(highest + 1, invoices.length + 1)
}

export function formatInvoiceMoney(value: number, currency: Currency) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(value)
}

function safeText(value: unknown, fallback = "", maxLength = 240) {
  return typeof value === "string" ? value.slice(0, maxLength) : fallback
}

function safeDate(value: unknown) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : ""
}
