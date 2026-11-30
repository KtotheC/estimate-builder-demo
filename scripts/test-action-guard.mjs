import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const { createActionGuard } = loadModule()

test("the same action cannot begin twice until it is released", () => {
  const guard = createActionGuard()

  assert.equal(guard.begin("duplicate:estimate-1"), true)
  assert.equal(guard.begin("duplicate:estimate-1"), false)
  guard.release("duplicate:estimate-1")
  assert.equal(guard.begin("duplicate:estimate-1"), true)
})

test("different records have independent action guards", () => {
  const guard = createActionGuard()

  assert.equal(guard.begin("duplicate:estimate-1"), true)
  assert.equal(guard.begin("duplicate:estimate-2"), true)
})

test("clear releases every guarded action", () => {
  const guard = createActionGuard()
  guard.begin("project:1")
  guard.begin("project:2")

  guard.clear()

  assert.equal(guard.begin("project:1"), true)
  assert.equal(guard.begin("project:2"), true)
})

function loadModule() {
  const source = readFileSync(new URL("../src/lib/action-guard.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const compiledModule = { exports: {} }
  const context = vm.createContext({ console, exports: compiledModule.exports, module: compiledModule, Set })
  new vm.Script(outputText, { filename: "action-guard.cjs" }).runInContext(context)
  return compiledModule.exports
}
