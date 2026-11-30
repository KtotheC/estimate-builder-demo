import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const equipmentCatalog = loadEquipmentCatalogModule()
const priceBookRules = loadModule(equipmentCatalog)
const { eventDiscountRateForToggle, normalizePriceBookRules, marketPricingForStorage } = priceBookRules
const { snapshotToEnginePriceBook } = loadSupabasePricingModule(priceBookRules, equipmentCatalog)
const { displayRateCardLabel } = loadRateCardLabelModule()
const { currencyForPricingMarket, hasPricingForMarket, itemsForPricingMarket } = loadMarketPricingAssetsModule()

/** VM objects are cross-realm; compare by value. */
function sameJson(actual, expected, message) {
  assert.equal(JSON.stringify(actual), JSON.stringify(expected), message)
}

test("turning off the event discount clears the stored rate", () => {
  assert.equal(eventDiscountRateForToggle(false, 0.02), 0)
  assert.equal(eventDiscountRateForToggle(true, 0.02), 0.02)
})

test("rate card display labels omit a trailing market suffix", () => {
  assert.equal(displayRateCardLabel("ACME FY27 US"), "ACME FY27")
  assert.equal(displayRateCardLabel("ACME FY27 UK"), "ACME FY27")
  assert.equal(displayRateCardLabel("US Event Rates"), "US Event Rates")
})

test("runtime pricing uses the selected market instead of relabeling US values", () => {
  const usRoles = [{ name: "Project Manager", rate: 1100 }]
  const ukRoles = [{ name: "Project Manager", rate: 950 }]

  assert.equal(itemsForPricingMarket(usRoles, { UK: ukRoles }, "US")[0].rate, 1100)
  assert.equal(itemsForPricingMarket(usRoles, { UK: ukRoles }, "UK")[0].rate, 950)
  sameJson(itemsForPricingMarket(usRoles, {}, "UK"), [], "missing UK pricing must not fall back to US")
})

test("runtime pricing uses the selected market currency only when that market exists", () => {
  const ukRoles = [{ name: "Project Manager", rate: 950 }]

  assert.equal(hasPricingForMarket({ UK: ukRoles }, "UK"), true)
  assert.equal(currencyForPricingMarket("USD", { UK: ukRoles }, "UK"), "GBP")
  assert.equal(hasPricingForMarket({}, "UK"), false)
  assert.equal(currencyForPricingMarket("USD", {}, "UK"), "USD")
  assert.equal(currencyForPricingMarket("GBP", {}, "US"), "USD")
})

test("a UK card round-trips through rules jsonb with B&O disabled", () => {
  const ukCard = {
    rules: { currency: "GBP", planningRates: { pre: 800, pm: 950, inv: 800, recon: 800 }, suppliesRate: 0.045, expenseTaxRate: 0.015, eventDiscountRate: 0.03, customerOwnedEquipmentEnabled: true },
    roleRates: [
      { id: "client-only-id", title: "Technician", category: "Onsite Day Rates", trRate: 300, osRate: 600, sortOrder: 0 },
      { id: "client-only-id-2", title: "Lead Technician", category: "Onsite Day Rates", trRate: 350, osRate: 700, sortOrder: 1 },
    ],
    equipmentRates: [{ id: "client-eq", name: "Streaming Encoder Kit", category: "Venue kits", unitPrice: 6500, sortOrder: 0, assetOwner: "customer" }],
  }

  const stored = marketPricingForStorage({ UK: ukCard })
  // What goes to jsonb has no client ids.
  assert.equal(JSON.stringify(stored).includes("client-only-id"), false)
  assert.equal(stored.UK.rules.expenseTaxRate, 0)

  const roundTripped = normalizePriceBookRules({
    currency: "USD",
    planningRates: { pre: 1000, pm: 900, inv: 850, recon: 850 },
    suppliesRate: 0.045,
    expenseTaxRate: 0.015,
    eventDiscountRate: 0.02,
    marketPricing: JSON.parse(JSON.stringify(stored)),
  })

  const uk = roundTripped.marketPricing.UK
  assert.equal(uk.rules.currency, "GBP")
  assert.equal(uk.rules.planningRates.pre, 800)
  assert.equal(uk.rules.expenseTaxRate, 0)
  assert.equal(uk.rules.eventDiscountRate, 0.03)
  assert.equal(uk.rules.customerOwnedEquipmentEnabled, true)
  sameJson(uk.roleRates.map((r) => [r.title, r.trRate, r.osRate]), [["Technician", 300, 600], ["Lead Technician", 350, 700]],
    "UK split rates must survive save -> load")
  sameJson(uk.equipmentRates, [{ name: "Streaming Encoder Kit", category: "Venue kits", unitPrice: 6500, sortOrder: 0, assetOwner: "customer" }])
})

test("legacy equipment defaults to vendor ownership", () => {
  const rules = normalizePriceBookRules({
    marketPricing: {
      UK: {
        equipmentRates: [{ name: "Legacy rental", unitPrice: 500, sortOrder: 0 }],
      },
    },
  })

  assert.equal(rules.marketPricing.UK.equipmentRates[0].assetOwner, "vendor")
  assert.equal(rules.marketPricing.UK.equipmentRates[0].category, "Other rentals")
})

test("legacy Acme Events ownership normalizes to customer ownership", () => {
  const rules = normalizePriceBookRules({
    marketPricing: {
      UK: {
        equipmentRates: [{ name: "Legacy customer asset", unitPrice: 500, sortOrder: 0, assetOwner: "acme-events" }],
      },
    },
  })

  assert.equal(rules.marketPricing.UK.equipmentRates[0].assetOwner, "customer")
})

test("US is the base card, never stored as an overlay of itself", () => {
  const stored = marketPricingForStorage({
    US: { rules: { currency: "USD", planningRates: { pre: 1, pm: 1, inv: 1, recon: 1 }, suppliesRate: 0, expenseTaxRate: 0 }, roleRates: [], equipmentRates: [] },
    UK: { rules: { currency: "GBP", planningRates: { pre: 2, pm: 2, inv: 2, recon: 2 }, suppliesRate: 0, expenseTaxRate: 0 }, roleRates: [{ title: "Technician", category: "x", trRate: 1, osRate: 2, sortOrder: 0 }], equipmentRates: [] },
  })

  assert.equal(stored.US, undefined)
  assert.ok(stored.UK)
})

test("rules without an overlay stay exactly as before", () => {
  const rules = normalizePriceBookRules({ currency: "GBP", planningRates: { pre: 10, pm: 20, inv: 30 }, suppliesRate: 0.1, expenseTaxRate: 0.02 })

  assert.equal(rules.currency, "GBP")
  assert.equal(rules.planningRates.recon, 30, "legacy rules without recon fall back to inventory")
  assert.equal(rules.eventDiscountRate, 0, "legacy rules without a discount remain undiscounted")
  assert.equal(rules.customerOwnedEquipmentEnabled, false, "legacy rules keep customer-owned equipment off")
  assert.equal(rules.marketPricing, undefined)
})

test("an admin-controlled reconciliation rate survives normalization", () => {
  const rules = normalizePriceBookRules({
    currency: "USD",
    planningRates: { pre: 1000, pm: 1200, inv: 900, recon: 725 },
  })

  assert.equal(rules.planningRates.inv, 900)
  assert.equal(rules.planningRates.recon, 725)
})

test("garbage in the overlay is dropped, not crashed on", () => {
  const rules = normalizePriceBookRules({
    currency: "USD",
    planningRates: { pre: 1000, pm: 900, inv: 850 },
    marketPricing: { UK: { roleRates: [{ notATitle: true }, null, { title: "", trRate: 5 }], equipmentRates: "nope" } },
  })

  // The malformed UK overlay carries no usable pricing -> treated as absent.
  assert.equal(rules.marketPricing, undefined)
})

test("an overlay role missing osRate prices both codes from trRate", () => {
  const rules = normalizePriceBookRules({
    currency: "USD",
    planningRates: { pre: 1, pm: 1, inv: 1 },
    marketPricing: { UK: { rules: { currency: "GBP", planningRates: { pre: 1, pm: 1, inv: 1 } }, roleRates: [{ title: "Technician", trRate: 300 }], equipmentRates: [] } },
  })

  const role = rules.marketPricing.UK.roleRates[0]
  assert.equal(role.trRate, 300)
  assert.equal(role.osRate, 300)
})

test("empty marketPricing serializes to nothing at all", () => {
  assert.equal(marketPricingForStorage(undefined), undefined)
  assert.equal(marketPricingForStorage({}), undefined)
})

test("a Supabase snapshot always keeps its US base without inventing UK rates", () => {
  const book = snapshotToEnginePriceBook(pricingSnapshot())

  assert.equal(book.label, "Example FY28 US")
  assert.equal(book.currency, "USD")
  assert.equal(book.expenseTaxRate, 0.02)
  assert.equal(book.eventDiscountRate, 0.02)
  assert.equal(book.customerOwnedEquipmentEnabled, false)
  assert.equal(book.marketPricing.US.currency, "USD")
  assert.equal(book.marketPricing.US.expenseTaxRate, 0.02)
  assert.equal(book.marketPricing.US.eventDiscountRate, 0.02)
  assert.equal(book.marketPricing.US.planningRates.pre, 1100)
  assert.equal(book.marketPricing.UK, undefined)
})

test("a Supabase snapshot enables customer-owned equipment from stored catalog rows", () => {
  const snapshot = pricingSnapshot()
  snapshot.equipmentRates = [{
    id: "customer-asset",
    name: "Customer switch",
    category: "Network",
    unit_price: 500,
    sort_order: 0,
    asset_owner: "customer",
  }]

  const book = snapshotToEnginePriceBook(snapshot)

  assert.equal(book.customerOwnedEquipmentEnabled, true)
  assert.equal(book.marketPricing.US.customerOwnedEquipmentEnabled, true)
})

test("a legacy Acme Events snapshot keeps its owned-equipment section enabled", () => {
  const snapshot = pricingSnapshot()
  snapshot.customer.name = "Acme Events"

  const book = snapshotToEnginePriceBook(snapshot)

  assert.equal(book.customerOwnedEquipmentEnabled, true)
  assert.equal(book.marketPricing.US.customerOwnedEquipmentEnabled, true)
})

test("a Supabase snapshot carries UK only when the stored overlay exists", () => {
  const snapshot = pricingSnapshot({
    UK: {
      rules: {
        currency: "GBP",
        planningRates: { pre: 800, pm: 900, inv: 800, recon: 800 },
        suppliesRate: 0.04,
        expenseTaxRate: 0.02,
        eventDiscountRate: 0.025,
      },
      roleRates: [],
      equipmentRates: [],
    },
  })
  const book = snapshotToEnginePriceBook(snapshot)

  assert.equal(book.marketPricing.US.currency, "USD")
  assert.equal(book.marketPricing.UK.currency, "GBP")
  assert.equal(book.marketPricing.UK.planningRates.pm, 900)
  assert.equal(book.marketPricing.UK.expenseTaxRate, 0)
  assert.equal(book.marketPricing.UK.eventDiscountRate, 0.025)
})

function pricingSnapshot(marketPricing) {
  return {
    capturedAt: "2026-07-10T00:00:00.000Z",
    customer: { id: "customer-id", name: "Example" },
    priceBook: { id: "price-book-id", name: "Example rate card" },
    version: {
      id: "version-id",
      versionNumber: 28,
      status: "active",
      effectiveDate: "2027-07-01",
      rules: normalizePriceBookRules({
        currency: "USD",
        planningRates: { pre: 1100, pm: 1300, inv: 1100, recon: 1100 },
        suppliesRate: 0.04,
        expenseTaxRate: 0.02,
        eventDiscountRate: 0.02,
        ...(marketPricing ? { marketPricing } : {}),
      }),
    },
    roleRates: [],
    equipmentRates: [],
    expensePolicies: [],
    taxPolicy: null,
  }
}

function loadEquipmentCatalogModule() {
  const source = readFileSync(new URL("../src/lib/equipment-catalog.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const compiledModule = { exports: {} }
  const context = vm.createContext({ console, exports: compiledModule.exports, module: compiledModule })
  new vm.Script(outputText, { filename: "equipment-catalog.cjs" }).runInContext(context)
  return compiledModule.exports
}

function loadRateCardLabelModule() {
  const source = readFileSync(new URL("../src/lib/rate-card-label.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const compiledModule = { exports: {} }
  const context = vm.createContext({ console, exports: compiledModule.exports, module: compiledModule })
  new vm.Script(outputText, { filename: "rate-card-label.cjs" }).runInContext(context)
  return compiledModule.exports
}

function loadMarketPricingAssetsModule() {
  const source = readFileSync(new URL("../src/lib/market-pricing-assets.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const compiledModule = { exports: {} }
  const context = vm.createContext({ console, exports: compiledModule.exports, module: compiledModule })
  new vm.Script(outputText, { filename: "market-pricing-assets.cjs" }).runInContext(context)
  return compiledModule.exports
}

function loadModule(equipmentCatalogModule) {
  const source = readFileSync(new URL("../src/lib/price-book-rules.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const compiledModule = { exports: {} }
  const context = vm.createContext({
    console,
    exports: compiledModule.exports,
    module: compiledModule,
    require(specifier) {
      if (specifier === "@/lib/equipment-catalog") return equipmentCatalogModule
      throw new Error(`Unexpected price-book-rules dependency: ${specifier}`)
    },
  })
  new vm.Script(outputText, { filename: "price-book-rules.cjs" }).runInContext(context)
  return compiledModule.exports
}

function loadSupabasePricingModule(priceBookRulesModule, equipmentCatalogModule) {
  const source = readFileSync(new URL("../src/lib/supabase/pricing.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const compiledModule = { exports: {} }
  const context = vm.createContext({
    console,
    exports: compiledModule.exports,
    module: compiledModule,
    require(specifier) {
      if (specifier === "@/lib/price-book-rules") return priceBookRulesModule
      if (specifier === "@/lib/equipment-catalog") return equipmentCatalogModule
      if (specifier === "@/lib/estimate-totals") {
        return {
          DEFAULT_EXPENSE_RATES: { transport: 0, meals: 0, lodging: 0, misc: 0 },
          DEFAULT_TAX_RATES: { labor: 0, equipment: 0 },
        }
      }
      throw new Error(`Unexpected pricing module dependency: ${specifier}`)
    },
  })
  new vm.Script(outputText, { filename: "supabase-pricing.cjs" }).runInContext(context)
  return compiledModule.exports
}
