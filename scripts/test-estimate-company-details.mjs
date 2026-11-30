import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const {
  displayedUkQuoteNumber,
  estimateCompanyDetails,
  estimateDocumentHeaderFields,
  estimateTaxesEnabled,
  formatEstimateDocumentDate,
} = loadModule()

test("UK estimates use the Demo Event Services Ltd address", () => {
  const details = estimateCompanyDetails("UK", "GBP")

  assert.equal(details.website, null)
  assert.deepEqual(Array.from(details.addressLines), [
    "Demo Event Services Ltd",
    "1 Example Street",
    "Exampletown",
    "EX1 2MP",
    "Tel: 01632 960000",
  ])
  assert.deepEqual(Array.from(details.emphasizedLineIndexes), [0])
  assert.deepEqual({ ...details.legalFooter }, {
    registration: "Registered no: 00000000",
    registeredOffice: "Registered Office 1 Example Street, Exampletown",
    vatNumber: "VAT No: GB 000 0000 00",
  })
})

test("US estimates retain the Springfield address", () => {
  const details = estimateCompanyDetails("US", "USD")

  assert.equal(details.website, "www.example.com")
  assert.deepEqual(Array.from(details.addressLines), [
    "123 Example Avenue, Suite 100",
    "Springfield, WA 98000",
  ])
  assert.equal(details.legalFooter, null)
})

test("legacy PDF inputs without a market infer UK details from GBP", () => {
  assert.equal(estimateCompanyDetails(undefined, "GBP").addressLines[0], "Demo Event Services Ltd")
  assert.equal(estimateCompanyDetails("US", "GBP").addressLines[0], "123 Example Avenue, Suite 100")
})

test("UK estimates are tax-free while US estimates retain taxes", () => {
  assert.equal(estimateTaxesEnabled("UK", "GBP"), false)
  assert.equal(estimateTaxesEnabled(undefined, "GBP"), false, "legacy GBP estimates follow the UK policy")
  assert.equal(estimateTaxesEnabled("US", "USD"), true)
  assert.equal(estimateTaxesEnabled("US", "GBP"), true, "an explicit US market remains authoritative")
})

test("UK estimate dates use day, month, and four-digit year", () => {
  assert.equal(formatEstimateDocumentDate("2026-07-31", "UK", "GBP"), "31/07/2026")
  assert.equal(formatEstimateDocumentDate("2026-08-03", "UK", "GBP"), "03/08/2026")
})

test("US estimate dates retain their existing display format", () => {
  assert.equal(formatEstimateDocumentDate("2026-07-31", "US", "USD"), "7/31/26")
  assert.equal(formatEstimateDocumentDate("2026-08-03", "US", "USD"), "8/3/26")
})

test("legacy GBP documents use UK dates and malformed dates remain visible", () => {
  assert.equal(formatEstimateDocumentDate("2026-07-31", undefined, "GBP"), "31/07/2026")
  assert.equal(formatEstimateDocumentDate("2026-02-31", "UK", "GBP"), "2026-02-31")
  assert.equal(formatEstimateDocumentDate("not-a-date", "UK", "GBP"), "not-a-date")
})

test("UK estimate headers include a populated quote number after Quote Created", () => {
  const fields = estimateDocumentHeaderFields({
    estimateProvidedFor: "Client",
    projectName: "UK Event",
    projectLocation: "Exampletown",
    startDate: "2026-08-03",
    endDate: "2026-08-07",
    quotedBy: "Estimator",
    quoteCreated: "2026-07-31",
    ukQuoteNumber: "  Q10234  ",
    market: "UK",
    currency: "GBP",
  })

  assert.deepEqual(Array.from(fields, (field) => Array.from(field)).slice(-2), [
    ["Quote Created", "31/07/2026"],
    ["Quote No", "Q10234"],
  ])
})

test("UK quote numbers are omitted from US and blank customer documents", () => {
  assert.equal(displayedUkQuoteNumber("Q10234", "US", "USD"), "")
  assert.equal(displayedUkQuoteNumber("   ", "UK", "GBP"), "")
})

test("PDF and print estimates share the market-aware header and UK legal footer", () => {
  for (const path of [
    "../src/lib/client-estimate-pdf.ts",
    "../src/components/workspace/client-print-document.tsx",
  ]) {
    const source = readFileSync(new URL(path, import.meta.url), "utf8")
    assert.match(source, /estimateDocumentHeaderFields/)
    assert.match(source, /legalFooter/)
  }
})

test("UK legal footer follows the quote instead of the page edge", () => {
  const pdfSource = readFileSync(new URL("../src/lib/client-estimate-pdf.ts", import.meta.url), "utf8")
  assert.match(pdfSource, /const estimateTableBottom = drawEstimateTable/)
  assert.match(pdfSource, /const y = quoteBottom \+ 28/)

  const printSource = readFileSync(
    new URL("../src/components/workspace/client-print-document.tsx", import.meta.url),
    "utf8"
  )
  assert.match(printSource, /<footer className="mt-\[0\.38in\] grid/)
  assert.doesNotMatch(printSource, /<footer className="[^"]*bottom-/)
})

test("UK editors omit the estimate-tax table and B&O rate control", () => {
  const expensesSource = readFileSync(
    new URL("../src/components/workspace/expenses-view.tsx", import.meta.url),
    "utf8"
  )
  const adminSource = readFileSync(
    new URL("../src/components/admin-customer-pricing.tsx", import.meta.url),
    "utf8"
  )

  assert.match(expensesSource, /\{taxesEnabled \? \(\s*<TaxByAreaTable/)
  assert.match(adminSource, /\{market === "US" \? \(\s*<PercentField label="B&O rate on expenses"/)
})

function loadModule() {
  const source = readFileSync(new URL("../src/lib/estimate-company-details.ts", import.meta.url), "utf8")
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const loadedModule = { exports: {} }
  new vm.Script(output).runInContext(vm.createContext({
    module: loadedModule,
    exports: loadedModule.exports,
    require: () => ({}),
  }))
  return loadedModule.exports
}
