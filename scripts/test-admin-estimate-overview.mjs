import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const { adminEstimateSelect, buildAdminEstimateOverview, buildStaffingAssignmentsFromDraft, staffingRoleGroup } = loadModule()

test("admin estimate summary query excludes estimate documents", () => {
  const summaryColumns = adminEstimateSelect(false).split(",")
  const documentColumns = adminEstimateSelect(true).split(",")

  assert.equal(summaryColumns.includes("estimate"), false)
  assert.equal(summaryColumns.includes("totals_snapshot"), true)
  assert.equal(documentColumns.includes("estimate"), true)
})

test("admin overview maps owner, project, totals, and embedded revision history", () => {
  const rows = buildAdminEstimateOverview(
    [estimateRow()],
    [{ id: "project-uuid", customer_id: "customer-uuid", project_code: "26-AE-0001", name: "Acme Spring Summit", status: "active", market: "US", start_date: "2026-07-06", end_date: "2026-07-17" }],
    [{ id: "owner-uuid", email: "jordan@example.com", full_name: "Jordan Lee" }],
    [{ id: "customer-uuid", name: "Acme Events" }]
  )

  assert.equal(rows.length, 1)
  assert.equal(rows[0].ownerName, "Jordan Lee")
  assert.equal(rows[0].customerName, "Acme Events")
  assert.equal(rows[0].projectCode, "26-AE-0001")
  assert.equal(rows[0].optionName, "Option A")
  assert.equal(rows[0].startDate, "2026-07-06")
  assert.equal(rows[0].endDate, "2026-07-17")
  assert.equal(rows[0].currency, "USD")
  assert.equal(rows[0].total, 221163)
  assert.equal(rows[0].revisionCount, 2)
  assert.equal(rows[0].estimateDocument.draft.projectId, "26-AE-0001")
  assert.deepEqual(JSON.parse(JSON.stringify(rows[0].staffingAssignments)), [
    {
      date: "2026-07-06",
      areaId: "area-mgmt",
      areaName: "Management",
      areaCode: "MGMT",
      roleId: "role-pm",
      roleName: "Project Manager",
      roleGroup: "PM",
      workCode: "TR",
    },
    {
      date: "2026-07-07",
      areaId: "area-mgmt",
      areaName: "Management",
      areaCode: "MGMT",
      roleId: "role-pm",
      roleName: "Project Manager",
      roleGroup: "PM",
      workCode: "OS",
    },
    {
      date: "2026-07-08",
      areaId: "area-mgmt",
      areaName: "Management",
      areaCode: "MGMT",
      roleId: "role-et-lead",
      roleName: "VIP Lead",
      roleGroup: "VIP Lead",
      workCode: "OS",
    },
  ])
})

test("admin overview keeps legacy estimates readable when related rows are missing", () => {
  const legacy = estimateRow({
    project_record_id: null,
    created_by: null,
    project_id: "LEGACY-1",
    project_name: "Imported roadshow",
    option_name: null,
    totals_snapshot: null,
    estimate: { draft: { market: "UK" } },
  })
  const [row] = buildAdminEstimateOverview([legacy], [], [], [])

  assert.equal(row.ownerName, "Unknown owner")
  assert.equal(row.customerName, "Unknown customer")
  assert.equal(row.projectCode, "LEGACY-1")
  assert.equal(row.projectName, "Imported roadshow")
  assert.equal(row.optionName, "Option")
  assert.equal(row.market, "UK")
  assert.equal(row.currency, "GBP")
  assert.equal(row.total, 0)
})

test("admin overview tolerates a summary row without an estimate document", () => {
  const summary = estimateRow()
  delete summary.estimate
  const [row] = buildAdminEstimateOverview(
    [summary],
    [{ id: "project-uuid", customer_id: "customer-uuid", project_code: "26-AE-0001", name: "Acme Spring Summit", status: "active", market: "US", start_date: "2026-07-06", end_date: "2026-07-17" }],
    [{ id: "owner-uuid", email: "jordan@example.com", full_name: "Jordan Lee" }],
    [{ id: "customer-uuid", name: "Acme Events" }]
  )

  assert.equal(row.total, 221163)
  assert.equal(row.currency, "USD")
  assert.equal(row.revisionCount, 0)
  assert.equal(row.estimateDocument, null)
  assert.equal(row.staffingAssignments.length, 0)
})

test("admin overview sorts the most recently updated option first", () => {
  const older = estimateRow({ id: "older", updated_at: "2026-07-09T10:00:00.000Z" })
  const newer = estimateRow({ id: "newer", updated_at: "2026-07-10T10:00:00.000Z" })
  const rows = buildAdminEstimateOverview([older, newer], [], [], [])

  assert.deepEqual(rows.map((row) => row.id), ["newer", "older"])
})

function estimateRow(patch = {}) {
  return {
    id: "estimate-uuid",
    client_draft_id: "estimate-client-id",
    project_record_id: "project-uuid",
    customer_id: "customer-uuid",
    created_by: "owner-uuid",
    option_name: "Option A",
    project_id: null,
    project_name: null,
    start_date: null,
    end_date: null,
    status: "sent",
    totals_snapshot: { eventTotal: 221163 },
    estimate: {
      draft: {
        projectId: "26-AE-0001",
        projectName: "Acme Spring Summit",
        market: "US",
        startDate: "2026-07-06",
        endDate: "2026-07-08",
        areas: [
          {
            id: "area-mgmt",
            name: "Management",
            code: "MGMT",
            positions: [
              { id: "role-pm", name: "Project Manager" },
              { id: "role-et-lead", name: "VIP Lead" },
            ],
          },
        ],
        codes: {
          "area-mgmt": {
            "0_0": "TR",
            "0_1": "OS",
            "1_2": "OSK",
          },
        },
      },
      versions: [{ id: "v1" }, { id: "v2" }],
    },
    created_at: "2026-07-10T09:00:00.000Z",
    updated_at: "2026-07-10T12:00:00.000Z",
    ...patch,
  }
}


test("staffing role groups match whole words, not substrings", () => {
  assert.equal(staffingRoleGroup("VIP Lead"), "VIP Lead")
  assert.equal(staffingRoleGroup("VIP Support Technician"), "VIP Tech")
  assert.equal(staffingRoleGroup("Lead Technician"), "Lead Tech")
  assert.equal(staffingRoleGroup("Set Lead"), "Set Lead")
  assert.equal(staffingRoleGroup("Safety Lead"), "Safety Lead")
})

test("staffing assignments cover the full 365-day estimate window", () => {
  const assignments = buildStaffingAssignmentsFromDraft(
    {
      areas: [
        {
          id: "area-year",
          name: "Year program",
          code: "YEAR",
          positions: [{ id: "role-pm", name: "Project Manager" }],
        },
      ],
      codes: { "area-year": { "0_364": "OS" } },
    },
    "2026-01-01",
    "2026-12-31"
  )

  assert.equal(assignments.length, 1)
  assert.equal(assignments[0].date, "2026-12-31")
})

function loadModule() {
  const source = readFileSync(new URL("../src/lib/admin-estimate-overview.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const compiledModule = { exports: {} }
  const context = vm.createContext({ console, exports: compiledModule.exports, module: compiledModule })
  new vm.Script(outputText, { filename: "admin-estimate-overview.cjs" }).runInContext(context)
  return compiledModule.exports
}
