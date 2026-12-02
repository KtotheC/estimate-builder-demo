import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const estimateTotals = loadModule("estimate-totals.ts", {})
const demoSample = loadModule("demo-sample.ts", { "@/lib/estimate-totals": estimateTotals })
const { buildDemoSampleSpecs, seedAreas, seedCodes } = demoSample
const { auditEstimateTotals, buildEstimateTotals, DEFAULT_EXPENSE_RATES } = estimateTotals

const TODAY = "2026-12-01"
const bookFor = (customerId) => ({
  id: `${customerId}-fy27-us-active`,
  customerId,
  label: "FY27 US",
  status: "active",
  currency: "USD",
  planningRates: { pre: 1000, pm: 900, inv: 850, recon: 850 },
  expenseTaxRate: 0,
  eventDiscountRate: customerId === "acme-events" ? 0.03 : 0,
  customerOwnedEquipmentEnabled: false,
})
const baseDraft = {
  projectName: "",
  projectId: "",
  status: "draft",
  startDate: TODAY,
  endDate: TODAY,
  customerId: "default",
  market: "US",
  areas: [],
  codes: {},
  expenseMode: "all",
  expRatesAll: { ...DEFAULT_EXPENSE_RATES },
  expRatesArea: {},
  taxRatesArea: {},
  taxModelVersion: 4,
  laborTaxRate: 0,
  equipmentTaxRate: 0,
  shippingTaxRate: 0,
  overallProjectTaxRate: 0,
  snapshotLocked: false,
}
const specs = buildDemoSampleSpecs({ baseDraft, priceBookFor: bookFor, today: TODAY, now: new Date("2026-12-01T12:00:00Z") })

function dayCount(draft) {
  return Math.round((Date.parse(draft.endDate) - Date.parse(draft.startDate)) / 86_400_000) + 1
}

function totalsFor(draft) {
  return buildEstimateTotals({
    areas: draft.areas,
    codes: draft.codes,
    dayCount: dayCount(draft),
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

test("sample opens on Acme Spring Summit and covers three projects", () => {
  assert.equal(specs[0].draft.projectName, "Acme Spring Summit")
  assert.equal(specs[0].draft.customerId, "acme-events")
  assert.deepEqual(
    [...new Set(specs.map((spec) => spec.draft.projectName))],
    ["Acme Spring Summit", "Globex Partner Expo", "Initech Dev Days"]
  )
  assert.equal(new Set(specs.map((spec) => spec.id)).size, specs.length)
  const globex = specs.filter((spec) => spec.draft.projectName === "Globex Partner Expo")
  assert.equal(globex.length, 2)
  assert.equal(new Set(globex.map((spec) => spec.projectRecordId)).size, 1)
  assert.notEqual(globex[0].optionName, globex[1].optionName)
})

test("seed areas and codes are the Acme sample", () => {
  assert.equal(JSON.stringify(seedAreas.map((area) => area.name)), JSON.stringify(["Keynote", "Breakouts", "Registration", "Expo"]))
  assert.equal(JSON.stringify(Object.keys(seedCodes)), JSON.stringify(["keynote", "breakouts", "registration", "expo"]))
})

test("every sample draft and revision prices to a non-zero total that passes the audit", () => {
  for (const spec of specs) {
    for (const draft of [spec.draft, ...spec.revisions.map((revision) => revision.draft)]) {
      const totals = totalsFor(draft)
      assert.ok(totals.eventTotal > 0, `${spec.id} total is non-zero`)
      assert.ok(totals.labor > 0, `${spec.id} has labor`)
      assert.equal(JSON.stringify(auditEstimateTotals(totals)), "[]", `${spec.id} audit is clean`)
    }
  }
})

test("sample drafts are valid: coded cells exist, dates are ahead of today", () => {
  for (const spec of specs) {
    const { draft } = spec
    const days = dayCount(draft)
    assert.ok(days >= 1 && days <= 31)
    assert.ok(draft.startDate > TODAY, `${spec.id} starts after today so it is not auto-locked`)
    assert.ok(draft.endDate >= draft.startDate)
    assert.equal(JSON.stringify(Object.keys(draft.codes).sort()), JSON.stringify(draft.areas.map((area) => area.id).sort()))
    for (const area of draft.areas) {
      for (const [key, code] of Object.entries(draft.codes[area.id])) {
        const [row, day] = key.split("_").map(Number)
        assert.ok(row < area.positions.length && day < days, `${spec.id} ${area.id} ${key} is in range`)
        assert.ok(code === "TR" || code === "OS")
      }
      assert.ok(Object.keys(draft.codes[area.id]).length > 0, `${spec.id} ${area.id} has coded days`)
    }
    assert.equal(draft.priceBookSnapshot.customerId, draft.customerId)
  }
})

test("revisions and statuses give the history panels real content", () => {
  const acme = specs[0]
  assert.equal(acme.revisions.length, 2)
  assert.ok(acme.revisions[0].draft.areas.length < acme.draft.areas.length, "first revision is an earlier, smaller draft")
  assert.ok(Date.parse(acme.revisions[0].createdAt) < Date.parse(acme.revisions[1].createdAt))
  const initech = specs.find((spec) => spec.draft.projectName === "Initech Dev Days")
  assert.equal(initech.draft.status, "review")
  assert.equal(initech.draft.snapshotLocked, true)
  assert.equal(initech.revisions.length, 1)
})

test("sample specs do not share mutable state with the seed", () => {
  const before = JSON.stringify(seedAreas)
  specs[0].draft.areas[0].positions[0].rate = 1
  const again = buildDemoSampleSpecs({ baseDraft, priceBookFor: bookFor, today: TODAY })
  assert.equal(JSON.stringify(seedAreas), before)
  assert.notEqual(again[0].draft.areas[0].positions[0].rate, 1)
})

function loadModule(file, requires) {
  const source = readFileSync(new URL(`../src/lib/${file}`, import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const compiledModule = { exports: {} }
  const context = vm.createContext({
    console,
    Date,
    JSON,
    Object,
    Error,
    Math,
    exports: compiledModule.exports,
    module: compiledModule,
    require: (id) => {
      if (id in requires) return requires[id]
      throw new Error(`Unexpected import ${id}`)
    },
  })
  new vm.Script(outputText, { filename: file }).runInContext(context)
  return compiledModule.exports
}
