import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const { staffGridChooserPosition } = loadModule()

test("positions the chooser beside an unscrolled grid cell", () => {
  assert.deepEqual({ ...staffGridChooserPosition({
    pointerX: 420,
    pointerY: 260,
    gridLeft: 100,
    gridTop: 100,
    scrollLeft: 0,
    scrollTop: 0,
    viewportWidth: 800,
    viewportHeight: 500,
  }) }, { x: 328, y: 168 })
})

test("adds the grid scroll offset so the chooser stays beside a later date", () => {
  assert.deepEqual({ ...staffGridChooserPosition({
    pointerX: 420,
    pointerY: 260,
    gridLeft: 100,
    gridTop: 100,
    scrollLeft: 900,
    scrollTop: 40,
    viewportWidth: 800,
    viewportHeight: 500,
  }) }, { x: 1228, y: 208 })
})

test("clamps the chooser inside the visible grid viewport after scrolling", () => {
  assert.deepEqual({ ...staffGridChooserPosition({
    pointerX: 895,
    pointerY: 595,
    gridLeft: 100,
    gridTop: 100,
    scrollLeft: 900,
    scrollTop: 40,
    viewportWidth: 800,
    viewportHeight: 500,
  }) }, { x: 1496, y: 380 })
})

function loadModule() {
  const source = readFileSync(new URL("../src/lib/staff-grid-selection.ts", import.meta.url), "utf8")
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const selectionModule = { exports: {} }
  new vm.Script(output).runInContext(vm.createContext({
    module: selectionModule,
    exports: selectionModule.exports,
  }))
  return selectionModule.exports
}
