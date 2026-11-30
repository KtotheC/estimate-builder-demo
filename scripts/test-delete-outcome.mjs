import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const { deleteOutcomeAllowsLocalRemoval, readDeleteOutcome } = loadModule()

test("delete RPC outcomes fail closed when the server contract changes", () => {
  assert.equal(readDeleteOutcome("delete_record", "deleted"), "deleted")
  assert.equal(readDeleteOutcome("delete_record", "absent"), "absent")
  assert.equal(readDeleteOutcome("delete_record", "refused"), "refused")
  assert.throws(
    () => readDeleteOutcome("delete_record", "unknown"),
    /delete_record returned an unrecognized outcome/
  )
  assert.throws(
    () => readDeleteOutcome("delete_record", null),
    /delete_record returned an unrecognized outcome/
  )
})

test("only deleted or never-synced absent records can be removed locally", () => {
  assert.equal(deleteOutcomeAllowsLocalRemoval("deleted", true), true)
  assert.equal(deleteOutcomeAllowsLocalRemoval("deleted", false), true)
  assert.equal(deleteOutcomeAllowsLocalRemoval("absent", false), true)
  assert.equal(deleteOutcomeAllowsLocalRemoval("absent", true), false)
  assert.equal(deleteOutcomeAllowsLocalRemoval("refused", false), false)
  assert.equal(deleteOutcomeAllowsLocalRemoval("refused", true), false)
})

function loadModule() {
  const source = readFileSync(new URL("../src/lib/delete-outcome.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  })
  const compiledModule = { exports: {} }
  const context = vm.createContext({
    exports: compiledModule.exports,
    module: compiledModule,
  })

  new vm.Script(outputText, { filename: "delete-outcome.cjs" }).runInContext(context)

  return compiledModule.exports
}
