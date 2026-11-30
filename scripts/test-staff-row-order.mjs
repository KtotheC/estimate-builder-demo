import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const { reorderedRowIndexes, reorderRows, reorderRowCodes } = loadModule()

test("reorders a position before another row and keeps its dated assignments attached", () => {
  const order = reorderedRowIndexes(4, 3, 1, "before")
  const positions = reorderRows(["Lead", "Tech A", "Tech B", "PM"], order)
  const codes = reorderRowCodes({
    "0_0": "TR",
    "1_1": "OS",
    "2_2": "TR",
    "3_3": "OS",
  }, order)

  assert.deepEqual([...order], [0, 3, 1, 2])
  assert.deepEqual([...positions], ["Lead", "PM", "Tech A", "Tech B"])
  assert.deepEqual({ ...codes }, {
    "0_0": "TR",
    "2_1": "OS",
    "3_2": "TR",
    "1_3": "OS",
  })
})

test("reorders a position after another row", () => {
  const order = reorderedRowIndexes(4, 0, 2, "after")
  assert.deepEqual([...order], [1, 2, 0, 3])
  assert.deepEqual([...reorderRows(["A", "B", "C", "D"], order)], ["B", "C", "A", "D"])
})

test("invalid and same-row moves are no-ops", () => {
  assert.deepEqual([...reorderedRowIndexes(3, 1, 1, "before")], [0, 1, 2])
  assert.deepEqual([...reorderedRowIndexes(3, -1, 2, "after")], [0, 1, 2])
  assert.deepEqual([...reorderedRowIndexes(3, 0, 4, "after")], [0, 1, 2])
})

function loadModule() {
  const source = readFileSync(new URL("../src/lib/staff-row-order.ts", import.meta.url), "utf8")
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const staffOrderModule = { exports: {} }
  new vm.Script(output).runInContext(vm.createContext({
    module: staffOrderModule,
    exports: staffOrderModule.exports,
  }))
  return staffOrderModule.exports
}
