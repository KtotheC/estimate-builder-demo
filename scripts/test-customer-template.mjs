import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const {
  sanitizeNewCustomerTemplateVersion,
  selectNewCustomerTemplateVersion,
} = loadModule()

test("new customers always template from Default customer instead of alphabetical order", () => {
  const acmeVersion = buildVersion("acme-active", { eventDiscountRate: 0.03 })
  const defaultVersion = buildVersion("default-active", { eventDiscountRate: 0.02 })
  const catalog = [
    buildCustomer("Acme", acmeVersion),
    buildCustomer("  DEFAULT CUSTOMER  ", defaultVersion),
  ]

  assert.equal(selectNewCustomerTemplateVersion(catalog)?.id, "default-active")
})

test("missing Default customer falls back to the first customer and warns", () => {
  const warnings = []
  const firstVersion = buildVersion("acme-active")
  const selected = selectNewCustomerTemplateVersion(
    [buildCustomer("Acme", firstVersion)],
    (message) => warnings.push(message)
  )

  assert.equal(selected?.id, "acme-active")
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /Default customer template is missing/)
})

test("without an active card, the Default customer prefers a complete US and UK template", () => {
  const fy28 = buildVersion("default-fy28")
  const fy27 = buildVersion("default-fy27")
  fy28.status = "draft"
  fy27.status = "draft"
  fy27.marketPricing = {
    UK: {
      rules: { ...fy27.rules, currency: "GBP" },
      roleRates: [role("uk-tech", "Technician", 825)],
      equipmentRates: [equipment("uk-router", "UK Router", "vendor")],
    },
  }
  const customer = buildCustomer("Default customer", fy28)
  customer.priceBooks[0].versions.push(fy27)

  assert.equal(selectNewCustomerTemplateVersion([customer])?.id, "default-fy27")
})

test("a complete US and UK template wins over an incomplete active card", () => {
  const activeUsOnly = buildVersion("default-active-us-only")
  const completeDraft = buildVersion("default-complete-draft")
  completeDraft.status = "draft"
  completeDraft.marketPricing = {
    UK: {
      rules: { ...completeDraft.rules, currency: "GBP" },
      roleRates: [role("uk-tech", "Technician", 825)],
      equipmentRates: [equipment("uk-router", "UK Router", "vendor")],
    },
  }
  const customer = buildCustomer("Default customer", activeUsOnly)
  customer.priceBooks[0].versions.push(completeDraft)

  assert.equal(selectNewCustomerTemplateVersion([customer])?.id, "default-complete-draft")
})

test("an empty catalog falls back to an empty card and still warns", () => {
  const warnings = []
  assert.equal(selectNewCustomerTemplateVersion([], (message) => warnings.push(message)), null)
  assert.equal(warnings.length, 1)
})

test("new-customer drafts preserve US and UK labor, equipment, and rules while clearing customer-specific pricing", () => {
  const source = buildVersion("default-active", {
    eventDiscountRate: 0.02,
    customerOwnedEquipmentEnabled: true,
  })
  source.roleRates = [role("us-tech", "Technician", 800)]
  source.equipmentRates = [
    equipment("vendor-router", "Vendor Router", "vendor"),
    equipment("customer-rack", "Customer Rack", "customer"),
  ]
  source.marketPricing = {
    UK: {
      rules: {
        ...source.rules,
        currency: "GBP",
        eventDiscountRate: 0.03,
        customerOwnedEquipmentEnabled: true,
      },
      roleRates: [role("uk-tech", "Technician", 825)],
      equipmentRates: [
        equipment("uk-vendor-router", "UK Vendor Router", "vendor"),
        equipment("uk-customer-rack", "UK Customer Rack", "customer"),
      ],
    },
  }

  const sanitized = sanitizeNewCustomerTemplateVersion(source)

  assert.equal(sanitized.rules.eventDiscountRate, 0)
  assert.equal(sanitized.rules.customerOwnedEquipmentEnabled, false)
  assert.deepEqual(sanitized.roleRates.map((item) => [item.title, item.trRate]), [["Technician", 800]])
  assert.deepEqual(sanitized.equipmentRates.map((item) => item.id), ["vendor-router"])
  assert.equal(sanitized.marketPricing.UK.rules.currency, "GBP")
  assert.equal(sanitized.marketPricing.UK.rules.eventDiscountRate, 0)
  assert.equal(sanitized.marketPricing.UK.rules.customerOwnedEquipmentEnabled, false)
  assert.deepEqual(sanitized.marketPricing.UK.roleRates.map((item) => [item.title, item.trRate]), [["Technician", 825]])
  assert.deepEqual(sanitized.marketPricing.UK.equipmentRates.map((item) => item.id), ["uk-vendor-router"])

  assert.equal(source.rules.eventDiscountRate, 0.02)
  assert.equal(source.rules.customerOwnedEquipmentEnabled, true)
  assert.equal(source.equipmentRates.length, 2)
  assert.equal(source.marketPricing.UK.equipmentRates.length, 2)
})

function buildCustomer(name, version) {
  return {
    id: name.toLowerCase().replace(/\s+/g, "-"),
    name,
    priceBooks: [{ id: `${version.id}-book`, versions: [version] }],
  }
}

function buildVersion(id, ruleOverrides = {}) {
  return {
    id,
    status: "active",
    rules: {
      currency: "USD",
      planningRates: { pre: 1000, pm: 900, inv: 850, recon: 850 },
      suppliesRate: 0,
      expenseTaxRate: 0.015,
      eventDiscountRate: 0,
      customerOwnedEquipmentEnabled: false,
      ...ruleOverrides,
    },
    roleRates: [],
    equipmentRates: [],
    expensePolicies: [],
    taxPolicy: null,
    estimateReferenceCount: 0,
  }
}

function equipment(id, name, assetOwner) {
  return { id, name, category: "Network", unitPrice: 100, sortOrder: 1, assetOwner }
}

function role(id, title, rate) {
  return { id, title, category: "Technical support", trRate: rate, osRate: rate, sortOrder: 1 }
}

function loadModule() {
  const source = readFileSync(new URL("../src/lib/customer-template.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const compiledModule = { exports: {} }
  const context = vm.createContext({ console, exports: compiledModule.exports, module: compiledModule })
  new vm.Script(outputText, { filename: "customer-template.cjs" }).runInContext(context)
  return compiledModule.exports
}
