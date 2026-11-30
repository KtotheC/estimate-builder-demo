import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

test("PDF downloads use a temporary Blob URL and clean it up", () => {
  const events = []
  const anchor = {
    style: {},
    click: () => events.push("click"),
    remove: () => events.push("remove"),
  }
  const { downloadPdfBlob } = loadModule({
    document: {
      createElement: (tag) => {
        assert.equal(tag, "a")
        return anchor
      },
      body: {
        appendChild: (element) => {
          assert.equal(element, anchor)
          events.push("append")
        },
      },
    },
    URL: {
      createObjectURL: (blob) => {
        assert.equal(blob, testBlob)
        events.push("create")
        return "blob:test-pdf"
      },
      revokeObjectURL: (url) => {
        assert.equal(url, "blob:test-pdf")
        events.push("revoke")
      },
    },
    window: {
      setTimeout: (callback) => {
        callback()
        return 1
      },
    },
  })

  const testBlob = { type: "application/pdf" }
  downloadPdfBlob(testBlob, "estimate.pdf")

  assert.equal(anchor.href, "blob:test-pdf")
  assert.equal(anchor.download, "estimate.pdf")
  assert.equal(anchor.style.display, "none")
  assert.deepEqual(events, ["create", "append", "click", "remove", "revoke"])
})

test("direct estimate and invoice exports use the Blob download helper", () => {
  for (const path of [
    "../src/lib/client-estimate-pdf.ts",
    "../src/lib/client-invoice-pdf.ts",
  ]) {
    const source = readFileSync(new URL(path, import.meta.url), "utf8")
    assert.match(source, /downloadPdfBlob\(doc\.output\("blob"\)/)
    assert.doesNotMatch(source, /doc\.save\(/)
  }
})

test("invoice PDF reads public line labels from the shared invoice model", () => {
  const source = readFileSync(new URL("../src/lib/client-invoice-pdf.ts", import.meta.url), "utf8")
  assert.match(source, /invoiceLineLabel/)
  assert.doesNotMatch(source, /CA Only|WA Only|Rental Equipment Tax|Labor Tax/)
})

test("invoice PDF follows the approved white invoice layout and includes invoice notes", () => {
  const source = readFileSync(new URL("../src/lib/client-invoice-pdf.ts", import.meta.url), "utf8")
  assert.match(source, /input\.invoice\.projectIdLabel[^\n]+PAGE_WIDTH \/ 2/)
  assert.match(source, /drawInvoiceNote/)
  assert.match(source, /displayedEstimateNote\(input\.invoice\.note\)/)
  assert.doesNotMatch(source, /fillRect\(doc, TABLE_LEFT, 130/)
  assert.doesNotMatch(source, /Invoice # \$\{/)
  assert.match(source, /input\.invoice\.customerAddress\?\.trim\(\) \|\| input\.customerBillTo/)
  assert.match(source, /billToLines\.length \? billToBottom \+ 24 : 235/)
  assert.doesNotMatch(source, /Math\.max\(280, billToBottom/)
  assert.match(source, /input\.includeDemoClientFields[\s\S]+Vendor ID #:/)
  assert.match(source, /input\.customerName\.trim\(\) \|\| "Customer"\} PO #:/)
  assert.doesNotMatch(source, /\? "PO #:"/)
  assert.match(source, /const taxAndDiscountRows:[\s\S]+laborTax[\s\S]+equipmentTax[\s\S]+shippingTax[\s\S]+eventDiscount[\s\S]+overallProjectTax/)
  assert.match(source, /nonZeroInvoiceRows\(taxAndDiscountRows, lines\)/)
  assert.match(source, /for \(const row of displayedTaxAndDiscountRows\)/)
  assert.match(source, /nonZeroInvoiceLineKeys/)
  assert.match(source, /Math\.abs\(value\) < 0\.005\) return `\$\{symbol\} -`/)
})

test("an optional bill-to failure does not block invoice preview generation", () => {
  const source = readFileSync(new URL("../src/components/workspace/client-invoice-pdf-preview.tsx", import.meta.url), "utf8")
  assert.doesNotMatch(source, /!input \|\| inputError/)
  assert.doesNotMatch(source, /Boolean\(inputError\)/)
  assert.match(source, /can still be previewed and downloaded without that block/)
})

function loadModule(globals) {
  const source = readFileSync(new URL("../src/lib/pdf-download.ts", import.meta.url), "utf8")
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const pdfModule = { exports: {} }
  new vm.Script(output).runInContext(vm.createContext({
    module: pdfModule,
    exports: pdfModule.exports,
    ...globals,
  }))
  return pdfModule.exports
}
