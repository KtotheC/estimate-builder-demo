import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const estimateTotals = loadEstimateTotals()
const {
  applyTaxRateToAreas,
  areaLabor,
  areaLaborByCodes,
  buildEstimateTotals,
  codeKey,
  auditEstimateTotals,
  eventDiscountLabel,
  VENDOR_SHIPPING_TAX_LABEL,
  ispSupplierTotals,
  normalizeDraftTaxModel,
  normalizeIspCircuits,
  overallProjectTaxLabel,
  roleRateForCode,
  roundCurrency,
  shippingTaxLabel,
} = estimateTotals
const { buildClientEstimateDocumentData } = loadClientEstimateDocumentData(estimateTotals)

test("event discount labels use the customer name with a generic fallback", () => {
  assert.equal(eventDiscountLabel("Acme Events", 0.03), "Acme Events Discount (3%)")
  assert.equal(eventDiscountLabel("Globex Corporation", 0.015), "Globex Corporation Discount (1.5%)")
  assert.equal(eventDiscountLabel("", 0.025), "Customer Discount (2.5%)")
})

test("tax labels identify the state-specific project and shipping taxes", () => {
  assert.equal(VENDOR_SHIPPING_TAX_LABEL, "Shipping Tax (CA Only)")
  assert.equal(shippingTaxLabel(7.25), "Shipping Tax (7.25%)")
  assert.equal(overallProjectTaxLabel(7.25), "Overall Project Tax (WA Only - 7.25%)")
})

test("totals use distinct TR and OS rates for the same role", () => {
  const area = buildArea({
    rate: 800,
    trRate: 999,
    osRate: 800,
  })
  const areaCodes = {
    [codeKey(0, 0)]: "TR",
    [codeKey(0, 1)]: "OS",
  }

  const totals = buildEstimateTotals({
    areas: [area],
    codes: { [area.id]: areaCodes },
    dayCount: 2,
    priceBook: buildPriceBook(),
    expenseBaseRates: zeroExpenseRates,
    expenseOverridesByArea: {},
    taxRatesByArea: {},
  })

  assert.equal(roleRateForCode(area.positions[0], "TR"), 999)
  assert.equal(roleRateForCode(area.positions[0], "OS"), 800)
  assert.equal(areaLaborByCodes(area, areaCodes, 2, ["TR"]), 999)
  assert.equal(areaLaborByCodes(area, areaCodes, 2, ["OS"]), 800)
  assert.equal(areaLabor(area, areaCodes, 2), 1799)
  assert.equal(totals.labor, 1799)
  assert.equal(totals.areas[0].onsiteSupport, 1799)
  assert.equal(totals.areas[0].onsiteLabor, 1799)
})

test("tax model v2 excludes travel labor while continuing to tax on-site labor", () => {
  const area = buildArea({ rate: 100, trRate: 80, osRate: 100 })
  const baseInput = {
    areas: [area],
    dayCount: 2,
    priceBook: buildPriceBook(),
    expenseBaseRates: zeroExpenseRates,
    expenseOverridesByArea: {},
    taxRatesByArea: { [area.id]: { labor: 10, equipment: 0 } },
    taxModelVersion: 2,
  }

  const travelOnly = buildEstimateTotals({
    ...baseInput,
    codes: { [area.id]: { [codeKey(0, 0)]: "TR" } },
  })
  const travelAndOnsite = buildEstimateTotals({
    ...baseInput,
    codes: { [area.id]: {
      [codeKey(0, 0)]: "TR",
      [codeKey(0, 1)]: "OS",
    } },
  })

  assert.equal(travelOnly.labor, 80)
  assert.equal(travelOnly.tax, 0)
  assert.equal(travelOnly.taxBreakdown[0].laborBase, 0)
  assert.equal(travelAndOnsite.labor, 180)
  assert.equal(travelAndOnsite.tax, 10)
  assert.equal(travelAndOnsite.taxBreakdown[0].laborBase, 100)
})

test("legacy tax model v1 keeps travel labor taxable", () => {
  const area = buildArea({ rate: 100, trRate: 80, osRate: 100 })
  const totals = buildEstimateTotals({
    areas: [area],
    codes: { [area.id]: { [codeKey(0, 0)]: "TR" } },
    dayCount: 1,
    priceBook: buildPriceBook(),
    expenseBaseRates: zeroExpenseRates,
    expenseOverridesByArea: {},
    taxRatesByArea: { [area.id]: { labor: 10, equipment: 0 } },
    taxModelVersion: 1,
  })

  assert.equal(totals.taxBreakdown[0].laborBase, 80)
  assert.equal(totals.tax, 8)
})

test("editable legacy taxes keep per-area rates and seed the bulk-fill controls", () => {
  const first = { ...buildArea({ rate: 0 }), id: "first" }
  const second = { ...buildArea({ rate: 0 }), id: "second" }
  const rates = {
    first: { labor: 0, equipment: 8, shipping: 0 },
    second: { labor: 7, equipment: 9, shipping: 6 },
  }

  const editable = normalizeDraftTaxModel({
    areas: [first, second],
    taxRatesByArea: rates,
    taxModelVersion: 2,
    snapshotLocked: false,
    laborTaxRate: 0,
    equipmentTaxRate: 0,
    shippingTaxRate: 0,
    overallProjectTaxRate: 0,
  })
  const locked = normalizeDraftTaxModel({
    areas: [first, second],
    taxRatesByArea: rates,
    taxModelVersion: 2,
    snapshotLocked: true,
    laborTaxRate: 0,
    equipmentTaxRate: 0,
    shippingTaxRate: 0,
    overallProjectTaxRate: 0,
  })

  assert.equal(editable.taxModelVersion, 4)
  assert.equal(editable.laborTaxRate, 7)
  assert.equal(editable.equipmentTaxRate, 8)
  assert.equal(editable.shippingTaxRate, 6)
  assert.equal(editable.taxRatesArea.first.labor, 0)
  assert.equal(editable.taxRatesArea.first.equipment, 8)
  assert.equal(editable.taxRatesArea.second.labor, 7)
  assert.equal(editable.taxRatesArea.second.equipment, 9)
  assert.equal(editable.taxRatesArea.first.shipping, 0)
  assert.equal(editable.taxRatesArea.second.shipping, 0)
  assert.equal(locked.taxModelVersion, 2)
  assert.equal(locked.taxRatesArea.first.equipment, 8)
  assert.equal(locked.taxRatesArea.second.labor, 7)
})

test("editable global-v3 drafts seed missing area rates without changing locked snapshots", () => {
  const area = buildArea({ rate: 0 })
  const editable = normalizeDraftTaxModel({
    areas: [area],
    taxRatesByArea: {},
    taxModelVersion: 3,
    snapshotLocked: false,
    laborTaxRate: 7,
    equipmentTaxRate: 8,
    shippingTaxRate: 6,
    overallProjectTaxRate: 2,
  })
  const locked = normalizeDraftTaxModel({
    areas: [area],
    taxRatesByArea: {},
    taxModelVersion: 3,
    snapshotLocked: true,
    laborTaxRate: 7,
    equipmentTaxRate: 8,
    shippingTaxRate: 6,
    overallProjectTaxRate: 2,
  })

  assert.equal(editable.taxRatesArea[area.id].labor, 7)
  assert.equal(editable.taxRatesArea[area.id].equipment, 8)
  assert.equal(editable.taxModelVersion, 4)
  assert.equal(editable.shippingTaxRate, 6)
  assert.equal(editable.taxRatesArea[area.id].shipping, 0)
  assert.equal(locked.taxRatesArea[area.id], undefined)
})

test("bulk tax fill updates every area while preserving the other per-area rate", () => {
  const first = { ...buildArea({ rate: 0 }), id: "first" }
  const second = { ...buildArea({ rate: 0 }), id: "second" }
  const rates = {
    first: { labor: 1, equipment: 8, shipping: 2 },
    second: { labor: 2, equipment: 9, shipping: 3 },
  }

  const laborFilled = applyTaxRateToAreas([first, second], rates, "labor", 7.5)
  const equipmentFilled = applyTaxRateToAreas([first, second], laborFilled, "equipment", 6.25)
  const shippingFilled = applyTaxRateToAreas([first, second], equipmentFilled, "shipping", 7.25)

  assert.equal(laborFilled.first.labor, 7.5)
  assert.equal(laborFilled.second.labor, 7.5)
  assert.equal(laborFilled.first.equipment, 8)
  assert.equal(laborFilled.second.equipment, 9)
  assert.equal(equipmentFilled.first.equipment, 6.25)
  assert.equal(equipmentFilled.second.equipment, 6.25)
  assert.equal(shippingFilled.first.shipping, 7.25)
  assert.equal(shippingFilled.second.shipping, 7.25)
  assert.equal(shippingFilled.first.labor, 7.5)
})

test("shipping tax applies by area only to Shipping", () => {
  const california = {
    ...buildArea({ rate: 0 }),
    id: "california",
    miscellaneous: { shipping: 125.25, isp: 900, supplies: 475 },
  }
  const washington = {
    ...buildArea({ rate: 0 }),
    id: "washington",
    miscellaneous: { shipping: 200, isp: 300, supplies: 500 },
  }
  const totals = buildEstimateTotals({
    areas: [california, washington],
    codes: { california: {}, washington: {} },
    dayCount: 1,
    priceBook: { ...buildPriceBook(), expenseTaxRate: 0 },
    expenseBaseRates: zeroExpenseRates,
    expenseOverridesByArea: {},
    taxRatesByArea: {
      california: { labor: 0, equipment: 0, shipping: 7.25 },
      washington: { labor: 0, equipment: 0, shipping: 0 },
    },
    taxModelVersion: 3,
  })

  assert.equal(totals.taxBreakdown[0].shippingBase, 125.25)
  assert.equal(totals.taxBreakdown[0].shippingTax, 9.08)
  assert.equal(totals.taxBreakdown[1].shippingTax, 0)
  assert.equal(totals.shippingTax, 9.08)
  assert.equal(totals.tax, 9.08)
  assert.equal(totals.eventTotal, 2509.33)
  assert.equal(auditEstimateTotals(totals).length, 0)
})

test("v4 shipping tax applies once to total Shipping without an area allocation", () => {
  const california = {
    ...buildArea({ rate: 0 }),
    id: "california",
    miscellaneous: { shipping: 125.25, isp: 900, supplies: 475 },
  }
  const washington = {
    ...buildArea({ rate: 0 }),
    id: "washington",
    miscellaneous: { shipping: 200, isp: 300, supplies: 500 },
  }
  const totals = buildEstimateTotals({
    areas: [california, washington],
    codes: { california: {}, washington: {} },
    dayCount: 1,
    priceBook: { ...buildPriceBook(), expenseTaxRate: 0 },
    expenseBaseRates: zeroExpenseRates,
    expenseOverridesByArea: {},
    taxRatesByArea: {
      california: { labor: 0, equipment: 0, shipping: 3 },
      washington: { labor: 0, equipment: 0, shipping: 9 },
    },
    taxModelVersion: 4,
    shippingTaxRate: 7.25,
  })

  assert.equal(totals.shipping, 325.25)
  assert.equal(totals.shippingTaxRate, 7.25)
  assert.equal(totals.taxBreakdown[0].shippingTax, 0)
  assert.equal(totals.taxBreakdown[1].shippingTax, 0)
  assert.equal(totals.shippingTax, 23.58)
  assert.equal(totals.tax, 23.58)
  assert.equal(totals.eventTotal, 2523.83)
  assert.equal(auditEstimateTotals(totals).length, 0)
})

test("v3 tax rates remain per area and round each city's tax independently", () => {
  const first = { ...buildArea({ rate: 0.05 }), id: "first" }
  const second = {
    ...buildArea({ rate: 0.05 }),
    id: "second",
    equipment: [{ id: "rental", name: "Rental", detail: "1 each", value: 0.05 }],
  }
  const totals = buildEstimateTotals({
    areas: [first, second],
    codes: {
      first: { [codeKey(0, 0)]: "OS" },
      second: { [codeKey(0, 0)]: "OS" },
    },
    dayCount: 1,
    priceBook: buildPriceBook(),
    expenseBaseRates: zeroExpenseRates,
    expenseOverridesByArea: {},
    taxRatesByArea: {
      first: { labor: 10, equipment: 20 },
      second: { labor: 20, equipment: 40 },
    },
    taxModelVersion: 3,
    laborTaxRate: 90,
    equipmentTaxRate: 90,
  })

  assert.equal(totals.taxBreakdown[0].laborRate, 10)
  assert.equal(totals.taxBreakdown[1].laborRate, 20)
  assert.equal(totals.taxBreakdown[0].laborTax, 0.01)
  assert.equal(totals.taxBreakdown[1].laborTax, 0.01)
  assert.equal(totals.taxBreakdown[0].equipmentRate, 20)
  assert.equal(totals.taxBreakdown[1].equipmentRate, 40)
  assert.equal(totals.taxBreakdown[1].equipmentTax, 0.02)
  assert.equal(totals.tax, 0.04)
})

test("overall project tax applies after the customer discount", () => {
  const area = {
    ...buildArea({ rate: 100 }),
    equipment: [{ id: "vendor", name: "Rental", detail: "1 each", value: 25 }],
    miscellaneous: { shipping: 10, isp: 0, supplies: 0 },
  }
  const totals = buildEstimateTotals({
    areas: [area],
    codes: { [area.id]: { [codeKey(0, 0)]: "OS" } },
    dayCount: 1,
    priceBook: { ...buildPriceBook(), expenseTaxRate: 0, eventDiscountRate: 0.02 },
    expenseBaseRates: { ...zeroExpenseRates, transport: 50 },
    expenseOverridesByArea: {},
    taxRatesByArea: { [area.id]: { labor: 10, equipment: 20 } },
    taxModelVersion: 3,
    laborTaxRate: 99,
    equipmentTaxRate: 99,
    overallProjectTaxRate: 5,
  })

  assert.equal(totals.tax, 15)
  assert.equal(totals.vendorTotal, 190)
  assert.equal(totals.eventDiscount, 3)
  assert.equal(totals.discountedProjectTotal, 197)
  assert.equal(totals.overallProjectTax, 9.85)
  assert.equal(totals.eventTotal, 206.85)
  assert.equal(totals.areas[0].eventTotal, 197, "overall tax is not allocated to an area")
  assert.equal(auditEstimateTotals(totals).length, 0)
})

// Money inputs accept cents (2026-07-28). The engine already produced cents via B&O and tax, but
// nothing asserted that a decimal RATE survives the rollup, so a truncating parse would have gone
// unnoticed by the suite. 86.55 x 1 tech, B&O = round(86.55 x 1.5%) = 1.30, expenses = 87.85.
test("decimal expense rates survive the rollup to the cent with a clean audit", () => {
  const area = buildArea({ rate: 100 })
  const totals = buildEstimateTotals({
    areas: [area],
    codes: { [area.id]: { [codeKey(0, 0)]: "OS" } },
    dayCount: 1,
    priceBook: buildPriceBook(),
    expenseBaseRates: { ...zeroExpenseRates, transport: 86.55 },
    expenseOverridesByArea: {},
    taxRatesByArea: {},
  })

  assert.equal(totals.expenses, 87.85, "cents are not truncated to whole currency")
  assert.equal(auditEstimateTotals(totals).length, 0)
})

// Float drift is the specific hazard of decimal rates: 0.1 + 0.2 style error accumulating across
// per-area products and then failing auditEstimateTotals' rounded comparison.
test("decimal rates across several areas do not drift the rollup out of balance", () => {
  const first = { ...buildArea({ rate: 100 }), id: "first", code: "ONE" }
  const second = { ...buildArea({ rate: 100 }), id: "second", code: "TWO" }
  const totals = buildEstimateTotals({
    areas: [first, second],
    codes: {
      [first.id]: { [codeKey(0, 0)]: "OS" },
      [second.id]: { [codeKey(0, 0)]: "OS" },
    },
    dayCount: 1,
    priceBook: { ...buildPriceBook(), eventDiscountRate: 0.02 },
    expenseBaseRates: { ...zeroExpenseRates, transport: 0.1, meals: 0.2 },
    expenseOverridesByArea: {},
    taxRatesByArea: {
      [first.id]: { labor: 8.25, equipment: 0 },
      [second.id]: { labor: 8.25, equipment: 0 },
    },
    taxModelVersion: 3,
    overallProjectTaxRate: 5,
  })

  assert.equal(auditEstimateTotals(totals).length, 0)
  assert.equal(totals.expenses, roundCurrency(totals.expenses), "expenses stay at 2dp")
  assert.equal(totals.eventTotal, roundCurrency(totals.eventTotal), "event total stays at 2dp")
})

test("customer document bottom summary reconciles to the project total", () => {
  const area = {
    ...buildArea({ rate: 100 }),
    equipment: [{ id: "vendor", name: "Rental", detail: "1 each", value: 25 }],
    miscellaneous: { shipping: 10, isp: 0, supplies: 0 },
  }
  const totals = buildEstimateTotals({
    areas: [area],
    codes: { [area.id]: { [codeKey(0, 0)]: "OS" } },
    dayCount: 1,
    priceBook: { ...buildPriceBook(), expenseTaxRate: 0, eventDiscountRate: 0.02 },
    expenseBaseRates: { ...zeroExpenseRates, transport: 50 },
    expenseOverridesByArea: {},
    taxRatesByArea: { [area.id]: { labor: 10, equipment: 20 } },
    taxModelVersion: 3,
    overallProjectTaxRate: 5,
  })
  const document = buildClientEstimateDocumentData(totals, "Acme Events")
  const summaryTotal = roundCurrency(
    document.summaryRows
      .filter((row) => row.id !== "project-total")
      .reduce((sum, row) => sum + row.amount, 0)
  )

  assert.ok(totals.eventDiscount > 0)
  assert.ok(totals.overallProjectTax > 0)
  assert.ok(totals.expenses > 0)
  assert.ok(totals.shipping > 0)
  assert.equal(document.summaryRows.length, 9)
  assert.equal(summaryTotal, totals.eventTotal)
  assert.equal(document.summaryRows.at(-1).amount, totals.eventTotal)
  assert.equal(auditEstimateTotals(totals).length, 0)
})

test("single-area scope applies discount and overall tax to that area's standalone total", () => {
  const first = {
    ...buildArea({ rate: 100 }),
    id: "first",
    miscellaneous: { shipping: 10, isp: 0, supplies: 0 },
  }
  const second = {
    ...buildArea({ rate: 200 }),
    id: "second",
    equipment: [{ id: "rental", name: "Rental", detail: "1 each", value: 50 }],
    miscellaneous: { shipping: 0, isp: 30, supplies: 20 },
  }
  const sharedInput = {
    codes: {
      first: { [codeKey(0, 0)]: "OS" },
      second: { [codeKey(0, 0)]: "OS" },
    },
    dayCount: 1,
    priceBook: { ...buildPriceBook(), expenseTaxRate: 0, eventDiscountRate: 0.1 },
    expenseBaseRates: { ...zeroExpenseRates, transport: 40 },
    expenseOverridesByArea: {},
    taxRatesByArea: {},
    taxModelVersion: 3,
    overallProjectTaxRate: 5,
  }

  const full = buildEstimateTotals({ ...sharedInput, areas: [first, second] })
  const scoped = buildEstimateTotals({ ...sharedInput, areas: [second] })

  assert.equal(scoped.areas.length, 1)
  assert.equal(scoped.areas[0].areaId, "second")
  assert.equal(scoped.eventDiscount, 30, "10% applies to the selected area's $300 non-expense base")
  assert.equal(scoped.discountedProjectTotal, 310)
  assert.equal(scoped.overallProjectTax, 15.5, "5% applies to the selected area's discounted total")
  assert.equal(scoped.eventTotal, 325.5)
  assert.equal(auditEstimateTotals(scoped).length, 0)
  assert.equal(auditEstimateTotals(full).length, 0)
})

test("customer-owned equipment never changes estimate totals", () => {
  const area = {
    ...buildArea({ rate: 0 }),
    equipment: [{ id: "vendor", name: "Rental", detail: "1 each", value: 250 }],
    customerEquipment: [{ id: "customer", name: "Customer asset", detail: "1 each", value: 50000 }],
  }
  const totals = buildEstimateTotals({
    areas: [area],
    codes: { [area.id]: {} },
    dayCount: 1,
    priceBook: buildPriceBook(),
    expenseBaseRates: zeroExpenseRates,
    expenseOverridesByArea: {},
    taxRatesByArea: {},
  })

  assert.equal(totals.equipment, 250)
  assert.equal(totals.vendorTotal, 250)
  assert.equal(totals.eventTotal, 250)
})

test("split rates fall back to the base role rate when one side is unset", () => {
  const area = buildArea({
    rate: 850,
    trRate: 900,
  })
  const areaCodes = {
    [codeKey(0, 0)]: "TR",
    [codeKey(0, 1)]: "OS",
  }

  const totals = buildEstimateTotals({
    areas: [area],
    codes: { [area.id]: areaCodes },
    dayCount: 2,
    priceBook: buildPriceBook(),
    expenseBaseRates: zeroExpenseRates,
    expenseOverridesByArea: {},
    taxRatesByArea: {},
  })

  assert.equal(roleRateForCode(area.positions[0], "TR"), 900)
  assert.equal(roleRateForCode(area.positions[0], "OS"), 850)
  assert.equal(totals.labor, 1750)
  assert.equal(totals.areas[0].staffLabor, 1750)
})

test("manual reconciliation days use the admin rate across area and estimate totals", () => {
  const area = {
    ...buildArea({ rate: 0 }),
    planning: { pre: 1, pm: 0, inv: 0, recon: 3 },
  }
  const priceBook = {
    ...buildPriceBook(),
    planningRates: { pre: 100, pm: 0, inv: 0, recon: 75 },
  }

  const totals = buildEstimateTotals({
    areas: [area],
    codes: { [area.id]: {} },
    dayCount: 1,
    priceBook,
    expenseBaseRates: zeroExpenseRates,
    expenseOverridesByArea: {},
    taxRatesByArea: {},
  })

  assert.equal(totals.areas[0].postEventRecon, 225)
  assert.equal(totals.postEventRecon, 225)
  assert.equal(totals.planning, 100)
  assert.equal(totals.areas[0].planningTotal, 100)
  assert.equal(totals.areas[0].laborTotal, 325)
  assert.equal(totals.vendorTotal, 325)
  assert.equal(totals.eventTotal, 325)
})

test("ISP circuit suppliers persist as line items and roll up to the ISP total", () => {
  const area = {
    ...buildArea({ rate: 0 }),
    miscellaneous: { shipping: 100, isp: 999, supplies: 50 },
    ispCircuits: [
      { id: "circuit-1", supplier: "Example ISP", amount: 1200 },
      { id: "circuit-2", supplier: "example isp", amount: 300 },
      { id: "circuit-3", supplier: "Sample Carrier", amount: 500 },
    ],
  }

  const totals = buildEstimateTotals({
    areas: [area],
    codes: { [area.id]: {} },
    dayCount: 1,
    priceBook: buildPriceBook(),
    expenseBaseRates: zeroExpenseRates,
    expenseOverridesByArea: {},
    taxRatesByArea: {},
  })
  const suppliers = ispSupplierTotals([area])

  assert.equal(totals.isp, 2000)
  assert.equal(totals.miscellaneousTotal, 2150)
  assert.equal(totals.businessOccupation, 30, "the default 1.5% B&O rate includes $2,000 of ISP")
  assert.equal(totals.eventTotal, 2180)
  assert.equal(suppliers.length, 2)
  assert.equal(suppliers[0].supplier, "Example ISP")
  assert.equal(suppliers[0].amount, 1500)
  assert.equal(suppliers[1].supplier, "Sample Carrier")
  assert.equal(suppliers[1].amount, 500)
})

test("legacy ISP amounts migrate to a circuit line without losing value", () => {
  const circuits = normalizeIspCircuits(undefined, 875)

  assert.equal(circuits.length, 1)
  assert.equal(circuits[0].supplier, "")
  assert.equal(circuits[0].amount, 875)
})

test("B&O uses expenses plus ISP and rolls into logistics miscellaneous", () => {
  const area = {
    ...buildArea({ rate: 0 }),
    miscellaneous: { shipping: 5, isp: 50, supplies: 10 },
  }
  const noExpenseArea = { ...buildArea({ rate: 0 }), id: "no-expense" }
  const priceBook = { ...buildPriceBook(), expenseTaxRate: 0.02 }

  const totals = buildEstimateTotals({
    areas: [area, noExpenseArea],
    codes: { [area.id]: { [codeKey(0, 0)]: "OS" }, [noExpenseArea.id]: {} },
    dayCount: 1,
    priceBook,
    expenseBaseRates: { ...zeroExpenseRates, transport: 100 },
    expenseOverridesByArea: {},
    taxRatesByArea: {},
  })

  assert.equal(totals.expenses, 103, "expenses include B&O on $100 transport plus $50 ISP")
  assert.equal(totals.expenseBreakdown[0].businessOccupationBase, 150)
  assert.equal(totals.expenseBreakdown[0].businessOccupation, 3)
  assert.equal(totals.expenseBreakdown[0].misc, 3, "B&O rides inside logistics miscellaneous")
  assert.equal(totals.tax, 0, "B&O is not part of the labor/equipment tax total")
  assert.equal(totals.businessOccupation, 3)
  assert.equal(totals.areas[1].businessOccupation, 0, "areas without expenses do not receive B&O")
  assert.equal(totals.areas[0].postEventRecon, 0, "B&O does not create reconciliation days")
  assert.equal(totals.miscellaneousTotal, 65, "shipping, ISP, and supplies remain manual charges")
  assert.equal(totals.vendorTotal, 103)
  assert.equal(totals.eventTotal, 168)
  assert.equal(auditEstimateTotals(totals).length, 0)
})

test("tax-free estimates ignore stored US taxes and B&O without changing US behavior", () => {
  const area = {
    ...buildArea({ rate: 100 }),
    equipment: [{ id: "vendor", name: "Rental", detail: "1 each", value: 25 }],
    miscellaneous: { shipping: 10, isp: 50, supplies: 0 },
  }
  const baseInput = {
    areas: [area],
    codes: { [area.id]: { [codeKey(0, 0)]: "OS" } },
    dayCount: 1,
    priceBook: { ...buildPriceBook(), expenseTaxRate: 0.02 },
    expenseBaseRates: { ...zeroExpenseRates, transport: 100 },
    expenseOverridesByArea: {},
    taxRatesByArea: { [area.id]: { labor: 11, equipment: 22, shipping: 33 } },
    taxModelVersion: 4,
    laborTaxRate: 11,
    equipmentTaxRate: 22,
    shippingTaxRate: 30,
    overallProjectTaxRate: 40,
  }

  const usTotals = buildEstimateTotals(baseInput)
  const ukTotals = buildEstimateTotals({ ...baseInput, taxesEnabled: false })
  const ukDocument = buildClientEstimateDocumentData(ukTotals, "UK Customer")

  assert.equal(usTotals.taxesEnabled, true)
  assert.equal(usTotals.businessOccupation, 3)
  assert.equal(usTotals.tax, 19.5)
  assert.equal(usTotals.overallProjectTax, 123)
  assert.equal(usTotals.eventTotal, 430.5)

  assert.equal(ukTotals.taxesEnabled, false)
  assert.equal(ukTotals.businessOccupation, 0)
  assert.equal(ukTotals.expenseBreakdown[0].businessOccupationRate, 0)
  assert.equal(ukTotals.expenseBreakdown[0].businessOccupation, 0)
  assert.equal(ukTotals.expenseBreakdown[0].misc, 0)
  assert.equal(ukTotals.expenses, 100)
  assert.equal(ukTotals.tax, 0)
  assert.equal(ukTotals.shippingTaxRate, 0)
  assert.equal(ukTotals.shippingTax, 0)
  assert.equal(ukTotals.overallProjectTaxRate, 0)
  assert.equal(ukTotals.overallProjectTax, 0)
  assert.equal(ukTotals.eventTotal, 285)
  assert.ok(ukTotals.taxBreakdown.every((tax) => tax.laborRate === 0 && tax.equipmentRate === 0 && tax.shippingRate === 0 && tax.total === 0))
  assert.equal(ukDocument.summaryRows.some((row) => /tax/i.test(row.label)), false)
  assert.equal(auditEstimateTotals(ukTotals).length, 0)
})

test("B&O excludes shipping and supplies and applies to an ISP-only area", () => {
  const area = {
    ...buildArea({ rate: 0 }),
    miscellaneous: { shipping: 500, isp: 100, supplies: 400 },
  }
  const totals = buildEstimateTotals({
    areas: [area],
    codes: { [area.id]: {} },
    dayCount: 1,
    priceBook: { ...buildPriceBook(), expenseTaxRate: 0.02 },
    expenseBaseRates: zeroExpenseRates,
    expenseOverridesByArea: {},
    taxRatesByArea: {},
  })

  assert.equal(totals.expenseBreakdown[0].businessOccupationBase, 100)
  assert.equal(totals.businessOccupation, 2)
  assert.equal(totals.expenses, 2)
  assert.equal(totals.miscellaneousTotal, 1000)
  assert.equal(totals.eventTotal, 1002)
})

test("flat area miscellaneous is added after per-tech miscellaneous and B&O", () => {
  const area = {
    ...buildArea({ rate: 0 }),
    expenseMiscFlat: 10000,
  }
  const totals = buildEstimateTotals({
    areas: [area],
    codes: { [area.id]: { [codeKey(0, 0)]: "OS" } },
    dayCount: 1,
    priceBook: { ...buildPriceBook(), expenseTaxRate: 0.02 },
    expenseBaseRates: { ...zeroExpenseRates, transport: 100, misc: 50 },
    expenseOverridesByArea: {},
    taxRatesByArea: {},
  })
  const expense = totals.expenseBreakdown[0]

  assert.equal(expense.miscPerTech, 50)
  assert.equal(expense.miscFlat, 10000)
  assert.equal(expense.businessOccupationBase, 150, "flat miscellaneous is excluded from the B&O base")
  assert.equal(expense.businessOccupation, 3)
  assert.equal(expense.misc, 10053)
  assert.equal(expense.total, 10153)
  assert.equal(totals.expenses, 10153)
  assert.equal(totals.eventTotal, 10153)
  assert.equal(auditEstimateTotals(totals).length, 0)
})

test("the totals audit catches a B&O base that drops ISP", () => {
  const area = {
    ...buildArea({ rate: 0 }),
    miscellaneous: { shipping: 0, isp: 100, supplies: 0 },
  }
  const totals = buildEstimateTotals({
    areas: [area],
    codes: { [area.id]: {} },
    dayCount: 1,
    priceBook: { ...buildPriceBook(), expenseTaxRate: 0.02 },
    expenseBaseRates: zeroExpenseRates,
    expenseOverridesByArea: {},
    taxRatesByArea: {},
  })

  totals.expenseBreakdown[0].businessOccupationBase = 0
  assert.match(auditEstimateTotals(totals).join("\n"), /B&O base does not match expenses plus ISP circuits/)
})

test("Acme Events event discount excludes expenses and keeps taxes on undiscounted bases", () => {
  const area = {
    ...buildArea({ rate: 100 }),
    equipment: [{ id: "vendor", name: "Rental", detail: "1 each", value: 25 }],
    miscellaneous: { shipping: 10, isp: 0, supplies: 0 },
  }
  const priceBook = { ...buildPriceBook(), expenseTaxRate: 0, eventDiscountRate: 0.02 }

  const totals = buildEstimateTotals({
    areas: [area],
    codes: { [area.id]: { [codeKey(0, 0)]: "OS" } },
    dayCount: 1,
    priceBook,
    expenseBaseRates: { ...zeroExpenseRates, transport: 50 },
    expenseOverridesByArea: {},
    taxRatesByArea: { [area.id]: { labor: 10, equipment: 20 } },
  })

  assert.equal(totals.expenses, 50)
  assert.equal(totals.tax, 15, "taxes use the full undiscounted labor and equipment bases")
  assert.equal(totals.vendorTotal, 190)
  assert.equal(totals.miscellaneousTotal, 10)
  assert.equal(totals.eventDiscount, 3, "2% applies to the $150 non-expense portion")
  assert.equal(totals.eventTotal, 197)
  assert.equal(auditEstimateTotals(totals).length, 0)
})

test("Acme Events event discount rounds per area before it rolls up", () => {
  const first = { ...buildArea({ rate: 0 }), id: "first", equipment: [{ id: "a", name: "A", detail: "", value: 0.25 }] }
  const second = { ...buildArea({ rate: 0 }), id: "second", equipment: [{ id: "b", name: "B", detail: "", value: 0.25 }] }

  const totals = buildEstimateTotals({
    areas: [first, second],
    codes: { first: {}, second: {} },
    dayCount: 1,
    priceBook: { ...buildPriceBook(), eventDiscountRate: 0.01 },
    expenseBaseRates: zeroExpenseRates,
    expenseOverridesByArea: {},
    taxRatesByArea: {},
  })

  assert.equal(totals.areas[0].eventDiscount, 0)
  assert.equal(totals.areas[1].eventDiscount, 0)
  assert.equal(totals.eventDiscount, 0)
  assert.equal(totals.eventTotal, 0.5)
  assert.equal(auditEstimateTotals(totals).length, 0)
})

test("a missing or zero event discount leaves legacy totals unchanged", () => {
  const area = { ...buildArea({ rate: 100 }), miscellaneous: { shipping: 25, isp: 0, supplies: 0 } }
  const totals = buildEstimateTotals({
    areas: [area],
    codes: { [area.id]: { [codeKey(0, 0)]: "OS" } },
    dayCount: 1,
    priceBook: { ...buildPriceBook(), eventDiscountRate: 0 },
    expenseBaseRates: zeroExpenseRates,
    expenseOverridesByArea: {},
    taxRatesByArea: {},
  })

  assert.equal(totals.eventDiscount, 0)
  assert.equal(totals.eventTotal, 125)
  assert.equal(auditEstimateTotals(totals).length, 0)
})

function loadEstimateTotals() {
  const source = readFileSync(new URL("../src/lib/estimate-totals.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  })
  const compiledModule = { exports: {} }
  const context = vm.createContext({
    console,
    exports: compiledModule.exports,
    module: compiledModule,
  })

  new vm.Script(outputText, { filename: "estimate-totals.cjs" }).runInContext(context)

  return compiledModule.exports
}

function loadClientEstimateDocumentData(estimateTotalsModule) {
  const source = readFileSync(new URL("../src/lib/client-estimate-pdf.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  })
  const compiledModule = { exports: {} }
  const context = vm.createContext({
    console,
    exports: compiledModule.exports,
    module: compiledModule,
    require: (id) => {
      if (id === "@/lib/estimate-totals") return estimateTotalsModule
      if (id === "@/lib/customer-assets") {
        return {
          equipmentLineDisplayDetail: (item) => item.detail || "-",
        }
      }
      return {}
    },
  })

  new vm.Script(outputText, { filename: "client-estimate-pdf.cjs" }).runInContext(context)

  return compiledModule.exports
}

function buildArea(roleRates) {
  return {
    id: "main",
    name: "Main",
    code: "MAIN",
    open: true,
    positions: [
      {
        id: "technician",
        name: "Technician",
        category: "Field",
        ...roleRates,
      },
    ],
    planning: { pre: 0, pm: 0, inv: 0, recon: 0 },
    equipment: [],
    customerEquipment: [],
    miscellaneous: { shipping: 0, isp: 0, supplies: 0 },
  }
}

function buildPriceBook() {
  return {
    id: "test-price-book",
    customerId: "test-customer",
    label: "Test price book",
    status: "active",
    currency: "USD",
    planningRates: { pre: 0, pm: 0, inv: 0, recon: 0 },
    expenseTaxRate: 0.015,
    eventDiscountRate: 0,
    customerOwnedEquipmentEnabled: false,
  }
}

const zeroExpenseRates = {
  transport: 0,
  meals: 0,
  lodging: 0,
  misc: 0,
}
