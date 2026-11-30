import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const { buildClientEstimateDocumentData, clientEstimatePdfFilename } = loadModule()

test("estimate PDF filenames stay project-scoped for all areas", () => {
  assert.equal(clientEstimatePdfFilename({ projectId: "26-AE-SUMMIT" }), "26-AE-SUMMIT-estimate.pdf")
  assert.equal(clientEstimatePdfFilename({ projectId: "26-AE-SUMMIT", areaCode: "  " }), "26-AE-SUMMIT-estimate.pdf")
})

test("single-area estimate PDF filenames include the sanitized area code", () => {
  assert.equal(
    clientEstimatePdfFilename({ projectId: "26-AE-SUMMIT", areaCode: "BO" }),
    "26-AE-SUMMIT-BO-estimate.pdf"
  )
  assert.equal(
    clientEstimatePdfFilename({ projectId: "26-AE-SUMMIT", areaCode: "Harbor / Expo" }),
    "26-AE-SUMMIT-Harbor-Expo-estimate.pdf"
  )
})

test("customer estimate documents use the new labels and bottom-summary order", () => {
  const data = buildClientEstimateDocumentData({
    areas: [{
      area: { equipment: [{ id: "rental", name: "Switch", detail: "1 each", value: 25 }] },
      projectMgmt: 20,
      inventory: 10,
      preEventConfig: 15,
      onsiteSupport: 55,
    }],
    expenseBreakdown: [{ transport: 20, meals: 10, lodging: 5, misc: 2 }],
    taxBreakdown: [{
      laborRate: 2,
      laborTax: 5,
      equipmentRate: 2.5,
      equipmentTax: 2,
      shippingRate: 3,
      shippingTax: 4,
    }],
    labor: 70,
    planning: 30,
    postEventRecon: 10,
    expenses: 37,
    equipment: 25,
    shipping: 10,
    isp: 3,
    shippingTax: 4,
    supplies: 4,
    miscellaneousTotal: 17,
    eventDiscountRate: 0.02,
    eventDiscount: 3,
    overallProjectTaxRate: 5,
    overallProjectTax: 9,
    eventTotal: 206,
  }, "Acme Events")

  assert.equal(data.tableTitle, "Event Consulting")
  assert.deepEqual(
    Array.from(data.technicalSupport.lines, (line) => line.label),
    ["Pre-Event Support", "Onsite Support", "Post-Event Reconciliation"]
  )
  assert.equal(data.hardwareRentals.title, "Hardware Rentals")
  assert.equal(data.shippingSuppliesIsp.lines[1].label, "Supplies")
  assert.equal(data.expenses.title, "Expenses")
  assert.deepEqual(Array.from(data.expenses.lines, (line) => line.label), ["Transportation", "Meals", "Lodging", "Misc."])
  assert.deepEqual(
    Array.from(data.summaryRows, (row) => row.label),
    [
      "Event Consulting",
      "Hardware Rentals",
      "Shipping / Supplies / ISP Circuits",
      "Expenses",
      "Labor Tax (2%)",
      "Rental Sales Tax (2.5%)",
      "Shipping Tax (3%)",
      "Acme Events Discount (2%)",
      "Overall Project Tax (5%)",
      "Project Total",
    ]
  )
  assert.equal(
    data.summaryRows
      .filter((row) => row.id !== "project-total")
      .reduce((sum, row) => sum + row.amount, 0),
    206
  )
  assert.deepEqual(
    Array.from(data.summaryRows, (row) => row.group),
    ["category", "category", "category", "category", "adjustment", "adjustment", "adjustment", "adjustment", "adjustment", "total"]
  )
})

test("customer estimate documents omit unused reconciliation, equipment rentals, and ISP circuits", () => {
  const data = buildClientEstimateDocumentData({
    areas: [],
    expenseBreakdown: [],
    taxBreakdown: [],
    labor: 0,
    planning: 0,
    postEventRecon: 0,
    expenses: 0,
    equipment: 0,
    shipping: 0,
    isp: 0,
    shippingTax: 0,
    supplies: 0,
    miscellaneousTotal: 0,
    eventDiscountRate: 0,
    eventDiscount: 0,
    overallProjectTaxRate: 0,
    overallProjectTax: 0,
    eventTotal: 0,
  }, "Customer")

  assert.deepEqual(
    Array.from(data.summaryRows, (row) => row.label),
    [
      "Event Consulting",
      "Shipping / Supplies",
      "Expenses",
      "Project Total",
    ]
  )
  assert.deepEqual(
    Array.from(data.technicalSupport.lines, (line) => line.label),
    ["Pre-Event Support", "Onsite Support"]
  )
  assert.equal(data.hardwareRentals.lines.length, 0)
  assert.equal(data.shippingSuppliesIsp.title, "Shipping / Supplies")
  assert.equal(data.shippingSuppliesIsp.lines.some((line) => /ISP Circuits/.test(line.label)), false)
  assert.ok(data.summaryRows.slice(0, 3).every((row) => row.zeroDash))
})

test("tax-free customer documents suppress stale tax amounts", () => {
  const data = buildClientEstimateDocumentData({
    areas: [],
    expenseBreakdown: [],
    taxBreakdown: [{ laborRate: 10, laborTax: 50, equipmentRate: 20, equipmentTax: 25 }],
    taxesEnabled: false,
    labor: 500,
    planning: 0,
    postEventRecon: 0,
    expenses: 100,
    equipment: 125,
    shipping: 10,
    isp: 0,
    shippingTax: 3,
    supplies: 0,
    miscellaneousTotal: 10,
    eventDiscountRate: 0.02,
    eventDiscount: 12,
    overallProjectTaxRate: 40,
    overallProjectTax: 310,
    eventTotal: 723,
  }, "UK Customer")

  assert.deepEqual(
    Array.from(data.summaryRows, (row) => row.label),
    [
      "Event Consulting",
      "Hardware Rentals",
      "Shipping / Supplies",
      "Expenses",
      "UK Customer Discount (2%)",
      "Project Total",
    ]
  )
})

test("all-area customer estimates combine matching rental equipment", () => {
  const areas = [
    equipmentArea("management", [
      equipmentLine("wifi-management", "wifi-access-point", "Wi-Fi Access Point", 2, 400),
      equipmentLine("sd-wan-management", "sd-wan-pair", "SD-WAN Appliance Pair", 1, 2800),
    ]),
    equipmentArea("breakouts", [
      equipmentLine("wifi-breakouts", "wifi-access-point", "Wi-Fi Access Point", 3, 400),
      equipmentLine("sd-wan-breakouts", "sd-wan-pair", "SD-WAN Appliance Pair", 2, 2800),
    ]),
  ]
  const totals = equipmentDocumentTotals(areas, 10400)

  const data = buildClientEstimateDocumentData(totals, "Acme Events", {
    currency: "USD",
    aggregateEquipment: true,
  })

  assert.deepEqual(
    Array.from(data.hardwareRentals.lines, (line) => [line.label, line.amount]),
    [
      ["Wi-Fi Access Point (5 @ $400)", 2000],
      ["SD-WAN Appliance Pair (3 @ $2,800)", 8400],
    ]
  )
  assert.equal(data.hardwareRentals.lines.reduce((sum, line) => sum + line.amount, 0), 10400)
})

test("single-area customer estimates preserve rental lines and separate different rates", () => {
  const areas = [
    equipmentArea("management", [
      equipmentLine("wifi-standard", "wifi-standard", "Wi-Fi Access Point", 2, 300),
      equipmentLine("wifi-custom", "wifi-custom", "Wi-Fi Access Point", 1, 360),
    ]),
  ]
  const totals = equipmentDocumentTotals(areas, 960)

  const ungrouped = buildClientEstimateDocumentData(totals, "Acme Events", {
    currency: "GBP",
    aggregateEquipment: false,
  })
  const grouped = buildClientEstimateDocumentData(totals, "Acme Events", {
    currency: "GBP",
    aggregateEquipment: true,
  })

  assert.deepEqual(
    Array.from(ungrouped.hardwareRentals.lines, (line) => line.label),
    ["Wi-Fi Access Point (2 @ £300)", "Wi-Fi Access Point (1 @ £360)"]
  )
  assert.equal(grouped.hardwareRentals.lines.length, 2)
})

test("print and read-only documents consume the shared customer-document mapping", () => {
  for (const path of [
    "../src/components/workspace/client-print-document.tsx",
    "../src/components/workspace/read-only-estimate-view.tsx",
  ]) {
    const source = readFileSync(new URL(path, import.meta.url), "utf8")
    assert.match(source, /buildClientEstimateDocumentData/)
  }
})

function loadModule() {
  const source = readFileSync(new URL("../src/lib/client-estimate-pdf.ts", import.meta.url), "utf8")
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const pdfModule = { exports: {} }
  new vm.Script(output).runInContext(vm.createContext({
    module: pdfModule,
    exports: pdfModule.exports,
    require: (id) => {
      if (id === "@/lib/estimate-totals") {
        return {
          eventDiscountLabel: (customer, rate) => `${customer || "Customer"} Discount (${rate * 100}%)`,
          VENDOR_SHIPPING_TAX_LABEL: "Shipping Tax (CA Only)",
          ispSupplierTotals: () => [],
          overallProjectTaxLabel: (rate) => `Overall Project Tax (WA Only - ${rate}%)`,
          roundCurrency: (value) => Math.round((value + Number.EPSILON) * 100) / 100,
        }
      }
      if (id === "@/lib/customer-assets") {
        return { equipmentLineDisplayDetail: testEquipmentLineDisplayDetail }
      }
      return {}
    },
  }))
  return pdfModule.exports
}

function equipmentLine(id, catalogItemId, name, quantity, unitPrice) {
  return {
    id,
    catalogItemId,
    name,
    quantity,
    unitPrice,
    detail: `${quantity} @ $${unitPrice}`,
    value: quantity * unitPrice,
  }
}

function equipmentArea(id, equipment) {
  return {
    area: { id, equipment },
    projectMgmt: 0,
    inventory: 0,
    preEventConfig: 0,
    onsiteSupport: 0,
  }
}

function equipmentDocumentTotals(areas, equipment) {
  return {
    areas,
    expenseBreakdown: [],
    taxBreakdown: [],
    labor: 0,
    planning: 0,
    postEventRecon: 0,
    expenses: 0,
    equipment,
    shipping: 0,
    isp: 0,
    shippingTax: 0,
    supplies: 0,
    miscellaneousTotal: 0,
    eventDiscountRate: 0,
    eventDiscount: 0,
    overallProjectTaxRate: 0,
    overallProjectTax: 0,
    eventTotal: equipment,
  }
}

function testEquipmentLineDisplayDetail(item, currency) {
  if (Number.isFinite(item.quantity) && Number.isFinite(item.unitPrice)) {
    const symbol = currency === "GBP" ? "£" : "$"
    return `${item.quantity} @ ${symbol}${Number(item.unitPrice).toLocaleString("en-US")}`
  }
  return item.detail || "-"
}
