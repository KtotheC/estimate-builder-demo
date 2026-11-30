import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const { normalizeMoneyDraft, parseMoneyInput } = loadModule()

test("money parsing preserves cents and common currency formatting", () => {
  assert.equal(parseMoneyInput("86.50"), 86.5)
  assert.equal(parseMoneyInput("1,100.25"), 1100.25)
  assert.equal(parseMoneyInput("$ 1,100.25"), 1100.25)
  assert.equal(parseMoneyInput("£86.5"), 86.5)
})

test("money parsing rounds to cents without concatenating invalid characters", () => {
  assert.equal(parseMoneyInput("86.501"), 86.5)
  assert.equal(parseMoneyInput("86abc50"), 0)
  assert.equal(parseMoneyInput(""), 0)
})

test("editable money drafts allow normal decimal entry and reject malformed text", () => {
  assert.equal(normalizeMoneyDraft("86."), "86.")
  assert.equal(normalizeMoneyDraft("86.50"), "86.50")
  assert.equal(normalizeMoneyDraft("$1,100.25"), "1100.25")
  assert.equal(normalizeMoneyDraft("86.501"), null)
  assert.equal(normalizeMoneyDraft("86abc50"), null)
})

function loadModule() {
  const source = readFileSync(new URL("../src/lib/money-input.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const compiledModule = { exports: {} }
  const context = vm.createContext({ console, exports: compiledModule.exports, module: compiledModule, Number, Math })
  new vm.Script(outputText, { filename: "money-input.cjs" }).runInContext(context)
  return compiledModule.exports
}
