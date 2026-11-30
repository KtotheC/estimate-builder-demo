import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const estimateTotals = loadSimpleModule("../src/lib/estimate-totals.ts")
const dates = loadSimpleModule("../src/lib/dates.ts")
const { buildEstimateMonthlyValueAllocations } = loadAllocationModule(estimateTotals, dates)

test("monthly value follows staffing dates and area first/final on-site months", () => {
  const area = buildArea()
  const draft = buildDraft(area, {
    "0_0": "TR",
    "0_1": "OS",
    "0_2": "OS",
  })
  const totals = buildTotals(draft)
  const allocation = buildEstimateMonthlyValueAllocations(draft, totals)

  assert.equal(totals.eventTotal, 1892)
  assert.deepEqual(JSON.parse(JSON.stringify(allocation)), [
    { monthKey: "2026-07", amount: 100 },
    { monthKey: "2026-08", amount: 1792 },
  ])
  assert.equal(sum(allocation), totals.eventTotal)
})

test("monthly value distributes global overall tax and preserves the exact target total", () => {
  const area = buildArea()
  const draft = {
    ...buildDraft(area, {
      "0_0": "OS",
      "0_1": "OS",
      "0_2": "OS",
    }),
    overallProjectTaxRate: 2,
  }
  const totals = buildTotals(draft)
  const allocation = buildEstimateMonthlyValueAllocations(draft, totals, totals.eventTotal + 0.01)

  assert.equal(totals.overallProjectTax, 39.84)
  assert.equal(sum(allocation), totals.eventTotal + 0.01)
  assert.deepEqual(JSON.parse(JSON.stringify(allocation.map((entry) => entry.monthKey))), ["2026-07", "2026-08"])
})

test("monthly value falls back to the project start month when an area has no staffing", () => {
  const area = buildArea()
  const draft = buildDraft(area, {})
  const totals = buildTotals(draft)
  const allocation = buildEstimateMonthlyValueAllocations(draft, totals)

  assert.deepEqual(JSON.parse(JSON.stringify(allocation)), [
    { monthKey: "2026-07", amount: totals.eventTotal },
  ])
})

function buildArea() {
  return {
    id: "area-tour",
    name: "Tour Stop",
    code: "TOUR",
    open: true,
    positions: [{
      id: "role-tech",
      name: "Technician",
      category: "Technical support",
      rate: 200,
      trRate: 100,
      osRate: 200,
    }],
    planning: { pre: 0, pm: 1, inv: 1, recon: 1 },
    equipment: [{ id: "equipment", name: "Switch", detail: "", value: 1000 }],
    customerEquipment: [],
    miscellaneous: { shipping: 100, isp: 0, supplies: 0 },
    ispCircuits: [],
    expenseMiscFlat: 0,
  }
}

function buildDraft(area, areaCodes) {
  return {
    startDate: "2026-07-31",
    endDate: "2026-08-02",
    areas: [area],
    codes: { [area.id]: areaCodes },
    expRatesAll: { transport: 10, meals: 5, lodging: 20, misc: 2 },
    expRatesArea: {},
    taxRatesArea: {},
    taxModelVersion: 4,
    laborTaxRate: 0,
    equipmentTaxRate: 0,
    shippingTaxRate: 0,
    overallProjectTaxRate: 0,
    priceBookSnapshot: {
      id: "price-book",
      customerId: "customer",
      label: "FY27",
      status: "active",
      currency: "USD",
      planningRates: { pre: 25, pm: 100, inv: 50, recon: 75 },
      expenseTaxRate: 0,
      eventDiscountRate: 0,
      customerOwnedEquipmentEnabled: false,
    },
  }
}

function buildTotals(draft) {
  return estimateTotals.buildEstimateTotals({
    areas: draft.areas,
    codes: draft.codes,
    dayCount: 3,
    priceBook: draft.priceBookSnapshot,
    expenseBaseRates: draft.expRatesAll,
    expenseOverridesByArea: draft.expRatesArea,
    taxRatesByArea: draft.taxRatesArea,
    taxModelVersion: draft.taxModelVersion,
    laborTaxRate: draft.laborTaxRate,
    equipmentTaxRate: draft.equipmentTaxRate,
    shippingTaxRate: draft.shippingTaxRate,
    overallProjectTaxRate: draft.overallProjectTaxRate,
  })
}

function sum(allocation) {
  return Math.round(allocation.reduce((total, entry) => total + entry.amount, 0) * 100) / 100
}

function loadSimpleModule(relativePath) {
  const source = readFileSync(new URL(relativePath, import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const compiledModule = { exports: {} }
  const context = vm.createContext({ console, exports: compiledModule.exports, module: compiledModule, Intl, Date, Math, Number, String })
  new vm.Script(outputText, { filename: relativePath }).runInContext(context)
  return compiledModule.exports
}

function loadAllocationModule(estimateTotalsModule, datesModule) {
  const source = readFileSync(new URL("../src/lib/estimate-monthly-allocation.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const compiledModule = { exports: {} }
  const context = vm.createContext({
    console,
    exports: compiledModule.exports,
    module: compiledModule,
    require: (id) => {
      if (id === "@/lib/estimate-totals") return estimateTotalsModule
      if (id === "@/lib/dates") return datesModule
      return {}
    },
  })
  new vm.Script(outputText, { filename: "estimate-monthly-allocation.cjs" }).runInContext(context)
  return compiledModule.exports
}

