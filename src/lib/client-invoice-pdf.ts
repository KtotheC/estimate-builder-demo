import type { jsPDF as JsPdfDocument } from "jspdf"

import type { Currency } from "@/lib/estimate-totals"
import { displayedEstimateNote } from "@/lib/estimate-note"
import { downloadPdfBlob } from "@/lib/pdf-download"
import {
  invoiceLineLabel,
  invoiceTotal,
  nonZeroInvoiceLineKeys,
  type InvoiceLineKey,
  type InvoiceRecord,
} from "@/lib/invoice-lines"

export type PdfInvoiceInput = {
  invoice: InvoiceRecord
  customerName: string
  customerBillTo: string | null
  projectId: string
  projectName: string
  projectLocation: string
  includeDemoClientFields: boolean
  clientVendorId: string
  currency: Currency
}

type InvoiceRow = {
  key: InvoiceLineKey
}

const PAGE_WIDTH = 612
const TABLE_LEFT = 92
const TABLE_RIGHT = 520
const TABLE_WIDTH = TABLE_RIGHT - TABLE_LEFT
const SUBTOTAL_LABEL_X = 448
const AMOUNT_RIGHT_X = TABLE_RIGHT - 1
const BLACK = "#000000"
const ROW_GREY = "#d4d4d4"

const laborRows: InvoiceRow[] = [
  { key: "projectManagement" },
  { key: "inventoryManagement" },
  { key: "technicalSupport" },
]

const equipmentRows: InvoiceRow[] = [
  { key: "equipmentRentals" },
]

const operatingRows: InvoiceRow[] = [
  { key: "shipping" },
  { key: "supplies" },
  { key: "ispCircuits" },
  { key: "logistics" },
  { key: "miscellaneousExpenses" },
]

const taxAndDiscountRows: InvoiceRow[] = [
  { key: "laborTax" },
  { key: "equipmentTax" },
  { key: "shippingTax" },
  { key: "eventDiscount" },
  { key: "overallProjectTax" },
]

export async function buildClientInvoicePdf(input: PdfInvoiceInput) {
  const { jsPDF } = await import("jspdf")
  const doc = new jsPDF({ unit: "pt", format: "letter", compress: true })

  doc.setProperties({
    title: `Invoice ${input.invoice.number || "Draft"}`,
    subject: `${input.projectId || "Demo"} invoice`,
    author: "Demo Event Services",
    creator: "Estimate Builder Demo",
  })

  const logo = await loadImageDataUrl("/demo-logo.png")
  doc.addImage(logo, "PNG", 96, 66, 116, 75)
  const tableTop = drawInvoiceHeader(doc, input)
  const tableBottom = drawInvoiceTable(doc, input, tableTop)
  drawPaymentFooter(doc, tableBottom)

  return doc
}

export async function downloadClientInvoicePdf(input: PdfInvoiceInput) {
  if (!input.invoice.number.trim()) throw new Error("Invoice number is required before download")
  const doc = await buildClientInvoicePdf(input)
  downloadPdfBlob(doc.output("blob"), clientInvoicePdfFilename(input))
}

export function clientInvoicePdfFilename(input: Pick<PdfInvoiceInput, "projectId" | "invoice">) {
  const project = safeFilePart(input.projectId || "vendor")
  const invoice = safeFilePart(input.invoice.number || "draft")
  return `${project}-invoice-${invoice}.pdf`
}

function drawInvoiceHeader(doc: JsPdfDocument, input: PdfInvoiceInput) {
  doc.setTextColor(BLACK)
  doc.setFont("helvetica", "bold")
  doc.setFontSize(8.4)
  doc.text(input.invoice.projectIdLabel || input.projectId || "Invoice", PAGE_WIDTH / 2, 181, { align: "center" })

  const billToLines = invoiceBillToLines(
    doc,
    input.invoice.customerAddress?.trim() || input.customerBillTo
  )
  if (billToLines.length) {
    doc.setFont("helvetica", "bold")
    doc.setFontSize(7.6)
    let billY = 209
    for (const line of billToLines) {
      doc.text(line, TABLE_LEFT + 2, billY)
      billY += 14.5
    }
  }

  const billToBottom = billToLines.length ? 209 + (billToLines.length - 1) * 14.5 : 0
  const metaTop = billToLines.length ? billToBottom + 24 : 235
  drawInvoiceMeta(doc, input, metaTop)
  const customerTop = metaTop + 58
  drawLabelValue(
    doc,
    "Invoice provided for:",
    input.invoice.providedFor || input.customerName || "-",
    TABLE_LEFT + 2,
    184,
    customerTop
  )
  const projectTop = customerTop + 30
  drawLabelValue(doc, "Project:", input.projectName || "-", TABLE_LEFT + 2, 184, projectTop)
  drawLabelValue(doc, "Project Location:", input.projectLocation || "-", 386, 453, projectTop)
  return drawInvoiceNote(doc, input, projectTop + 11)
}

function drawInvoiceMeta(doc: JsPdfDocument, input: PdfInvoiceInput, top: number) {
  const rowHeight = 15
  drawLabelValue(doc, "Project ID:", input.invoice.projectIdLabel || input.projectId || "-", TABLE_LEFT + 2, 184, top)
  drawLabelValue(doc, "Invoice #:", input.invoice.number || "-", TABLE_LEFT + 2, 184, top + rowHeight)
  const poLabel = `${input.customerName.trim() || "Customer"} PO #:`
  drawLabelValue(doc, poLabel, input.invoice.clientPoNumber || "TBD", TABLE_LEFT + 2, 184, top + rowHeight * 2)
  drawLabelValue(doc, "Invoice Date:", formatPdfDate(input.invoice.date), 386, 456, top + rowHeight)

  if (input.includeDemoClientFields) {
    drawLabelValue(doc, "Vendor ID #:", input.clientVendorId || "-", 386, 456, top + rowHeight * 2)
  }
}

function drawLabelValue(
  doc: JsPdfDocument,
  label: string,
  value: string,
  labelX: number,
  valueX: number,
  y: number
) {
  doc.setFontSize(7.2)
  doc.setFont("helvetica", "bold")
  doc.text(label, labelX, y)
  doc.text(value || "-", valueX, y, { maxWidth: Math.max(TABLE_RIGHT - valueX, 56) })
}

function drawInvoiceNote(doc: JsPdfDocument, input: PdfInvoiceInput, top: number) {
  const note = displayedEstimateNote(input.invoice.note)
  if (!note) return top

  doc.setFont("helvetica", "normal")
  doc.setFontSize(7.2)
  const lines = doc.splitTextToSize(note, TABLE_WIDTH) as string[]
  const lineHeight = 8.5
  doc.setFillColor("#fde047")
  lines.forEach((line, index) => {
    const width = doc.getTextWidth(line)
    if (width <= 0) return
    doc.rect(TABLE_RIGHT - width - 1.5, top + 1 + index * lineHeight, width + 3, lineHeight - 0.5, "F")
  })
  doc.setTextColor(BLACK)
  lines.forEach((line, index) => {
    doc.text(line, TABLE_RIGHT, top + 7 + index * lineHeight, { align: "right" })
  })
  return top + lines.length * lineHeight + 8
}

function drawInvoiceTable(doc: JsPdfDocument, input: PdfInvoiceInput, tableTop: number) {
  const { lines } = input.invoice
  const displayedLaborRows = nonZeroInvoiceRows(laborRows, lines)
  const displayedEquipmentRows = nonZeroInvoiceRows(equipmentRows, lines)
  const displayedOperatingRows = nonZeroInvoiceRows(operatingRows, lines)
  const displayedTaxAndDiscountRows = nonZeroInvoiceRows(taxAndDiscountRows, lines)
  const displayedGroups = [displayedLaborRows, displayedEquipmentRows, displayedOperatingRows]
    .filter((rows) => rows.length > 0)
  const rowCount = displayedGroups.reduce((sum, rows) => sum + rows.length, 0)
    + displayedTaxAndDiscountRows.length
  const minimumHeight = 18 + rowCount * 18 + displayedGroups.length * 35 + 19
  let y = tableTop
  if (y + minimumHeight > 752) {
    doc.addPage()
    y = 70
  }
  const actualTableTop = y
  const rowHeight = 18

  doc.setDrawColor(BLACK)
  doc.setLineWidth(1.2)
  doc.line(TABLE_LEFT, y, TABLE_RIGHT, y)
  doc.setFont("helvetica", "bold")
  doc.setFontSize(7.4)
  doc.text("Description", TABLE_LEFT + 2, y + 12)
  doc.setLineWidth(0.5)
  doc.line(TABLE_LEFT, y + 18, TABLE_RIGHT, y + 18)
  y += 18

  for (const rows of displayedGroups) {
    y = drawGroup(doc, y, rows, lines, input.currency, sumRows(input.invoice, rows), rowHeight)
  }
  for (const row of displayedTaxAndDiscountRows) {
    y = drawInvoiceRow(doc, y, invoiceLineLabel(row.key), lines[row.key], input.currency, 18, true)
  }

  const totalHeight = 19
  doc.setDrawColor(BLACK)
  doc.setLineWidth(1.2)
  doc.line(TABLE_LEFT, y, TABLE_RIGHT, y)
  doc.setFont("helvetica", "bold")
  doc.setFontSize(7.6)
  doc.text("Total", SUBTOTAL_LABEL_X, y + 13, { align: "right" })
  drawMoney(doc, y, invoiceTotal(input.invoice), input.currency, true, 13)
  y += totalHeight
  doc.setLineWidth(1.2)
  doc.line(TABLE_LEFT, y, TABLE_RIGHT, y)
  if (actualTableTop !== tableTop) {
    doc.setFont("helvetica", "normal")
    doc.setFontSize(6.5)
    doc.text(input.invoice.projectIdLabel || input.projectId || "Invoice", TABLE_RIGHT, 54, { align: "right" })
  }
  return y
}

function drawGroup(
  doc: JsPdfDocument,
  y: number,
  rows: InvoiceRow[],
  lines: InvoiceRecord["lines"],
  currency: Currency,
  subtotal: number,
  rowHeight: number
) {
  y += 10
  for (const row of rows) {
    y = drawInvoiceRow(doc, y, invoiceLineLabel(row.key), lines[row.key], currency, rowHeight, row.key !== "equipmentTax" && row.key !== "miscellaneousExpenses")
  }
  doc.setFont("helvetica", "bold")
  doc.setFontSize(7.2)
  doc.text("Sub Total", SUBTOTAL_LABEL_X, y + 11, { align: "right" })
  drawMoney(doc, y, subtotal, currency, true, 11)
  doc.setDrawColor(BLACK)
  doc.setLineWidth(0.7)
  doc.line(TABLE_LEFT, y + 15, TABLE_RIGHT, y + 15)
  return y + 25
}

function drawInvoiceRow(
  doc: JsPdfDocument,
  y: number,
  label: string,
  amount: number,
  currency: Currency,
  height: number,
  bold = false
) {
  doc.setFont("helvetica", bold ? "bold" : "normal")
  doc.setFontSize(7.2)
  const baseline = Math.min(height - 5, 14)
  doc.text(label, TABLE_LEFT + 2, y + baseline, { maxWidth: SUBTOTAL_LABEL_X - TABLE_LEFT - 12 })
  drawMoney(doc, y, amount, currency, bold, baseline)
  doc.setDrawColor(ROW_GREY)
  doc.setLineWidth(0.35)
  doc.line(TABLE_LEFT, y + height, TABLE_RIGHT, y + height)
  return y + height
}

function drawMoney(doc: JsPdfDocument, y: number, amount: number, currency: Currency, bold = false, baseline = 10) {
  doc.setFont("helvetica", bold ? "bold" : "normal")
  doc.setFontSize(7.2)
  doc.text(printMoney(amount, currency), AMOUNT_RIGHT_X, y + baseline, { align: "right" })
}

function drawPaymentFooter(doc: JsPdfDocument, tableBottom: number) {
  const needsNewPage = tableBottom > 718
  if (needsNewPage) doc.addPage()
  const y = needsNewPage ? 670 : Math.max(tableBottom + 24, 670)
  const lines: Array<[string, boolean]> = [
    ["Make all checks payable to", false],
    ["Demo Event Services LLC", false],
    ["123 Example Avenue, Suite 100, Springfield, WA 98000", false],
    ["PAYMENT DUE 15 DAYS FROM DATE OF INVOICE", true],
    ["Overdue accounts subject to a service charge of 10% per month.", false],
  ]
  let lineY = y
  for (const [line, bold] of lines) {
    doc.setFont("helvetica", bold ? "bold" : "normal")
    doc.setFontSize(bold ? 7.2 : 6.8)
    doc.text(line, PAGE_WIDTH / 2, lineY, { align: "center" })
    lineY += 12
  }
}

function sumRows(invoice: InvoiceRecord, rows: InvoiceRow[]) {
  return rows.reduce((sum, row) => sum + invoice.lines[row.key], 0)
}

function nonZeroInvoiceRows(rows: InvoiceRow[], lines: InvoiceRecord["lines"]) {
  const displayedKeys = new Set(nonZeroInvoiceLineKeys(rows.map((row) => row.key), lines))
  return rows.filter((row) => displayedKeys.has(row.key))
}

function invoiceBillToLines(doc: JsPdfDocument, value: string | null) {
  if (!value) return []
  return value.split(/\r?\n/).flatMap((line) => {
    const trimmedRight = line.replace(/\s+$/, "")
    return trimmedRight ? doc.splitTextToSize(trimmedRight, 185) as string[] : [""]
  })
}

function printMoney(value: number, currency: Currency) {
  const symbol = currency === "GBP" ? "£" : "$"
  if (Math.abs(value) < 0.005) return `${symbol} -`
  const formatted = new Intl.NumberFormat(currency === "GBP" ? "en-GB" : "en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(value))
  return value < -0.004 ? `(${symbol}${formatted})` : `${symbol}${formatted}`
}

function formatPdfDate(value: string) {
  const date = new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return value || "-"
  return `${date.getMonth() + 1}/${date.getDate()}/${date.getFullYear()}`
}

function safeFilePart(value: string) {
  return value.trim().replace(/[^a-z0-9._-]+/gi, "-").replace(/^-+|-+$/g, "") || "draft"
}

async function loadImageDataUrl(path: string) {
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
