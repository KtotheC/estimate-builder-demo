import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const {
  canonicalStaffingLabel,
  normalizeStaffingLabel,
  preserveCapturedRole,
  reRateRoleToLibrary,
  resolveRoleName,
  roleRateDiffersFromLibrary,
  staffingLabelOptions,
} = loadRoleRates()

// Mirrors `demoClientRoleLibrary` in estimate-workspace.tsx: flat rates, no TR/OS split.
const roleLibrary = [
  { id: "technician", name: "Technician", category: "Onsite Day Rates", rate: 800 },
  { id: "lead-technician", name: "Lead Technician", category: "Onsite Day Rates", rate: 950 },
  { id: "project-manager", name: "Project Manager", category: "Onsite Day Rates", rate: 1100 },
]

const legacyNames = { "AV Tech": "Technician", "AV Lead": "Lead Technician" }

test("loading an estimate keeps the split rate it captured", () => {
  // Admin priced Technician at TR $1,234 / OS $1,050; the estimate captured that.
  const captured = { id: "row-1", name: "Technician", category: "Onsite Day Rates", rate: 800, trRate: 1234, osRate: 800 }

  const loaded = preserveCapturedRole(captured, roleLibrary, legacyNames)

  assert.equal(loaded.trRate, 1234, "reload must not reprice TR days to the library rate")
  assert.equal(loaded.osRate, 800)
  assert.equal(loaded.rate, 800)
  assert.equal(loaded.id, "row-1")
})

test("loading and explicit re-rating preserve a normalized staffing subgroup label", () => {
  const captured = {
    id: "row-labeled",
    name: "Technician",
    category: "Onsite Day Rates",
    rate: 999,
    staffingLabel: "  Breakouts   East  ",
  }

  const loaded = preserveCapturedRole(captured, roleLibrary, legacyNames)
  const rerated = reRateRoleToLibrary(loaded, roleLibrary, legacyNames)

  assert.equal(loaded.staffingLabel, "Breakouts East")
  assert.equal(rerated.staffingLabel, "Breakouts East")
  assert.equal(rerated.rate, 800)
})

test("staffing subgroup labels are bounded and invalid values are dropped", () => {
  assert.equal(normalizeStaffingLabel("  Office   Team  "), "Office Team")
  assert.equal(normalizeStaffingLabel("x".repeat(60)), "x".repeat(40))
  assert.equal(normalizeStaffingLabel("   "), undefined)
  assert.equal(normalizeStaffingLabel({ label: "ASL" }), undefined)
  assert.equal(canonicalStaffingLabel(" office ", ["Office", "Breakouts"]), "Office")
  assert.equal(canonicalStaffingLabel("ASL", ["Office", "Breakouts"]), "ASL")
})

test("existing staffing subgroup labels are reusable in first-use order without case duplicates", () => {
  const labels = staffingLabelOptions([
    { positions: [
      { ...roleLibrary[0], staffingLabel: "Office" },
      { ...roleLibrary[1], staffingLabel: "Breakouts" },
    ] },
    { positions: [
      { ...roleLibrary[2], staffingLabel: " office " },
      { ...roleLibrary[0], staffingLabel: "ASL" },
    ] },
  ])

  assert.deepEqual([...labels], ["Office", "Breakouts", "ASL"])
})

test("a role the rate card does not carry keeps its title and rate", () => {
  const captured = { id: "row-2", name: "Rigger", category: "Custom", rate: 875 }

  const loaded = preserveCapturedRole(captured, roleLibrary, legacyNames)

  assert.equal(loaded.name, "Rigger", "unknown titles must not collapse onto Technician")
  assert.equal(loaded.rate, 875)
  assert.equal(loaded.category, "Custom")
})

test("legacy role aliases are renamed but keep their captured rate", () => {
  const captured = { id: "row-3", name: "AV Tech", category: "Onsite Day Rates", rate: 990 }

  const loaded = preserveCapturedRole(captured, roleLibrary, legacyNames)

  assert.equal(loaded.name, "Technician")
  assert.equal(loaded.rate, 990, "renaming a legacy role must not reprice it")
})

test("a row that never stored a rate is repaired from the library", () => {
  const legacy = { id: "row-4", name: "Lead Technician", category: "Onsite Day Rates" }

  const loaded = preserveCapturedRole(legacy, roleLibrary, legacyNames)

  assert.equal(loaded.rate, 950)
  assert.equal(loaded.trRate, undefined)
})

test("a zero rate is a real value, not a missing one", () => {
  const captured = { id: "row-5", name: "Technician", category: "Onsite Day Rates", rate: 0 }

  assert.equal(preserveCapturedRole(captured, roleLibrary, legacyNames).rate, 0)
})

test("garbage rates fall back to the library instead of poisoning totals", () => {
  const corrupt = { id: "row-6", name: "Technician", category: "Onsite Day Rates", rate: Number.NaN, trRate: -5 }

  const loaded = preserveCapturedRole(corrupt, roleLibrary, legacyNames)

  assert.equal(loaded.rate, 800)
  assert.equal(loaded.trRate, undefined, "a negative TR rate is dropped, not carried into money math")
})

test("explicit re-rate replaces rates and drops a stale split, keeping the row id", () => {
  const captured = { id: "row-7", name: "Technician", category: "Onsite Day Rates", rate: 999, trRate: 1234, osRate: 999 }

  const rerated = reRateRoleToLibrary(captured, roleLibrary, legacyNames)

  assert.equal(rerated.rate, 800)
  assert.equal(rerated.trRate, undefined, "library has no split, so the old split must not survive")
  assert.equal(rerated.id, "row-7", "re-rating keeps the staffing row identity")
})

test("explicit re-rate leaves an unmatched role at its captured rate", () => {
  const captured = { id: "row-8", name: "Rigger", category: "Custom", rate: 875 }

  const rerated = reRateRoleToLibrary(captured, roleLibrary, legacyNames)

  assert.equal(rerated.name, "Rigger")
  assert.equal(rerated.rate, 875)
})

test("resolveRoleName keeps unknown titles and maps only resolvable aliases", () => {
  assert.equal(resolveRoleName("Technician", roleLibrary, legacyNames), "Technician")
  assert.equal(resolveRoleName("AV Tech", roleLibrary, legacyNames), "Technician")
  assert.equal(resolveRoleName("Rigger", roleLibrary, legacyNames), "Rigger")
  // Alias pointing at a role this card doesn't carry: keep the captured title.
  assert.equal(resolveRoleName("AV Tech", [roleLibrary[2]], legacyNames), "AV Tech")
})

test("roleRateDiffersFromLibrary flags rows a refresh would reprice", () => {
  const stale = { id: "a", name: "Technician", category: "Onsite Day Rates", rate: 800, trRate: 1234 }
  const current = { id: "b", name: "Technician", category: "Onsite Day Rates", rate: 800 }

  assert.equal(roleRateDiffersFromLibrary(stale, roleLibrary, legacyNames), true)
  assert.equal(roleRateDiffersFromLibrary(current, roleLibrary, legacyNames), false)
})

function loadRoleRates() {
  const source = readFileSync(new URL("../src/lib/role-rates.ts", import.meta.url), "utf8")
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

  new vm.Script(outputText, { filename: "role-rates.cjs" }).runInContext(context)

  return compiledModule.exports
}
