import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const breakdownModule = loadBreakdownModule()
const pdfModule = loadPdfModule()
const requireNode = createRequire(import.meta.url)

test("breakdown data mirrors the area workbook and hides empty detail rows", () => {
  const totals = fixtureTotals()
  const data = breakdownModule.buildEstimateBreakdownData(totals, "Acme Events")
  const rows = breakdownModule.visibleBreakdownRows(data)

  assert.deepEqual(JSON.parse(JSON.stringify(data.areas)), [
    { id: "mgmt", code: "MGMT", name: "Management" },
    { id: "bo", code: "BO", name: "Breakouts" },
  ])
  assert.equal(rows.some((row) => row.id === "inventory"), false)
  assert.equal(rows.some((row) => row.id === "shipping"), false)
  assert.equal(rows.find((row) => row.id === "expenses-section").label, "Expenses")
  assert.equal(rows.find((row) => row.id === "expense-total").label, "Expenses Total")
  assert.equal(rows.some((row) => row.label === "Logistics"), false)
  assert.equal(rows.find((row) => row.id === "onsite-support").values.mgmt, 40_968)
  assert.equal(rows.find((row) => row.id === "onsite-support").values.bo, 32_640)
  assert.equal(
    breakdownModule.breakdownRowTotal(rows.find((row) => row.id === "onsite-support"), data.areas),
    73_608
  )
  assert.equal(rows.at(-1).id, "project-total")
  assert.equal(breakdownModule.breakdownRowTotal(rows.at(-1), data.areas), 116_778)
})

test("breakdown PDF uses a dedicated filename and keeps all areas on one page", () => {
  assert.equal(pdfModule.estimateBreakdownPdfFilename({ projectId: "26-AE-SUMMIT" }), "26-AE-SUMMIT-breakdown.pdf")
  assert.equal(pdfModule.estimateBreakdownPdfFilename({ projectId: "" }), "estimate-breakdown.pdf")

  const fewAreas = pdfModule.buildBreakdownPdfLayout(3)
  const manyAreas = pdfModule.buildBreakdownPdfLayout(11)
  assert.equal(fewAreas.pageWidth, 792)
  assert.equal(fewAreas.pageHeight, 612)
  assert.ok(fewAreas.areaWidth > 150)
  assert.equal(manyAreas.pageWidth, 1_330)
  assert.equal(manyAreas.pageHeight, 612)
  assert.equal(manyAreas.areaWidth, 90)
})

test("breakdown PDF preserves readable area columns as the page grows", () => {
  assert.equal(pdfModule.buildBreakdownPdfLayout(0).pageWidth, 792)
  assert.equal(pdfModule.buildBreakdownPdfLayout(1).pageWidth, 792)
  assert.equal(pdfModule.buildBreakdownPdfLayout(5).pageWidth, 792)
  assert.equal(pdfModule.buildBreakdownPdfLayout(6).pageWidth, 880)
  assert.equal(pdfModule.buildBreakdownPdfLayout(16).pageWidth, 1_780)
  assert.equal(pdfModule.buildBreakdownPdfLayout(16).areaWidth, 90)
  assert.equal(pdfModule.buildBreakdownPdfLayout(Number.NaN).pageWidth, 792)
})

test("breakdown PDF renders every area on one custom-width page", async () => {
  const totals = fixtureTotals()
  const areaTemplate = totals.areas[0]
  totals.areas = Array.from({ length: 11 }, (_, index) => {
    const areaId = `area-${index + 1}`
    return {
      ...areaTemplate,
      areaId,
      area: {
        ...areaTemplate.area,
        id: areaId,
        code: `A${index + 1}`,
        name: `Area ${index + 1}`,
      },
    }
  })
  totals.taxBreakdown = totals.areas.map(() => ({ equipmentTax: 0, laborTax: 0 }))

  const doc = await pdfModule.buildEstimateBreakdownPdf({
    customerName: "Acme Events",
    projectName: "Wide matrix",
    projectId: "26-AE-WIDE",
    priceBookLabel: "ACME FY27",
    totals,
    currency: "USD",
  })

  assert.equal(doc.getNumberOfPages(), 1)
  assert.equal(doc.internal.pageSize.getWidth(), 1_330)
  assert.equal(doc.internal.pageSize.getHeight(), 612)
})

test("shipping tax is an estimate-level breakdown row with no area allocation", () => {
  const totals = fixtureTotals()
  totals.taxModelVersion = 4
  totals.shippingTaxRate = 2
  totals.shippingTax = 20
  const data = breakdownModule.buildEstimateBreakdownData(totals, "Acme Events")
  const row = data.rows.find((candidate) => candidate.id === "shipping-tax")

  assert.equal(row.total, 20)
  assert.equal(row.values, undefined)
})

test("breakdown adjustments follow the customer estimate labels and order", () => {
  const totals = fixtureTotals()
  totals.taxModelVersion = 4
  totals.shippingTaxRate = 1
  totals.shippingTax = 20
  totals.eventDiscountRate = 0.02
  totals.eventDiscount = 100
  totals.overallProjectTaxRate = 2
  totals.overallProjectTax = 200
  totals.taxBreakdown = [
    { laborRate: 2, laborTax: 10, equipmentRate: 2.5, equipmentTax: 5 },
  ]
  const data = breakdownModule.buildEstimateBreakdownData(totals, "Acme Events")
  const rows = data.rows.filter((row) => row.tone === "tax")

  assert.deepEqual(Array.from(rows, (row) => `${row.id}:${row.label}`), [
    "labor-tax:Labor Tax (2%)",
    "rental-sales-tax:Rental Sales Tax (2.5%)",
    "shipping-tax:Shipping Tax (1%)",
    "event-discount:Acme Events Discount (2%)",
    "overall-project-tax:Overall Project Tax (2%)",
  ])
})

test("the Breakdown tab builds the workbook PDF instead of the client estimate PDF", () => {
  const source = readFileSync(new URL("../src/components/estimate-workspace.tsx", import.meta.url), "utf8")
  assert.match(source, /buildEstimateBreakdownPdf\(buildInput\)/)
  assert.match(source, /estimateBreakdownPdfFilename\(buildInput\)/)
  assert.doesNotMatch(source, /buildClientEstimatePdf/)
})

function fixtureTotals() {
  const area = (id, code, name) => ({ id, code, name, ispCircuits: [] })
  const expense = (areaValue, transport, meals, lodging) => ({
    area: areaValue,
    transport,
    meals,
    lodging,
    misc: 0,
    total: transport + meals + lodging,
  })
  const mgmt = area("mgmt", "MGMT", "Management")
  const bo = area("bo", "BO", "Breakouts")

  return {
    areas: [
      {
        area: mgmt,
        areaId: "mgmt",
        projectMgmt: 680,
        inventory: 0,
        preEventConfig: 750,
        onsiteSupport: 40_968,
        postEventRecon: 1_576,
        equipment: 5_500,
        miscellaneous: { shipping: 0, isp: 0, supplies: 0 },
        supplies: 0,
        expense: expense(mgmt, 4_400, 4_128, 9_900),
        tax: { equipmentTax: 0, laborTax: 0, shippingTax: 0 },
        vendorSubtotal: 68_198,
        miscellaneousTotal: 0,
        eventDiscount: 0,
        eventTotal: 68_198,
      },
      {
        area: bo,
        areaId: "bo",
        projectMgmt: 0,
        inventory: 0,
        preEventConfig: 0,
        onsiteSupport: 32_640,
        postEventRecon: 0,
        equipment: 0,
        miscellaneous: { shipping: 0, isp: 0, supplies: 0 },
        supplies: 0,
        expense: expense(bo, 4_400, 3_440, 8_100),
        tax: { equipmentTax: 0, laborTax: 0, shippingTax: 0 },
        vendorSubtotal: 48_580,
        miscellaneousTotal: 0,
        eventDiscount: 0,
        eventTotal: 48_580,
      },
    ],
    taxBreakdown: [
      { equipmentTax: 0, laborTax: 0 },
      { equipmentTax: 0, laborTax: 0 },
    ],
    vendorSubtotal: 116_778,
    miscellaneousTotal: 0,
    shipping: 0,
    supplies: 0,
    isp: 0,
    shippingTax: 0,
    eventDiscount: 0,
    overallProjectTax: 0,
    eventTotal: 116_778,
  }
}

function loadBreakdownModule() {
  const source = readFileSync(new URL("../src/lib/estimate-breakdown.ts", import.meta.url), "utf8")
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const loaded = { exports: {} }
  new vm.Script(output).runInContext(vm.createContext({
    module: loaded,
    exports: loaded.exports,
    require: (id) => {
      if (id === "@/lib/client-estimate-pdf") {
        return { buildClientEstimateSummaryRows: mockSummaryRows }
      }
      if (id === "@/lib/estimate-totals") {
        return {
          eventDiscountLabel: (customer, rate) => `${customer} Discount (${rate * 100}%)`,
          VENDOR_SHIPPING_TAX_LABEL: "Shipping Tax (CA Only)",
          ispSupplierTotals: () => [],
          overallProjectTaxLabel: (rate) => `Overall Project Tax (WA Only - ${rate}%)`,
          roundCurrency: (value) => Math.round((value + Number.EPSILON) * 100) / 100,
          shippingTaxLabel: (rate) => `Shipping Tax (${rate}%)`,
        }
      }
      return {}
    },
  }))
  return loaded.exports
}

function mockSummaryRows(totals, customerName) {
  const labels = (label, rateKey, taxKey) => {
    const rates = [...new Set(totals.taxBreakdown.filter((area) => area[taxKey] > 0).map((area) => area[rateKey]))]
    return rates.length ? `${label} (${rates.map((rate) => `${rate}%`).join(" / ")})` : label
  }
  const laborTax = totals.taxBreakdown.reduce((sum, area) => sum + (area.laborTax ?? 0), 0)
  const equipmentTax = totals.taxBreakdown.reduce((sum, area) => sum + (area.equipmentTax ?? 0), 0)
  return [
    ...(laborTax ? [{ id: "labor-tax", label: labels("Labor Tax", "laborRate", "laborTax"), amount: laborTax, group: "adjustment" }] : []),
    ...(equipmentTax ? [{ id: "rental-sales-tax", label: labels("Rental Sales Tax", "equipmentRate", "equipmentTax"), amount: equipmentTax, group: "adjustment" }] : []),
    ...(totals.shippingTax ? [{ id: "shipping-tax", label: `Shipping Tax (${totals.shippingTaxRate}%)`, amount: totals.shippingTax, group: "adjustment" }] : []),
    ...(totals.eventDiscount ? [{ id: "event-discount", label: `${customerName} Discount (${totals.eventDiscountRate * 100}%)`, amount: -totals.eventDiscount, group: "adjustment" }] : []),
    ...(totals.overallProjectTax ? [{ id: "overall-project-tax", label: `Overall Project Tax (${totals.overallProjectTaxRate}%)`, amount: totals.overallProjectTax, group: "adjustment" }] : []),
    { id: "project-total", label: "Project Total", amount: totals.eventTotal, group: "total" },
  ]
}

function loadPdfModule() {
  const source = readFileSync(new URL("../src/lib/estimate-breakdown-pdf.ts", import.meta.url), "utf8")
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const loaded = { exports: {} }
  new vm.Script(output, {
    importModuleDynamically: (specifier) => import(specifier),
  }).runInContext(vm.createContext({
    module: loaded,
    exports: loaded.exports,
    require: (id) => {
      if (id === "@/lib/estimate-breakdown") return breakdownModule
      if (id === "jspdf") return requireNode("jspdf")
      return {}
    },
  }))
  return loaded.exports
}
