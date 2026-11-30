import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const { isMissingOptionalColumnError, queryWithOptionalColumns } = loadModule()

test("optional customer columns retry without invoice_bill_to and normalize it to null", async () => {
  const selections = []
  const rows = await queryWithOptionalColumns({
    requiredColumns: ["id", "name"],
    optionalColumns: ["invoice_bill_to"],
    async query(columns) {
      selections.push([...columns])
      if (columns.includes("invoice_bill_to")) {
        return {
          data: null,
          error: {
            code: "PGRST204",
            message: "Could not find the 'invoice_bill_to' column of 'customers' in the schema cache",
          },
        }
      }
      return { data: [{ id: "customer-1", name: "Customer" }], error: null }
    },
  })

  assert.deepEqual(selections, [
    ["id", "name", "invoice_bill_to"],
    ["id", "name"],
  ])
  assert.deepEqual(JSON.parse(JSON.stringify(rows)), [
    { id: "customer-1", name: "Customer", invoice_bill_to: null },
  ])
})

test("optional-column fallback supports Postgres undefined-column errors", () => {
  assert.equal(isMissingOptionalColumnError({
    code: "42703",
    message: "column customers.invoice_bill_to does not exist",
  }, "invoice_bill_to"), true)
})

test("unrelated permission, network, and unknown-column errors stay fatal", async () => {
  const errors = [
    { code: "42501", message: "permission denied for table customers" },
    { code: "PGRST301", message: "JWT expired" },
    { code: "42703", message: "column customers.required_field does not exist" },
  ]

  for (const error of errors) {
    await assert.rejects(
      queryWithOptionalColumns({
        requiredColumns: ["id"],
        optionalColumns: ["invoice_bill_to"],
        async query() {
          return { data: null, error }
        },
      }),
      (received) => received === error,
    )
  }
})

function loadModule() {
  const source = readFileSync(new URL("../src/lib/supabase/optional-columns.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const compiledModule = { exports: {} }
  const context = vm.createContext({ console, exports: compiledModule.exports, module: compiledModule })
  new vm.Script(outputText, { filename: "optional-columns.cjs" }).runInContext(context)
  return compiledModule.exports
}
