import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const { buildAdminInvoiceOverview, invoiceOverviewYear } = loadModule()

test("invoice overview flattens estimate invoices with project and PM context", () => {
  const rows = buildAdminInvoiceOverview([
    estimate({
      id: "estimate-1",
      customerId: "customer-1",
      customerName: "Acme Events",
      estimateDocument: {
        invoices: [
          invoice("invoice-1", { number: "49445", projectManagement: 1000, eventDiscount: -50 }),
          invoice("invoice-2", { number: "49446", shipping: 250 }),
        ],
      },
    }),
  ])

  assert.equal(rows.length, 2)
  assert.equal(rows[0].estimateId, "estimate-1")
  assert.equal(rows[0].customerId, "customer-1")
  assert.equal(rows[0].projectCode, "26-AE-SUMMIT")
  assert.equal(rows[0].ownerName, "Jordan Lee")
  assert.equal(rows[0].total, 950)
  assert.equal(rows[1].total, 250)
})

test("invoice overview ignores malformed records and estimates without invoices", () => {
  const rows = buildAdminInvoiceOverview([
    estimate({ estimateDocument: null }),
    estimate({ id: "bad", estimateDocument: { invoices: [{ number: "missing-id" }] } }),
  ])
  assert.equal(rows.length, 0)
})

test("invoice overview sorts by invoice update time and derives invoice year", () => {
  const older = invoice("older", { number: "1" }, { date: "2025-12-31", updatedAt: "2026-01-01T10:00:00.000Z" })
  const newer = invoice("newer", { number: "2" }, { date: "2026-07-15", updatedAt: "2026-07-15T10:00:00.000Z" })
  const rows = buildAdminInvoiceOverview([
    estimate({ estimateDocument: { invoices: [older, newer] } }),
  ])

  assert.deepEqual(rows.map((row) => row.invoice.id), ["newer", "older"])
  assert.equal(invoiceOverviewYear(rows[0]), "2026")
  assert.equal(invoiceOverviewYear(rows[1]), "2025")
})

function estimate(patch = {}) {
  return {
    id: "estimate-1",
    clientDraftId: "client-1",
    ownerId: "owner-1",
    ownerName: "Jordan Lee",
    ownerEmail: "jordan@example.com",
    customerId: "customer-1",
    customerName: "Acme Events",
    projectRecordId: "project-1",
    projectCode: "26-AE-SUMMIT",
    projectName: "Acme Spring Summit",
    projectStatus: "active",
    startDate: "2026-07-01",
    endDate: "2026-07-15",
    market: "US",
    optionName: "Option A",
    status: "sent",
    currency: "USD",
    total: 10000,
    revisionCount: 1,
    estimateDocument: { invoices: [] },
    staffingAssignments: [],
    updatedAt: "2026-07-15T09:00:00.000Z",
    ...patch,
  }
}

function invoice(id, lines = {}, patch = {}) {
  return {
    id,
    number: "",
    date: "2026-07-15",
    providedFor: "Sam Patel",
    projectIdLabel: "26-AE-SUMMIT Invoice 1",
    lines,
    createdAt: "2026-07-15T09:00:00.000Z",
    updatedAt: "2026-07-15T10:00:00.000Z",
    ...patch,
  }
}

function loadModule() {
  const compile = (source) => ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText

  const invoiceLinesSource = readFileSync(new URL("../src/lib/invoice-lines.ts", import.meta.url), "utf8")
  const invoiceLinesModule = { exports: {} }
  new vm.Script(compile(invoiceLinesSource)).runInContext(vm.createContext({
    console,
    module: invoiceLinesModule,
    exports: invoiceLinesModule.exports,
    require(id) {
      if (id === "@/lib/estimate-totals") return { roundCurrency: (value) => Math.round(value * 100) / 100 }
      if (id === "@/lib/estimate-note") return { normalizeEstimateNote: (value) => typeof value === "string" ? value.slice(0, 400) : "" }
      throw new Error(`Unexpected invoice dependency: ${id}`)
    },
  }))

  const overviewSource = readFileSync(new URL("../src/lib/admin-invoice-overview.ts", import.meta.url), "utf8")
  const overviewModule = { exports: {} }
  new vm.Script(compile(overviewSource)).runInContext(vm.createContext({
    console,
    module: overviewModule,
    exports: overviewModule.exports,
    require(id) {
      if (id === "@/lib/invoice-lines") return invoiceLinesModule.exports
      throw new Error(`Unexpected overview dependency: ${id}`)
    },
  }))
  return overviewModule.exports
}
