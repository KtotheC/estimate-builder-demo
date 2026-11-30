import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const {
  emptyInvoiceLines,
  invoiceLinesFromEstimate,
  invoiceLineDefinitions,
  invoiceLineLabel,
  invoiceSummary,
  invoiceTotal,
  nextInvoiceNumber,
  nextInvoiceSequence,
  nonZeroInvoiceLineKeys,
  normalizeInvoiceRecords,
  parseInvoiceAmount,
  remainingInvoiceLines,
  sumInvoiceLines,
} = loadModule()

test("invoice labels use the same customer-facing language in every renderer", () => {
  assert.equal(invoiceLineLabel("equipmentTax"), "Rental Sales Tax")
  assert.equal(invoiceLineLabel("shippingTax"), "Shipping Tax")
  assert.equal(invoiceLineLabel("laborTax"), "Labor Tax")
  assert.equal(invoiceLineLabel("overallProjectTax"), "Overall Project Tax")
  assert.equal(invoiceLineLabel("logistics"), "Logistics and Expenses")
  assert.equal(invoiceLineDefinitions.find((line) => line.key === "overallProjectTax")?.group, "tax")
  assert.equal(invoiceLineDefinitions.some((line) => /CA Only|WA Only/.test(line.label)), false)
})

test("invoice taxes and discounts share one explicit group", () => {
  const taxKeys = invoiceLineDefinitions
    .filter((line) => line.group === "tax")
    .map((line) => line.key)

  assert.deepEqual([...taxKeys], [
    "laborTax",
    "equipmentTax",
    "shippingTax",
    "eventDiscount",
    "overallProjectTax",
  ])
})

test("customer-facing invoice rows omit zero-value lines", () => {
  const lines = emptyInvoiceLines()
  lines.projectManagement = 1100
  lines.eventDiscount = -25

  assert.deepEqual(
    [...nonZeroInvoiceLineKeys(["projectManagement", "laborTax", "eventDiscount"], lines)],
    ["projectManagement", "eventDiscount"]
  )
})

test("invoice defaults match the estimate rollups to the cent", () => {
  const totals = buildTotals()
  const lines = invoiceLinesFromEstimate(totals)

  sameJson(lines, {
    projectManagement: 250,
    inventoryManagement: 50,
    technicalSupport: 600,
    equipmentRentals: 300,
    equipmentTax: 30,
    shipping: 40,
    shippingTax: 0,
    supplies: 50,
    ispCircuits: 60,
    logistics: 600,
    miscellaneousExpenses: 15,
    laborTax: 20,
    eventDiscount: -100,
    overallProjectTax: 0,
  })
  assert.equal(invoiceTotal({ lines }), totals.eventTotal)
})

test("miscellaneous expenses include the folded B&O amount", () => {
  const totals = buildTotals()
  totals.expenseBreakdown[0].misc = 12.35
  totals.expenseBreakdown[1].misc = 4.2

  assert.equal(invoiceLinesFromEstimate(totals).miscellaneousExpenses, 16.55)
})

test("customer-owned assets stay excluded because invoice defaults use vendor equipment totals", () => {
  const totals = buildTotals()
  totals.areas[0].area.customerEquipment = [{ value: 50000 }]

  assert.equal(invoiceLinesFromEstimate(totals).equipmentRentals, 300)
})

test("later invoices default each positive line to the uninvoiced remainder", () => {
  const estimate = invoiceLinesFromEstimate(buildTotals())
  const first = buildInvoice({ projectManagement: 100, shipping: 15 })
  const remaining = remainingInvoiceLines(estimate, [first])

  assert.equal(remaining.projectManagement, 150)
  assert.equal(remaining.shipping, 25)
})

test("remaining discount keeps its negative sign and clamps after it is fully invoiced", () => {
  const estimate = invoiceLinesFromEstimate(buildTotals())
  assert.equal(remainingInvoiceLines(estimate, [buildInvoice({ eventDiscount: -40 })]).eventDiscount, -60)
  assert.equal(remainingInvoiceLines(estimate, [buildInvoice({ eventDiscount: -120 })]).eventDiscount, 0)
})

test("positive remaining lines clamp at zero after over-invoicing", () => {
  const estimate = invoiceLinesFromEstimate(buildTotals())
  assert.equal(remainingInvoiceLines(estimate, [buildInvoice({ projectManagement: 300 })]).projectManagement, 0)
})

test("invoice summary exposes an over-invoiced negative remaining balance", () => {
  const invoice = buildInvoice({ projectManagement: 2000 })
  const summary = invoiceSummary(1900, [invoice])

  assert.equal(summary.invoiced, 2000)
  assert.equal(summary.remaining, -100)
})

test("line totals sum independently for each fixed key", () => {
  const totals = sumInvoiceLines([
    buildInvoice({ shipping: 10, eventDiscount: -2 }),
    buildInvoice({ shipping: 15, eventDiscount: -3 }),
  ])

  assert.equal(totals.shipping, 25)
  assert.equal(totals.eventDiscount, -5)
})

test("legacy invoice data normalizes missing lines to zero", () => {
  const normalized = normalizeInvoiceRecords([{ id: "invoice-1", lines: { shipping: 125 } }])

  assert.equal(normalized.length, 1)
  assert.equal(normalized[0].lines.shipping, 125)
  assert.equal(normalized[0].lines.projectManagement, 0)
  assert.equal(normalized[0].lines.overallProjectTax, 0)
  assert.equal(normalized[0].note, "")
  assert.equal(normalized[0].customerAddress, "")
  assert.equal(normalizeInvoiceRecords(null).length, 0)
})

test("invoice customer addresses normalize and remain invoice-owned", () => {
  const normalized = normalizeInvoiceRecords([{
    id: "invoice-address",
    customerAddress: "Acme Events Inc.\n100 Example Street\nSpringfield, WA 98000",
    lines: {},
  }])

  assert.equal(
    normalized[0].customerAddress,
    "Acme Events Inc.\n100 Example Street\nSpringfield, WA 98000"
  )
})

test("invoice notes use the estimate note normalization contract", () => {
  const normalized = normalizeInvoiceRecords([{
    id: "invoice-note",
    note: `  Payment note\n${"x".repeat(500)}`,
    lines: {},
  }])

  assert.equal(normalized[0].note.length, 400)
  assert.equal(normalized[0].note.startsWith("  Payment note\n"), true)
})

test("overall project tax is a positive invoice line after discount", () => {
  const totals = buildTotals()
  totals.overallProjectTax = 95.75
  totals.eventTotal += 95.75
  const lines = invoiceLinesFromEstimate(totals)

  assert.equal(lines.eventDiscount, -100)
  assert.equal(lines.overallProjectTax, 95.75)
  assert.equal(invoiceTotal({ lines }), totals.eventTotal)
})

test("invoice numbering increments the highest numeric number and ignores labels", () => {
  assert.equal(nextInvoiceNumber([]), "")
  assert.equal(nextInvoiceNumber([buildInvoice({}, { number: "Draft" })]), "")
  assert.equal(nextInvoiceNumber([
    buildInvoice({}, { number: "49445" }),
    buildInvoice({}, { number: "49497" }),
    buildInvoice({}, { number: "Pending" }),
  ]), "49498")
})

test("invoice sequence labels continue past deleted or out-of-order invoices", () => {
  assert.equal(nextInvoiceSequence([
    buildInvoice({}, { projectIdLabel: "26-AE Invoice 3" }),
    buildInvoice({}, { projectIdLabel: "26-AE Invoice 1" }),
  ]), 4)
})

test("invoice amount parsing supports cents and explicit signed values", () => {
  assert.equal(parseInvoiceAmount("$1,250.75"), 1250.75)
  assert.equal(parseInvoiceAmount("-25.10"), 0)
  assert.equal(parseInvoiceAmount("-25.10", true), -25.1)
})

function buildInvoice(lineOverrides = {}, fieldOverrides = {}) {
  return {
    id: fieldOverrides.id ?? "invoice-1",
    number: fieldOverrides.number ?? "",
    date: "2026-07-15",
    providedFor: "Sam Patel",
    customerAddress: fieldOverrides.customerAddress ?? "",
    projectIdLabel: fieldOverrides.projectIdLabel ?? "26-AE Invoice 1",
    note: fieldOverrides.note ?? "",
    lines: { ...emptyInvoiceLines(), ...lineOverrides },
    createdAt: "2026-07-15T10:00:00.000Z",
    updatedAt: "2026-07-15T10:00:00.000Z",
  }
}

function buildTotals() {
  return {
    areas: [
      {
        projectMgmt: 100,
        inventory: 50,
        preEventConfig: 75,
        onsiteSupport: 300,
        area: { customerEquipment: [] },
      },
      {
        projectMgmt: 150,
        inventory: 0,
        preEventConfig: 0,
        onsiteSupport: 200,
        area: { customerEquipment: [] },
      },
    ],
    expenseBreakdown: [
      { transport: 40, meals: 100, lodging: 150, misc: 5 },
      { transport: 60, meals: 100, lodging: 150, misc: 10 },
    ],
    taxBreakdown: [
      { equipmentTax: 10, laborTax: 8, shippingTax: 0 },
      { equipmentTax: 20, laborTax: 12, shippingTax: 0 },
    ],
    postEventRecon: 25,
    equipment: 300,
    shipping: 40,
    shippingTax: 0,
    supplies: 50,
    isp: 60,
    eventDiscount: 100,
    overallProjectTax: 0,
    eventTotal: 1915,
  }
}

function sameJson(actual, expected, message) {
  assert.equal(JSON.stringify(actual), JSON.stringify(expected), message)
}

function loadModule() {
  const source = readFileSync(new URL("../src/lib/invoice-lines.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const compiledModule = { exports: {} }
  const context = vm.createContext({
    console,
    exports: compiledModule.exports,
    module: compiledModule,
    require(id) {
      if (id === "@/lib/estimate-totals") {
        return { roundCurrency: (value) => Math.round(value * 100) / 100 }
      }
      if (id === "@/lib/estimate-note") {
        return { normalizeEstimateNote: (value) => typeof value === "string" ? value.slice(0, 400) : "" }
      }
      throw new Error(`Unexpected import: ${id}`)
    },
  })
  new vm.Script(outputText, { filename: "invoice-lines.cjs" }).runInContext(context)
  return compiledModule.exports
}
