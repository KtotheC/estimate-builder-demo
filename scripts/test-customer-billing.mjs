import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const { loadCustomerInvoiceBillTo, normalizeInvoiceBillTo } = loadModule()

test("bill-to text trims outer whitespace and preserves internal lines", () => {
  assert.equal(
    normalizeInvoiceBillTo("  Acme Events Inc.\nAttn: Accounts Payable\n  100 Example Street  "),
    "Acme Events Inc.\nAttn: Accounts Payable\n  100 Example Street"
  )
})

test("blank and non-string bill-to values normalize to null", () => {
  assert.equal(normalizeInvoiceBillTo(" \n \t "), null)
  assert.equal(normalizeInvoiceBillTo(undefined), null)
})

test("bill-to loading reads the customer directly without a rate-card dependency", async () => {
  const client = customerClient({ invoice_bill_to: "  Demo Customer\nAccounts Payable  " })
  assert.equal(
    await loadCustomerInvoiceBillTo(client, "00000000-0000-4000-8000-0000000000c1"),
    "Demo Customer\nAccounts Payable"
  )
  assert.deepEqual(client.calls, [
    ["from", "customers"],
    ["select", "invoice_bill_to"],
    ["eq", "id", "00000000-0000-4000-8000-0000000000c1"],
    ["maybeSingle"],
  ])
})

test("local customer ids do not issue database queries", async () => {
  const client = customerClient({ invoice_bill_to: "Ignored" })
  assert.equal(await loadCustomerInvoiceBillTo(client, "acme-events"), null)
  assert.deepEqual(client.calls, [])
})

function customerClient(data) {
  const calls = []
  const query = {
    select(columns) {
      calls.push(["select", columns])
      return query
    },
    eq(column, value) {
      calls.push(["eq", column, value])
      return query
    },
    async maybeSingle() {
      calls.push(["maybeSingle"])
      return { data, error: null }
    },
  }
  return {
    calls,
    from(table) {
      calls.push(["from", table])
      return query
    },
  }
}

function loadModule() {
  const source = readFileSync(new URL("../src/lib/supabase/customer-billing.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const compiledModule = { exports: {} }
  const context = vm.createContext({ console, exports: compiledModule.exports, module: compiledModule })
  new vm.Script(outputText, { filename: "customer-billing.cjs" }).runInContext(context)
  return compiledModule.exports
}
