import {
  eventDiscountLabel,
  ispSupplierTotals,
  roundCurrency,
  type Currency,
  type EquipmentLine,
  type EstimateTotals,
  type ExpenseRates,
  type TaxBreakdown,
} from "@/lib/estimate-totals"
import {
  buildCustomerAssetSchedule,
  customerAssetScheduleTotal,
  equipmentLineDisplayDetail,
} from "@/lib/customer-assets"
import { displayedEstimateNote } from "@/lib/estimate-note"
import {
  estimateDocumentHeaderFields,
  estimateCompanyDetails,
  type EstimateMarket,
} from "@/lib/estimate-company-details"
import { downloadPdfBlob } from "@/lib/pdf-download"
import type { jsPDF as JsPdfDocument } from "jspdf"

export type ClientEstimateDocumentLine = {
  label: string
  amount: number
  zeroDash?: boolean
}

export type ClientEstimateDocumentSection = {
  title: string
  lines: ClientEstimateDocumentLine[]
  subtotal: number
}

export type ClientEstimateDocumentSummaryRow = ClientEstimateDocumentLine & {
  id: string
  group: "category" | "adjustment" | "total"
  final?: boolean
}

export type ClientEstimateDocumentData = {
  tableTitle: string
  projectManagement: ClientEstimateDocumentSection
  inventory: ClientEstimateDocumentSection
  technicalSupport: ClientEstimateDocumentSection
  laborTotal: number
  hardwareRentals: ClientEstimateDocumentSection
  shippingSuppliesIsp: ClientEstimateDocumentSection
  expenses: ClientEstimateDocumentSection
  summaryRows: ClientEstimateDocumentSummaryRow[]
}

export type ClientEstimateDocumentOptions = {
  currency?: Currency
  aggregateEquipment?: boolean
}

export type PdfEstimateInput = {
  customerName: string
  projectName: string
  projectId: string
  startDate: string
  endDate: string
  estimateProvidedFor: string
  projectLocation: string
  estimateNote: string
  quotedBy: string
  quoteCreated: string
  ukQuoteNumber: string
  includeDemoClientFields: boolean
  clientVendorId: string
  clientPoNumber: string
  totals: EstimateTotals
  currency: Currency
  market?: EstimateMarket
  areaCode?: string
  aggregateEquipment?: boolean
}

const PAGE_WIDTH = 612
const TABLE_LEFT = 85.3
const TABLE_TOP = 218
const TABLE_RIGHT = 558.3
const TABLE_WIDTH = TABLE_RIGHT - TABLE_LEFT
const PRICE_LEFT = 460
const AMOUNT_SYMBOL_X = PRICE_LEFT + 14
const AMOUNT_RIGHT_X = TABLE_RIGHT - 12
const BLACK = "#000000"
const LIGHT_GREY = "#e6e6e6"

export async function buildClientEstimatePdf(input: PdfEstimateInput) {
  const { jsPDF } = await import("jspdf")
  const doc = new jsPDF({ unit: "pt", format: "letter", compress: true })

  doc.setProperties({
    title: `${input.projectId || "Demo"} Estimate`,
    subject: "Demo Event Services estimate",
    author: "Demo Event Services",
    creator: "Estimate Builder Demo",
  })

  const logo = await loadImageDataUrl("/demo-logo.png")
  doc.addImage(logo, "PNG", 85, 64, 120, 77)

  drawHeader(doc, input)
  const estimateTableBottom = drawEstimateTable(doc, input, drawEstimateNote(doc, input))
  drawEstimateLegalFooter(doc, input, estimateTableBottom)
  const customerAssets = buildCustomerAssetSchedule(input.totals.areas.map((area) => area.area))
  if (customerAssets.length) {
    doc.addPage()
    drawCustomerAssetsPage(doc, input, customerAssets, logo)
  }

  return doc
}

export async function downloadClientEstimatePdf(input: PdfEstimateInput) {
  const doc = await buildClientEstimatePdf(input)
  downloadPdfBlob(doc.output("blob"), clientEstimatePdfFilename(input))
}

export function clientEstimatePdfFilename(input: Pick<PdfEstimateInput, "projectId" | "areaCode">) {
  const project = safeFilePart(input.projectId || "estimate")
  const area = input.areaCode?.trim() ? `-${safeFilePart(input.areaCode)}` : ""
  return `${project}${area}-estimate.pdf`
}

export function buildClientEstimateDocumentData(
  totals: EstimateTotals,
  customerName: string,
  options: ClientEstimateDocumentOptions = {}
): ClientEstimateDocumentData {
  const projectMgmt = sumAreaTotals(totals, "projectMgmt")
  const inventory = sumAreaTotals(totals, "inventory")
  const preEventConfig = sumAreaTotals(totals, "preEventConfig")
  const onsiteSupport = sumAreaTotals(totals, "onsiteSupport")
  const laborTotal = roundCurrency(totals.labor + totals.planning + totals.postEventRecon)
  const summaryRows = buildClientEstimateSummaryRows(totals, customerName)
  const equipmentLines = buildEquipmentDocumentLines(
    totals,
    options.currency ?? "USD",
    options.aggregateEquipment ?? totals.areas.length > 1
  )
  const ispLines = buildIspDocumentLines(totals)

  return {
    tableTitle: "Event Consulting",
    projectManagement: {
      title: "Project Management Fees",
      lines: [{ label: "Project Management", amount: projectMgmt }],
      subtotal: projectMgmt,
    },
    inventory: {
      title: "Inventory Fees",
      lines: [{ label: "Inventory", amount: inventory, zeroDash: true }],
      subtotal: inventory,
    },
    technicalSupport: {
      title: "Technical Support Fees",
      lines: [
        { label: "Pre-Event Support", amount: preEventConfig },
        { label: "Onsite Support", amount: onsiteSupport },
        // Reconciliation is unused on most estimates. It used to print as a "$ -" line;
        // drop it entirely instead. The subtotal below is unaffected — it adds zero.
        ...(Math.abs(totals.postEventRecon) >= 0.005
          ? [{ label: "Post-Event Reconciliation", amount: totals.postEventRecon }]
          : []),
      ],
      subtotal: roundCurrency(preEventConfig + onsiteSupport + totals.postEventRecon),
    },
    laborTotal,
    hardwareRentals: {
      title: "Hardware Rentals",
      lines: collapseOverflowLines(equipmentLines, 9, "Additional equipment"),
      subtotal: totals.equipment,
    },
    shippingSuppliesIsp: {
      title: ispLines.length ? "Shipping / Supplies / ISP Circuits" : "Shipping / Supplies",
      lines: [
        { label: "Shipping", amount: totals.shipping, zeroDash: true },
        { label: "Supplies", amount: totals.supplies, zeroDash: true },
        ...collapseOverflowLines(ispLines, 4, "Additional ISP circuits"),
      ],
      subtotal: totals.miscellaneousTotal,
    },
    expenses: {
      title: "Expenses",
      lines: [
        { label: "Transportation", amount: sumExpense(totals, "transport") },
        { label: "Meals", amount: sumExpense(totals, "meals") },
        { label: "Lodging", amount: sumExpense(totals, "lodging") },
        { label: "Misc.", amount: sumExpense(totals, "misc"), zeroDash: true },
      ],
      subtotal: totals.expenses,
    },
    summaryRows,
  }
}

export function buildClientEstimateSummaryRows(
  totals: EstimateTotals,
  customerName: string
): ClientEstimateDocumentSummaryRow[] {
  const laborTotal = roundCurrency(totals.labor + totals.planning + totals.postEventRecon)
  const laborTax = roundCurrency(totals.taxBreakdown.reduce((sum, area) => sum + area.laborTax, 0))
  const equipmentTax = roundCurrency(totals.taxBreakdown.reduce((sum, area) => sum + area.equipmentTax, 0))
  const hasEquipmentRentals = Math.abs(totals.equipment) >= 0.005
  const hasIspCircuits = Math.abs(totals.isp) >= 0.005
  const taxesEnabled = totals.taxesEnabled !== false

  return [
    { id: "event-consulting", label: "Event Consulting", amount: laborTotal, zeroDash: true, group: "category" },
    ...(hasEquipmentRentals
      ? [{ id: "hardware-rentals", label: "Hardware Rentals", amount: totals.equipment, group: "category" as const }]
      : []),
    {
      id: "shipping-supplies-isp",
      label: hasIspCircuits ? "Shipping / Supplies / ISP Circuits" : "Shipping / Supplies",
      amount: totals.miscellaneousTotal,
      zeroDash: true,
      group: "category",
    },
    { id: "expenses", label: "Expenses", amount: totals.expenses, zeroDash: true, group: "category" },
    ...(taxesEnabled && laborTax > 0
      ? [{
          id: "labor-tax",
          label: taxSummaryLabel("Labor Tax", totals.taxBreakdown, "laborRate", "laborTax"),
          amount: laborTax,
          group: "adjustment" as const,
        }]
      : []),
    ...(taxesEnabled && equipmentTax > 0
      ? [{
          id: "rental-sales-tax",
          label: taxSummaryLabel("Rental Sales Tax", totals.taxBreakdown, "equipmentRate", "equipmentTax"),
          amount: equipmentTax,
          group: "adjustment" as const,
        }]
      : []),
    ...(taxesEnabled && totals.shippingTax > 0
      ? [{
          id: "shipping-tax",
          label: totals.taxModelVersion >= 4
            ? taxLabel("Shipping Tax", [totals.shippingTaxRate])
            : taxSummaryLabel("Shipping Tax", totals.taxBreakdown, "shippingRate", "shippingTax"),
          amount: totals.shippingTax,
          group: "adjustment" as const,
        }]
      : []),
    ...(totals.eventDiscount > 0
      ? [{
          id: "event-discount",
          label: eventDiscountLabel(customerName, totals.eventDiscountRate),
          amount: -totals.eventDiscount,
          group: "adjustment" as const,
        }]
      : []),
    ...(taxesEnabled && totals.overallProjectTax > 0
      ? [{
          id: "overall-project-tax",
          label: taxLabel("Overall Project Tax", [totals.overallProjectTaxRate]),
          amount: totals.overallProjectTax,
          group: "adjustment" as const,
        }]
      : []),
    { id: "project-total", label: "Project Total", amount: totals.eventTotal, final: true, group: "total" },
  ]
}

function taxSummaryLabel(
  label: string,
  breakdown: TaxBreakdown[],
  rateKey: "laborRate" | "equipmentRate" | "shippingRate",
  taxKey: "laborTax" | "equipmentTax" | "shippingTax"
) {
  return taxLabel(
    label,
    breakdown
      .filter((area) => area[taxKey] > 0)
      .map((area) => area[rateKey])
  )
}

function taxLabel(label: string, rates: number[]) {
  const uniqueRates = [...new Set(
    rates
      .filter((rate) => Number.isFinite(rate) && rate > 0)
      .map((rate) => Math.round(rate * 100) / 100)
  )]
  if (uniqueRates.length === 0) return label
  const percentages = uniqueRates.map((rate) => `${formatTaxRate(rate)}%`).join(" / ")
  return `${label} (${percentages})`
}

function formatTaxRate(rate: number) {
  return Number.isInteger(rate) ? String(rate) : rate.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")
}

function drawHeader(doc: JsPdfDocument, input: PdfEstimateInput) {
  doc.setTextColor(BLACK)

  // Flush with the estimate table's right edge below.
  const headerRight = TABLE_RIGHT
  const company = estimateCompanyDetails(input.market, input.currency)
  let companyY = company.website ? 64 : 55
  if (company.website) {
    doc.setFont("helvetica", "bold")
    doc.setFontSize(6.8)
    doc.setTextColor("#0645ad")
    doc.text(company.website, headerRight, companyY, { align: "right" })
    doc.setDrawColor("#0645ad")
    doc.setLineWidth(0.4)
    doc.line(headerRight - doc.getTextWidth(company.website), companyY + 2, headerRight, companyY + 2)
    companyY += 10
  }

  doc.setTextColor(BLACK)
  doc.setFontSize(6.4)
  company.addressLines.forEach((line, index) => {
    doc.setFont("helvetica", company.emphasizedLineIndexes.includes(index) ? "bold" : "normal")
    doc.text(line, headerRight, companyY, { align: "right" })
    companyY += company.website ? 10 : 8
  })
  if (input.includeDemoClientFields) {
    const clientFieldY = Math.max(106, companyY + 4)
    const drawClientField = (label: string, value: string, y: number) => {
      doc.setFontSize(7)
      doc.setFont("helvetica", "normal")
      const valueWidth = doc.getTextWidth(value)
      doc.text(value, headerRight, y, { align: "right" })
      doc.setFont("helvetica", "bold")
      doc.text(label, headerRight - valueWidth - 3, y, { align: "right" })
    }
    drawClientField("Vendor ID No:", input.clientVendorId || "-", clientFieldY)
    drawClientField("PO No:", input.clientPoNumber || "TBD", clientFieldY + 10)
  }

  doc.setFont("helvetica", "bold")
  doc.setFontSize(10.8)
  doc.text(`Project ID: ${input.projectId || "-"}`, PAGE_WIDTH / 2, 137, { align: "center" })

  const meta = estimateDocumentHeaderFields(input)
  const metaRowGap = meta.length > 7 ? 8 : 9.4

  doc.setFontSize(7.2)
  let y = 150
  meta.forEach(([label, value]) => {
    doc.setFont("helvetica", "bold")
    doc.text(`${label}:`, TABLE_LEFT, y)
    doc.setFont("helvetica", "bold")
    doc.text(value || "-", 205, y)
    y += metaRowGap
  })
}

function drawEstimateLegalFooter(doc: JsPdfDocument, input: PdfEstimateInput, quoteBottom: number) {
  const legalFooter = estimateCompanyDetails(input.market, input.currency).legalFooter
  if (!legalFooter) return

  const y = quoteBottom + 28
  doc.setTextColor(BLACK)
  doc.setFont("times", "normal")
  doc.setFontSize(5.8)
  doc.text(legalFooter.registration, TABLE_LEFT, y)
  doc.text(legalFooter.registeredOffice, PAGE_WIDTH / 2, y, { align: "center" })
  doc.text(legalFooter.vatNumber, TABLE_RIGHT, y, { align: "right" })
}

function drawEstimateNote(doc: JsPdfDocument, input: PdfEstimateInput) {
  const note = displayedEstimateNote(input.estimateNote)
  if (!note) return TABLE_TOP

  doc.setFont("helvetica", "normal")
  doc.setFontSize(7.2)
  const lines = doc.splitTextToSize(note, TABLE_WIDTH) as string[]
  const lineHeight = 8.5
  // Highlighter-style yellow band hugging each wrapped line.
  doc.setFillColor("#fde047")
  lines.forEach((line, index) => {
    const width = doc.getTextWidth(line)
    if (width <= 0) return
    doc.rect(TABLE_RIGHT - width - 1.5, TABLE_TOP + 1 + index * lineHeight, width + 3, lineHeight - 0.5, "F")
  })
  doc.setTextColor(BLACK)
  lines.forEach((line, index) => {
    doc.text(line, TABLE_RIGHT, TABLE_TOP + 7 + index * lineHeight, { align: "right" })
  })
  return TABLE_TOP + lines.length * lineHeight + 8
}

function drawEstimateTable(doc: JsPdfDocument, input: PdfEstimateInput, tableTop: number) {
  const estimate = buildClientEstimateDocumentData(input.totals, input.customerName, {
    currency: input.currency,
    aggregateEquipment: input.aggregateEquipment ?? !input.areaCode,
  })

  let y = tableTop
  y = drawTableHeader(doc, y, estimate.tableTitle)
  y = drawFeeSection(doc, y, estimate.projectManagement.title, estimate.projectManagement.lines, estimate.projectManagement.subtotal, input.currency)
  y = drawFeeSection(doc, y, estimate.inventory.title, estimate.inventory.lines, estimate.inventory.subtotal, input.currency)
  y = drawFeeSection(
    doc,
    y,
    estimate.technicalSupport.title,
    estimate.technicalSupport.lines,
    estimate.technicalSupport.subtotal,
    input.currency
  )
  y = drawAmountTotalRow(doc, y, "Labor Total", estimate.laborTotal, input.currency)
  if (estimate.hardwareRentals.lines.length) {
    y = drawGroupHeader(doc, y, estimate.hardwareRentals.title)
    y = drawFeeSection(doc, y, "", estimate.hardwareRentals.lines, estimate.hardwareRentals.subtotal, input.currency, true)
  }

  y = drawGroupHeader(doc, y, estimate.shippingSuppliesIsp.title)
  y = drawFeeSection(
    doc,
    y,
    "",
    estimate.shippingSuppliesIsp.lines,
    estimate.shippingSuppliesIsp.subtotal,
    input.currency,
    true
  )
  y = drawGroupHeader(doc, y, estimate.expenses.title)
  y = drawFeeSection(
    doc,
    y,
    "",
    estimate.expenses.lines,
    estimate.expenses.subtotal,
    input.currency,
    true
  )

  y += 8
  y = drawGroupHeader(doc, y, "Estimate Summary", true)
  y += 2
  for (const [index, row] of estimate.summaryRows.entries()) {
    if (row.group === "adjustment" && estimate.summaryRows[index - 1]?.group === "category") {
      y += 4
      strokeLine(doc, TABLE_LEFT, y, TABLE_RIGHT, y, 0.5)
      y += 4
    }
    y = drawSummaryRow(doc, y, row.label, row.amount, input.currency, row.zeroDash, row.final)
  }

  doc.setDrawColor(BLACK)
  doc.setLineWidth(1.4)
  doc.rect(TABLE_LEFT, tableTop, TABLE_WIDTH, y - tableTop)
  doc.setLineWidth(0.8)
  doc.line(PRICE_LEFT, tableTop, PRICE_LEFT, y)
  return y
}

function drawTableHeader(doc: JsPdfDocument, y: number, title: string) {
  const h = 9
  fillRect(doc, TABLE_LEFT, y, TABLE_WIDTH, h, "#f4f4f5")
  strokeLine(doc, TABLE_LEFT, y, TABLE_RIGHT, y, 1.2)
  strokeLine(doc, TABLE_LEFT, y + h, TABLE_RIGHT, y + h, 0.8)
  strokeLine(doc, PRICE_LEFT, y, PRICE_LEFT, y + h, 0.8)
  doc.setFont("helvetica", "bold")
  doc.setFontSize(7)
  doc.text(title, (TABLE_LEFT + PRICE_LEFT) / 2, y + 6.7, { align: "center" })
  doc.text("Price", (PRICE_LEFT + TABLE_RIGHT) / 2, y + 6.7, { align: "center" })
  return y + h
}

function drawGroupHeader(doc: JsPdfDocument, y: number, label: string, emphasis = false) {
  const h = emphasis ? 12 : 9
  fillRect(doc, TABLE_LEFT, y, TABLE_WIDTH, h, LIGHT_GREY)
  strokeLine(doc, TABLE_LEFT, y, TABLE_RIGHT, y, 0.9)
  strokeLine(doc, TABLE_LEFT, y + h, TABLE_RIGHT, y + h, 0.9)
  strokeLine(doc, PRICE_LEFT, y, PRICE_LEFT, y + h, 0.8)
  doc.setFont("helvetica", "bold")
  doc.setFontSize(emphasis ? 8.6 : 7)
  doc.text(label, (TABLE_LEFT + PRICE_LEFT) / 2, y + (emphasis ? 8.4 : 6.5), { align: "center" })
  return y + h
}

function drawFeeSection(
  doc: JsPdfDocument,
  y: number,
  title: string,
  lines: ClientEstimateDocumentLine[],
  subtotal: number,
  currency: Currency,
  compact = false
) {
  if (title) {
    doc.setFont("helvetica", "bold")
    doc.setFontSize(7.2)
    doc.text(title, TABLE_LEFT + 4, y + 6.5)
    y += 10.5
  } else {
    // Title-less sections sit directly under a group-header bar; without this pad the
    // first line's text crowds the bar's bottom border.
    y += 2.5
  }

  doc.setFont("helvetica", "normal")
  doc.setFontSize(6.8)
  const lineHeight = compact ? 8.5 : 9.2
  lines.forEach((line) => {
    doc.text(line.label, TABLE_LEFT + 4, y + 5.5)
    drawAmount(doc, y, line.amount, currency, line.zeroDash)
    y += lineHeight
  })

  return drawAmountTotalRow(doc, y + 2.5, "Sub Total", subtotal, currency) + 2
}

function drawAmountTotalRow(doc: JsPdfDocument, y: number, label: string, amount: number, currency: Currency) {
  const h = 10.5
  doc.setFont("helvetica", "bold")
  doc.setFontSize(7.1)
  doc.text(label, PRICE_LEFT - 5, y + 6.5, { align: "right" })
  drawAmount(doc, y + 0.3, amount, currency, false, true)
  return y + h
}

function drawSummaryRow(
  doc: JsPdfDocument,
  y: number,
  label: string,
  amount: number,
  currency: Currency,
  zeroDash = false,
  final = false
) {
  const h = final ? 12 : 10
  if (final) fillRect(doc, TABLE_LEFT, y, TABLE_WIDTH, h, LIGHT_GREY)
  doc.setFont("helvetica", final ? "bold" : "normal")
  doc.setFontSize(7.2)
  doc.text(label, TABLE_LEFT + 4, y + (final ? 7.6 : 6.5))
  drawAmount(doc, y + (final ? 1.1 : 0), amount, currency, zeroDash, final, false)
  return y + h
}

function drawAmount(doc: JsPdfDocument, y: number, amount: number, currency: Currency, zeroDash = false, bold = false, underline = bold) {
  doc.setFont("helvetica", bold ? "bold" : "normal")
  doc.setFontSize(amountFontSize(amount, bold))
  doc.text(currencySymbol(currency), AMOUNT_SYMBOL_X, y + 6.5)
  doc.text(printAmount(amount, currency, zeroDash), AMOUNT_RIGHT_X, y + 6.5, { align: "right" })
  if (underline) {
    strokeLine(doc, AMOUNT_SYMBOL_X, y + 8.7, AMOUNT_RIGHT_X, y + 8.7, 0.7)
  }
}

function amountFontSize(amount: number, bold: boolean) {
  const digits = Math.round(Math.abs(amount)).toString().length
  if (digits >= 6) return bold ? 7.1 : 6.8
  return bold ? 7.5 : 7
}

function fillRect(doc: JsPdfDocument, x: number, y: number, width: number, height: number, color: string) {
  doc.setFillColor(color)
  doc.rect(x, y, width, height, "F")
}

function strokeLine(doc: JsPdfDocument, x1: number, y1: number, x2: number, y2: number, width: number) {
  doc.setDrawColor(BLACK)
  doc.setLineWidth(width)
  doc.line(x1, y1, x2, y2)
}

function sumAreaTotals(totals: EstimateTotals, key: "projectMgmt" | "inventory" | "preEventConfig" | "onsiteSupport") {
  return totals.areas.reduce((sum, area) => sum + area[key], 0)
}

function sumExpense(totals: EstimateTotals, key: keyof ExpenseRates) {
  return totals.expenseBreakdown.reduce((sum, area) => sum + area[key], 0)
}

function buildEquipmentDocumentLines(
  totals: EstimateTotals,
  currency: Currency,
  aggregate: boolean
): ClientEstimateDocumentLine[] {
  const equipment = totals.areas.flatMap((areaTotal) =>
    areaTotal.area.equipment.filter((item) => Math.abs(item.value) >= 0.005)
  )
  const lines = aggregate
    ? aggregateEquipmentDocumentLines(equipment, currency)
    : equipment.map((item) => equipmentDocumentLine(item, currency))

  if (lines.length) return lines
  return Math.abs(totals.equipment) >= 0.005
    ? [{ label: "Rental equipment", amount: totals.equipment }]
    : []
}

function aggregateEquipmentDocumentLines(
  equipment: EquipmentLine[],
  currency: Currency
): ClientEstimateDocumentLine[] {
  const combined: EquipmentLine[] = []
  const groupedIndex = new Map<string, number>()

  for (const item of equipment) {
    const priced = pricedEquipmentLine(item)
    if (!priced) {
      combined.push(item)
      continue
    }

    const key = `${normalizeEquipmentName(item.name)}::${roundCurrency(priced.unitPrice)}`
    const existingIndex = groupedIndex.get(key)
    if (existingIndex !== undefined) {
      const existing = combined[existingIndex]
      const quantity = roundCurrency((existing.quantity ?? 0) + priced.quantity)
      combined[existingIndex] = {
        ...existing,
        quantity,
        value: roundCurrency(existing.value + item.value),
      }
    } else {
      groupedIndex.set(key, combined.length)
      combined.push({
        ...item,
        quantity: priced.quantity,
        unitPrice: priced.unitPrice,
      })
    }
  }

  return combined.map((item) => equipmentDocumentLine(item, currency))
}

function equipmentDocumentLine(item: EquipmentLine, currency: Currency): ClientEstimateDocumentLine {
  const detail = equipmentLineDisplayDetail(item, currency)
  return {
    label: detail === "-" ? item.name : `${item.name} (${detail})`,
    amount: item.value,
  }
}

function pricedEquipmentLine(item: EquipmentLine) {
  const quantity = finiteNonNegative(item.quantity)
  const unitPrice = finiteNonNegative(item.unitPrice)
  if (quantity !== null && unitPrice !== null) return { quantity, unitPrice }
  if (unitPrice !== null && unitPrice > 0) {
    return { quantity: roundCurrency(item.value / unitPrice), unitPrice }
  }

  const detailMatch = item.detail.match(/^\s*([\d,.]+)\s*@\s*[$£]?\s*([\d,.]+)/)
  if (!detailMatch) return null
  const parsedQuantity = Number(detailMatch[1].replaceAll(",", ""))
  const parsedUnitPrice = Number(detailMatch[2].replaceAll(",", ""))
  if (!Number.isFinite(parsedQuantity) || !Number.isFinite(parsedUnitPrice)) return null
  return { quantity: Math.max(0, parsedQuantity), unitPrice: Math.max(0, parsedUnitPrice) }
}

function finiteNonNegative(value: number | undefined) {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : null
}

function normalizeEquipmentName(name: string) {
  return name.trim().replace(/\s+/g, " ").toLocaleLowerCase()
}

function buildIspDocumentLines(totals: EstimateTotals): ClientEstimateDocumentLine[] {
  const lines = ispSupplierTotals(totals.areas.map((areaTotal) => areaTotal.area)).map((item) => ({
    label: item.supplier ? `ISP Circuits - ${item.supplier}` : "ISP Circuits",
    amount: item.amount,
  }))
  if (lines.length) return lines
  return Math.abs(totals.isp) >= 0.005
    ? [{ label: "ISP Circuits", amount: totals.isp }]
    : []
}

function collapseOverflowLines(lines: ClientEstimateDocumentLine[], maxLines: number, label: string) {
  if (lines.length <= maxLines) return lines
  const visible = lines.slice(0, maxLines - 1)
  const hidden = lines.slice(maxLines - 1)
  return [
    ...visible,
    {
      label: `${label} (${hidden.length})`,
      amount: hidden.reduce((sum, line) => sum + line.amount, 0),
      zeroDash: hidden.every((line) => line.zeroDash),
    },
  ]
}

function drawCustomerAssetsPage(
  doc: JsPdfDocument,
  input: PdfEstimateInput,
  schedule: ReturnType<typeof buildCustomerAssetSchedule>,
  logo: string
) {
  const drawPageHeader = () => {
    // Match page 1's logo placement; the earlier higher/smaller position clipped
    // against print margins.
    doc.addImage(logo, "PNG", 85, 64, 120, 77)
    doc.setTextColor(BLACK)
    doc.setFont("helvetica", "bold")
    doc.setFontSize(7)
    doc.text("www.example.com", TABLE_RIGHT, 65, { align: "right" })
    doc.setFontSize(10.5)
    doc.text(`Project ID: ${input.projectId || "-"}`, PAGE_WIDTH / 2, 152, { align: "center" })
    // Indent the header block to the table's inner text edge so it lines up with
    // the asset names below, not the border.
    doc.setFontSize(15)
    doc.text(`${input.customerName.trim() || "Customer"} Assets`, TABLE_LEFT + 6, 172)
    doc.setFont("helvetica", "normal")
    doc.setFontSize(8)
    doc.text(customerAssetFootnote(input.customerName), TABLE_LEFT + 6, 185)
    doc.setFontSize(7)
    doc.text("These assets are excluded from project totals.", TABLE_LEFT + 6, 196)
  }

  const drawColumns = (y: number) => {
    fillRect(doc, TABLE_LEFT, y, TABLE_WIDTH, 18, "#f4f4f5")
    doc.setDrawColor(BLACK)
    doc.setLineWidth(0.8)
    doc.rect(TABLE_LEFT, y, TABLE_WIDTH, 18)
    doc.setFont("helvetica", "bold")
    doc.setFontSize(7)
    doc.text("Asset", TABLE_LEFT + 6, y + 12)
    doc.text("Detail", 358, y + 12)
    doc.text("Amount", AMOUNT_RIGHT_X, y + 12, { align: "right" })
    return y + 18
  }

  drawPageHeader()
  let y = drawColumns(205)
  let pageTotal = 0

  for (const area of schedule) {
    for (const item of area.items) {
      if (y > 722) {
        doc.addPage()
        drawPageHeader()
        y = drawColumns(205)
      }
      const rowHeight = 22
      doc.setDrawColor("#d4d4d8")
      doc.setLineWidth(0.5)
      doc.line(TABLE_LEFT, y + rowHeight, TABLE_RIGHT, y + rowHeight)
      doc.setFont("helvetica", "bold")
      doc.setFontSize(7.2)
      doc.text(item.name, TABLE_LEFT + 6, y + 13, { maxWidth: 260 })
      doc.setFont("helvetica", "normal")
      doc.setFontSize(6.8)
      doc.text(equipmentLineDisplayDetail(item, input.currency), 358, y + 13, { maxWidth: 100 })
      drawAmount(doc, y + 5.5, item.value, input.currency, true)
      pageTotal += item.value
      y += rowHeight
    }
  }

  fillRect(doc, TABLE_LEFT, y, TABLE_WIDTH, 22, LIGHT_GREY)
  doc.setFont("helvetica", "bold")
  doc.setFontSize(8)
  doc.text(`${input.customerName.trim() || "Customer"} Assets Total`, PRICE_LEFT - 8, y + 14, { align: "right" })
  drawAmount(doc, y + 6.5, customerAssetScheduleTotal(schedule), input.currency, false, true)
  doc.setDrawColor(BLACK)
  doc.setLineWidth(1.1)
  doc.rect(TABLE_LEFT, 205, TABLE_WIDTH, y + 22 - 205)

  if (Math.abs(pageTotal - customerAssetScheduleTotal(schedule)) >= 0.005) {
    throw new Error("Customer asset page total does not match its area schedule")
  }
}

function customerAssetFootnote(customerName: string) {
  const customer = customerName.trim() || "Customer"
  return `${customer} owned equipment - not billed by us`
}

function printAmount(value: number, currency: Currency, zeroDash = false) {
  if (zeroDash && Math.abs(value) < 0.005) return "-"
  // Accounting style: negatives (e.g. the customer event discount) render in parentheses,
  // with the currency symbol drawn separately to the left.
  const formatted = new Intl.NumberFormat(currency === "GBP" ? "en-GB" : "en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(value))
  return value < 0 ? `(${formatted})` : formatted
}

function currencySymbol(currency: Currency) {
  return currency === "GBP" ? "£" : "$"
}

function safeFilePart(value: string) {
  return value.trim().replace(/[^a-z0-9._-]+/gi, "-").replace(/^-+|-+$/g, "") || "estimate"
}

async function loadImageDataUrl(path: string) {
  // The asset URL never changes across deploys, so the browser's HTTP cache can feed
  // the PDF stale image bytes; revalidate every time (tiny file, rare operation).
  const response = await fetch(path, { cache: "no-cache" })
  if (!response.ok) throw new Error(`Unable to load image asset: ${path}`)
  const blob = await response.blob()
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}
