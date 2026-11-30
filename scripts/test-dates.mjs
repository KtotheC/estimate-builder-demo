import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const { MAX_EVENT_DAYS, buildDateColumns, isPlausibleEventDate, normalizeDateRange } = loadModule()

// A native date input emits every intermediate value while a year is typed: 2026 -> 2027 goes via
// 0002, 0020, 0202. Each is a well-formed ISO date, so isValidISODate accepts them and the staffing
// remap then drops every code as out-of-range — the calendar silently wiped the staff grid.
test("implausible years from a half-typed date are rejected", () => {
  assert.equal(isPlausibleEventDate("2026-07-06"), true)
  assert.equal(isPlausibleEventDate("2000-01-01"), true)
  assert.equal(isPlausibleEventDate("2100-12-31"), true)

  assert.equal(isPlausibleEventDate("0002-07-06"), false, "year typed one digit in")
  assert.equal(isPlausibleEventDate("0020-07-06"), false, "two digits in")
  assert.equal(isPlausibleEventDate("0202-07-06"), false, "three digits in")
  assert.equal(isPlausibleEventDate("1999-12-31"), false)
  assert.equal(isPlausibleEventDate("2101-01-01"), false)

  assert.equal(isPlausibleEventDate(""), false)
  assert.equal(isPlausibleEventDate("2026-13-01"), false, "still rejects malformed dates")
})

test("event dates support a full 365-day window", () => {
  const range = normalizeDateRange("2026-01-01", "2026-12-31")

  assert.equal(MAX_EVENT_DAYS, 365)
  assert.equal(range.startDate, "2026-01-01")
  assert.equal(range.endDate, "2026-12-31")
  assert.equal(range.numDays, 365)
  assert.equal(range.clamped, false)
})

test("event dates clamp ranges longer than 365 days", () => {
  const range = normalizeDateRange("2026-01-01", "2027-01-01")

  assert.equal(range.endDate, "2026-12-31")
  assert.equal(range.numDays, 365)
  assert.equal(range.clamped, true)
})

test("date columns include the final day of a full-year estimate", () => {
  const columns = buildDateColumns("2026-01-01", "2026-12-31")

  assert.equal(columns.length, 365)
  assert.equal(columns[0].iso, "2026-01-01")
  assert.equal(columns.at(-1).iso, "2026-12-31")
})

test("date columns identify weekends without local timezone drift", () => {
  const columns = buildDateColumns("2026-07-17", "2026-07-20")

  assert.equal(columns[0].isWeekend, false)
  assert.equal(columns[1].isWeekend, true)
  assert.equal(columns[2].isWeekend, true)
  assert.equal(columns[3].isWeekend, false)
})

function loadModule() {
  const source = readFileSync(new URL("../src/lib/dates.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const compiledModule = { exports: {} }
  const context = vm.createContext({ console, exports: compiledModule.exports, module: compiledModule })
  new vm.Script(outputText, { filename: "dates.cjs" }).runInContext(context)
  return compiledModule.exports
}
