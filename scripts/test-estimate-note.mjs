import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const { ESTIMATE_NOTE_MAX_LENGTH, displayedEstimateNote, normalizeEstimateNote } = loadModule()

test("estimate notes preserve editable text up to the document limit", () => {
  assert.equal(normalizeEstimateNote("  Customer note  "), "  Customer note  ")
  assert.equal(normalizeEstimateNote("x".repeat(ESTIMATE_NOTE_MAX_LENGTH + 50)).length, ESTIMATE_NOTE_MAX_LENGTH)
  assert.equal(normalizeEstimateNote(null), "")
})

test("document rendering omits whitespace-only notes", () => {
  assert.equal(displayedEstimateNote("   "), "")
  assert.equal(displayedEstimateNote("  Customer note  "), "Customer note")
})

function loadModule() {
  const source = readFileSync(new URL("../src/lib/estimate-note.ts", import.meta.url), "utf8")
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const noteModule = { exports: {} }
  new vm.Script(output).runInContext(vm.createContext({
    module: noteModule,
    exports: noteModule.exports,
  }))
  return noteModule.exports
}
