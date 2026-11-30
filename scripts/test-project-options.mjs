import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const projectOptions = loadProjectOptions()
const {
  applyProjectFieldsToDraft,
  isDemoClientCustomer,
  optionLabelForIndex,
  projectFieldsEqual,
  projectFieldsFromDraft,
  projectRecordIdForDraft,
  remapStaffingCodesForDateRange,
  recordsOutsideProject,
} = projectOptions

test("legacy estimates with the same project fields resolve to the same project id", () => {
  const base = buildDraft({
    projectId: "26-AE-0001",
    projectName: "Acme Spring Summit",
    startDate: "2026-07-06",
    endDate: "2026-07-17",
  })

  assert.equal(projectRecordIdForDraft(base), projectRecordIdForDraft({ ...base, estimateProvidedFor: "Other" }))
  assert.notEqual(projectRecordIdForDraft(base), projectRecordIdForDraft({ ...base, projectId: "26-AE-0001-FY28" }))
})

test("option labels advance past Z", () => {
  assert.equal(optionLabelForIndex(0), "Option A")
  assert.equal(optionLabelForIndex(25), "Option Z")
  assert.equal(optionLabelForIndex(26), "Option AA")
})

test("project deletion removes every option in that project and preserves other projects", () => {
  const records = [
    { id: "estimate-a", projectRecordId: "project-target" },
    { id: "estimate-b", projectRecordId: "project-target" },
    { id: "estimate-c", projectRecordId: "project-kept" },
  ]

  assert.deepEqual(
    recordsOutsideProject(records, "project-target").map((record) => record.id),
    ["estimate-c"]
  )
})

test("project fields can be propagated without changing option-owned values", () => {
  const optionDraft = buildDraft({
    estimateProvidedFor: "Client A",
    quotedBy: "Estimator A",
    quoteCreated: "2026-06-25",
    priceBookId: "fy27",
  })
  const projectDraft = buildDraft({
    projectName: "New Project Name",
    projectLocation: "Springfield, WA",
    customerId: "acme-events",
    clientVendorId: "1234567",
    clientPoNumber: "PO-1",
  })

  const updated = applyProjectFieldsToDraft(optionDraft, projectFieldsFromDraft(projectDraft))

  assert.equal(updated.projectName, "New Project Name")
  assert.equal(updated.projectLocation, "Springfield, WA")
  assert.equal(updated.estimateProvidedFor, "Client A")
  assert.equal(updated.quotedBy, "Estimator A")
  assert.equal(updated.quoteCreated, "2026-06-25")
  assert.equal(updated.priceBookId, "fy27")
})

test("a locked option never inherits schedule or pricing fields from a sibling", () => {
  // Option A is locked and in review, quoted over a 12-day event.
  const lockedOption = buildDraft({
    projectName: "Acme Spring Summit",
    startDate: "2026-07-06",
    endDate: "2026-07-17",
    customerId: "acme-events",
    market: "US",
    snapshotLocked: true,
  })
  // The PM shortens Option B to a 3-day scenario and switches it to the UK card.
  const editedSibling = buildDraft({
    projectName: "Acme Spring Summit",
    projectLocation: "Springfield, WA",
    startDate: "2026-07-06",
    endDate: "2026-07-08",
    customerId: "default",
    market: "UK",
    clientPoNumber: "PO-9",
  })

  const updated = applyProjectFieldsToDraft(lockedOption, projectFieldsFromDraft(editedSibling), {
    preservePricingFields: true,
  })

  // Money-bearing fields stay frozen: the 12-day event keeps its coded days.
  assert.equal(updated.endDate, "2026-07-17")
  assert.equal(updated.startDate, "2026-07-06")
  assert.equal(updated.customerId, "acme-events")
  assert.equal(updated.market, "US")
  // Shared project identity still tracks the project.
  assert.equal(updated.projectName, "Acme Spring Summit")
  assert.equal(updated.projectLocation, "Springfield, WA")
  assert.equal(updated.clientPoNumber, "PO-9")
})

test("an unlocked option still follows the project schedule", () => {
  const openOption = buildDraft({
    startDate: "2026-07-06",
    endDate: "2026-07-17",
    market: "US",
    codes: { areaOne: { "0_0": "TR", "0_4": "OS", "1_11": "TR" } },
  })
  const editedSibling = buildDraft({ startDate: "2026-07-08", endDate: "2026-07-14", market: "UK" })

  const updated = applyProjectFieldsToDraft(openOption, projectFieldsFromDraft(editedSibling))

  assert.equal(updated.startDate, "2026-07-08")
  assert.equal(updated.endDate, "2026-07-14")
  assert.equal(updated.market, "UK")
  assert.deepEqual(
    JSON.parse(JSON.stringify(updated.codes)),
    { areaOne: { "0_2": "OS" } },
    "the Jul 10 assignment stays on Jul 10; assignments outside the new range are removed"
  )
})

test("staffing date remapping preserves absolute dates across a month boundary", () => {
  const remapped = remapStaffingCodesForDateRange(
    { tour: { "0_0": "TR", "0_30": "OS", "1_61": "TR" } },
    "2026-10-02",
    "2026-11-01",
    "2027-01-31"
  )

  assert.deepEqual(
    JSON.parse(JSON.stringify(remapped)),
    { tour: { "0_0": "OS", "1_31": "TR" } },
    "Nov 1 and Dec 2 keep their calendar dates when October is removed"
  )
})

test("projectFieldsEqual detects a no-op propagation", () => {
  const draft = buildDraft({ projectName: "Acme Spring Summit", endDate: "2026-07-17" })
  const same = applyProjectFieldsToDraft(draft, projectFieldsFromDraft(buildDraft({ projectName: "Acme Spring Summit", endDate: "2026-07-17" })))
  const different = applyProjectFieldsToDraft(draft, projectFieldsFromDraft(buildDraft({ projectName: "Renamed", endDate: "2026-07-17" })))

  assert.equal(projectFieldsEqual(draft, same), true, "an unchanged sibling must not be re-saved")
  assert.equal(projectFieldsEqual(draft, different), false)
})

test("demo client customer detection supports local and Supabase ids", () => {
  assert.equal(isDemoClientCustomer({ id: "acme-events", name: "Acme Events" }), true)
  assert.equal(isDemoClientCustomer({ id: "00000000-0000-4000-8000-000000000001", name: "Acme Events" }), true)
  assert.equal(isDemoClientCustomer({ id: "default", name: "Default customer" }), false)
})

test("new estimates leave quoted by blank", () => {
  const workspaceSource = readFileSync(
    new URL("../src/components/workspace/workspace-foundation.tsx", import.meta.url),
    "utf8"
  )

  assert.match(workspaceSource, /export const DEFAULT_QUOTED_BY = ""/)
  assert.match(workspaceSource, /quotedBy: DEFAULT_QUOTED_BY/)
})

function loadProjectOptions() {
  const source = readFileSync(new URL("../src/lib/project-options.ts", import.meta.url), "utf8")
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

  new vm.Script(outputText, { filename: "project-options.cjs" }).runInContext(context)

  return compiledModule.exports
}

function buildDraft(overrides = {}) {
  return {
    projectName: "Acme Spring Summit",
    projectId: "26-AE-0001",
    estimateProvidedFor: "Sam Patel",
    projectLocation: "Springfield, WA",
    quotedBy: "Jordan Lee",
    quoteCreated: "2026-06-25",
    clientVendorId: "",
    clientPoNumber: "",
    status: "draft",
    startDate: "2026-07-06",
    endDate: "2026-07-17",
    customerId: "acme-events",
    priceBookId: "fy27",
    priceBookSnapshot: {},
    market: "US",
    areas: [],
    codes: {},
    expenseMode: "all",
    expRatesAll: {},
    expRatesArea: {},
    taxRatesArea: {},
    snapshotLocked: false,
    ...overrides,
  }
}
