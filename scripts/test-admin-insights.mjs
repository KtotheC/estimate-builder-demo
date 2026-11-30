import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const {
  buildFinancialForecast,
  buildStaffingForecast,
  buildStaffingPlanningView,
  forecastCalendarYearTotal,
  forecastMonthKey,
} = loadModule()

test("financial value selects one option per project and groups active and draft value by event month", () => {
  const forecast = buildFinancialForecast([
    estimate({ id: "draft-a", status: "draft", total: 100000, endDate: "2026-07-15", customerName: "Acme Events", projectRecordId: "p1" }),
    estimate({ id: "review-a", status: "review", total: 20000, endDate: "2026-07-31", customerName: "Acme Events", projectRecordId: "p1" }),
    estimate({ id: "draft-b", status: "draft", total: 15000, endDate: "2026-07-20", customerName: "Acme Events", projectRecordId: "p2" }),
    estimate({ id: "sent-a", status: "sent", total: 30000, endDate: "2026-08-02", customerName: "Globex Corporation", projectRecordId: "p3" }),
  ])

  assert.equal(forecast.total, 65000)
  assert.equal(forecast.reviewLocked, 50000)
  assert.equal(forecast.draft, 15000)
  assert.equal(forecast.projectCount, 3)
  assert.deepEqual(JSON.parse(JSON.stringify(forecast.byMonth.map((month) => month.key))), ["2026-07", "2026-08"])
  assert.equal(forecast.byMonth[0].total, 35000)
  assert.equal(forecast.byMonth[0].reviewLocked, 20000)
  assert.equal(forecast.byMonth[0].draft, 15000)
  assert.equal(forecast.byMonth[1].reviewLocked, 30000)
})

test("financial value filters after representative option selection", () => {
  const rows = [
    estimate({ id: "draft-a", status: "draft", total: 10000, projectRecordId: "p1" }),
    estimate({ id: "review-a", status: "review", total: 20000, projectRecordId: "p1" }),
    estimate({ id: "draft-b", status: "draft", total: 15000, projectRecordId: "p2" }),
  ]

  const drafts = buildFinancialForecast(rows, "draft")
  const reviewed = buildFinancialForecast(rows, "review")

  assert.equal(drafts.total, 15000, "an alternate draft cannot replace a reviewed project")
  assert.equal(drafts.projectCount, 1)
  assert.equal(reviewed.total, 20000)
  assert.equal(reviewed.projectCount, 1)
})

test("financial value uses the highest value when every option is active", () => {
  const forecast = buildFinancialForecast([
    estimate({ id: "older-high", status: "review", total: 12500, projectRecordId: "p1", updatedAt: "2026-07-01T00:00:00.000Z" }),
    estimate({ id: "newer-low", status: "sent", total: 10000, projectRecordId: "p1", updatedAt: "2026-07-02T00:00:00.000Z" }),
  ])

  assert.equal(forecast.total, 12500)
  assert.equal(forecast.projectCount, 1)
})

test("financial value excludes archived, void, and closed estimates", () => {
  const forecast = buildFinancialForecast([
    estimate({ id: "active", status: "review", total: 10000 }),
    estimate({ id: "archived", status: "review", total: 50000, projectStatus: "archived" }),
    estimate({ id: "void", status: "void", total: 75000 }),
    estimate({ id: "closed", status: "closed", total: 25000 }),
  ])

  assert.equal(forecast.total, 10000)
})

test("value month falls back from end date to start date to updated date", () => {
  assert.equal(forecastMonthKey(estimate({ endDate: "", startDate: "2026-09-01", updatedAt: "2026-08-15T00:00:00.000Z" })), "2026-09")
  assert.equal(forecastMonthKey(estimate({ endDate: "", startDate: "", updatedAt: "2026-08-15T00:00:00.000Z" })), "2026-08")
})

test("financial value groups rows with no usable date under Undated", () => {
  const row = estimate({ endDate: "", startDate: "", updatedAt: "not-a-date", total: 4500 })
  const forecast = buildFinancialForecast([row])

  assert.equal(forecastMonthKey(row), "undated")
  assert.equal(forecast.byMonth.length, 1)
  assert.equal(forecast.byMonth[0].key, "undated")
  assert.equal(forecast.byMonth[0].label, "Undated")
  assert.equal(forecast.byMonth[0].total, 4500)
})

test("financial value spreads one project across its area-dated monthly allocations", () => {
  const forecast = buildFinancialForecast([
    estimate({
      projectRecordId: "tour-project",
      status: "review",
      total: 100000,
      monthlyValueAllocations: [
        { monthKey: "2026-07", amount: 25000 },
        { monthKey: "2026-08", amount: 75000 },
      ],
    }),
  ])

  assert.equal(forecast.total, 100000)
  assert.equal(forecast.projectCount, 1, "one project spanning months is not counted as multiple projects overall")
  assert.deepEqual(JSON.parse(JSON.stringify(forecast.byMonth.map((month) => [month.key, month.total, month.projectCount]))), [
    ["2026-07", 25000, 1],
    ["2026-08", 75000, 1],
  ])
})

test("financial value reconciles stale monthly allocation cents to the estimate fallback month", () => {
  const forecast = buildFinancialForecast([
    estimate({
      total: 100,
      endDate: "2026-09-15",
      monthlyValueAllocations: [{ monthKey: "2026-08", amount: 99.99 }],
    }),
  ])

  assert.deepEqual(JSON.parse(JSON.stringify(forecast.byMonth.map((month) => [month.key, month.total]))), [
    ["2026-08", 99.99],
    ["2026-09", 0.01],
  ])
  assert.equal(forecast.total, 100)
})

test("FY26 total includes Jan through Dec 2026 and follows the filtered forecast", () => {
  const forecast = buildFinancialForecast([
    estimate({
      id: "before-fy26",
      projectRecordId: "before-fy26",
      total: 100,
      monthlyValueAllocations: [{ monthKey: "2025-12", amount: 100 }],
    }),
    estimate({
      id: "fy26-start",
      projectRecordId: "fy26-start",
      total: 200,
      monthlyValueAllocations: [{ monthKey: "2026-01", amount: 200 }],
    }),
    estimate({
      id: "fy26-end",
      projectRecordId: "fy26-end",
      total: 400,
      monthlyValueAllocations: [{ monthKey: "2026-12", amount: 400 }],
    }),
    estimate({
      id: "after-fy26",
      projectRecordId: "after-fy26",
      total: 800,
      monthlyValueAllocations: [{ monthKey: "2027-01", amount: 800 }],
    }),
  ])

  assert.equal(forecastCalendarYearTotal(forecast.byMonth, 2026), 600)
})

test("staffing demand summarizes staff-days, peaks, projects, and role groups", () => {
  const forecast = buildStaffingForecast([
    estimate({
      projectRecordId: "project-a",
      projectCode: "26-AE-A",
      projectName: "Project A",
      staffingAssignments: [
        staff({ date: "2026-07-01", roleGroup: "PM" }),
        staff({ date: "2026-07-01", roleGroup: "Tech" }),
        staff({ date: "2026-07-02", roleGroup: "Tech" }),
        staff({ date: "2026-07-02", roleGroup: "Network Lead" }),
      ],
    }),
    estimate({
      projectRecordId: "project-b",
      projectCode: "26-AE-B",
      projectName: "Project B",
      staffingAssignments: [
        staff({ date: "2026-07-02", roleGroup: "PM" }),
      ],
    }),
  ])

  assert.equal(forecast.totalStaffDays, 5)
  assert.equal(forecast.peakStaff, 3)
  assert.equal(forecast.peakDate, "2026-07-02")
  assert.equal(forecast.projectCount, 2)
  assert.deepEqual(JSON.parse(JSON.stringify(forecast.roles.map((role) => [role.roleGroup, role.total, role.peak]))), [
    ["PM", 2, 1],
    ["Tech", 2, 1],
    ["Network Lead", 1, 1],
  ])
  assert.equal(forecast.projects[0].total, 4)
  assert.equal(forecast.projects[0].peak, 2)
})

test("staffing demand uses one option per project instead of stacking alternatives", () => {
  const forecast = buildStaffingForecast([
    estimate({
      id: "option-a",
      projectRecordId: "project-x",
      optionName: "Option A",
      status: "review",
      total: 10000,
      updatedAt: "2026-07-05T00:00:00.000Z",
      staffingAssignments: [staff(), staff({ roleId: "role-tech", roleName: "Technician", roleGroup: "Tech" })],
    }),
    estimate({
      id: "option-b",
      projectRecordId: "project-x",
      optionName: "Option B",
      status: "sent",
      total: 20000,
      updatedAt: "2026-07-01T00:00:00.000Z",
      staffingAssignments: [staff()],
    }),
  ])

  assert.equal(forecast.projects.length, 1)
  assert.equal(forecast.projects[0].optionName, "Option B", "the highest-value active option wins")
  assert.equal(forecast.totalStaffDays, 1)
  assert.equal(forecast.peakStaff, 1, "alternative options must not stack into phantom peaks")
})

test("staffing demand excludes archived, void, and closed estimates", () => {
  const forecast = buildStaffingForecast([
    estimate({ id: "active", staffingAssignments: [staff()] }),
    estimate({ id: "archived", projectStatus: "archived", staffingAssignments: [staff()] }),
    estimate({ id: "void", status: "void", staffingAssignments: [staff()] }),
    estimate({ id: "closed", status: "closed", staffingAssignments: [staff()] }),
  ])

  assert.equal(forecast.totalStaffDays, 1)
  assert.equal(forecast.projectCount, 1)
})

test("staffing planning view builds contiguous weeks and role pressure cells", () => {
  const forecast = buildStaffingForecast([
    estimate({
      projectRecordId: "project-a",
      projectCode: "26-AE-A",
      staffingAssignments: [
        staff({ date: "2026-07-06", roleGroup: "Tech" }),
        staff({ date: "2026-07-06", roleGroup: "Tech", roleId: "tech-2" }),
        staff({ date: "2026-07-20", roleGroup: "Tech" }),
      ],
    }),
    estimate({
      projectRecordId: "project-b",
      projectCode: "26-AE-B",
      staffingAssignments: [
        staff({ date: "2026-07-06", roleGroup: "Tech" }),
        staff({ date: "2026-07-07", roleGroup: "PM" }),
      ],
    }),
  ])

  const planning = buildStaffingPlanningView(forecast, { startDate: "2026-07-06", weekCount: 3 })

  assert.deepEqual(JSON.parse(JSON.stringify(planning.weeks.map((week) => week.startDate))), [
    "2026-07-06",
    "2026-07-13",
    "2026-07-20",
  ])
  const tech = planning.roles.find((role) => role.roleGroup === "Tech")
  assert.equal(tech.weeks[0].peak, 3)
  assert.equal(tech.weeks[0].projectCount, 2)
  assert.equal(tech.weeks[1].staffDays, 0, "empty calendar weeks remain visible")
  assert.equal(tech.weeks[2].peak, 1)
})

test("staffing planning view identifies same-role overlaps without claiming every busy day", () => {
  const forecast = buildStaffingForecast([
    estimate({
      projectRecordId: "project-a",
      projectCode: "26-AE-A",
      staffingAssignments: [
        staff({ date: "2026-07-06", roleGroup: "Tech" }),
        staff({ date: "2026-07-07", roleGroup: "PM" }),
      ],
    }),
    estimate({
      projectRecordId: "project-b",
      projectCode: "26-AE-B",
      staffingAssignments: [
        staff({ date: "2026-07-06", roleGroup: "Tech" }),
        staff({ date: "2026-07-07", roleGroup: "Network Lead" }),
      ],
    }),
  ])

  const planning = buildStaffingPlanningView(forecast, { startDate: "2026-07-06", weekCount: 1 })

  assert.equal(planning.overlapDayCount, 1)
  assert.equal(planning.overlaps.length, 1)
  assert.equal(planning.overlaps[0].date, "2026-07-06")
  assert.equal(planning.overlaps[0].roleGroup, "Tech")
  assert.equal(planning.overlaps[0].projectCount, 2)
  assert.equal(planning.concurrentProjects, 2)
})

test("staffing planning role filter scopes metrics after representative option selection", () => {
  const forecast = buildStaffingForecast([
    estimate({
      id: "high-option",
      projectRecordId: "project-a",
      projectCode: "26-AE-A",
      status: "review",
      total: 20000,
      staffingAssignments: [staff({ date: "2026-07-06", roleGroup: "Tech" })],
    }),
    estimate({
      id: "low-option",
      projectRecordId: "project-a",
      projectCode: "26-AE-A",
      status: "review",
      total: 10000,
      staffingAssignments: [staff({ date: "2026-07-06", roleGroup: "PM" })],
    }),
    estimate({
      projectRecordId: "project-b",
      projectCode: "26-AE-B",
      staffingAssignments: [staff({ date: "2026-07-06", roleGroup: "PM" })],
    }),
  ])

  const planning = buildStaffingPlanningView(forecast, {
    startDate: "2026-07-06",
    weekCount: 1,
    roleGroup: "PM",
  })

  assert.equal(planning.projectCount, 1, "the lower-value PM option cannot replace the winning Tech option")
  assert.equal(planning.peakStaff, 1)
  assert.deepEqual(JSON.parse(JSON.stringify(planning.roles.map((role) => role.roleGroup))), ["PM"])
  assert.equal(planning.projects[0].projectCode, "26-AE-B")
})

function estimate(patch = {}) {
  return {
    id: "estimate-id",
    clientDraftId: "client-id",
    ownerId: "owner-id",
    ownerName: "Jordan Lee",
    ownerEmail: "jordan@example.com",
    customerName: "Acme Events",
    projectRecordId: "project-id",
    projectCode: "26-AE-0001",
    projectName: "Acme Spring Summit",
    projectStatus: "active",
    startDate: "2026-07-01",
    endDate: "2026-07-10",
    market: "US",
    optionName: "Option A",
    status: "draft",
    currency: "USD",
    total: 0,
    revisionCount: 0,
    staffingAssignments: [],
    updatedAt: "2026-07-01T00:00:00.000Z",
    ...patch,
  }
}

function staff(patch = {}) {
  return {
    date: "2026-07-01",
    areaId: "area-mgmt",
    areaName: "Management",
    areaCode: "MGMT",
    roleId: "role-pm",
    roleName: "Project Manager",
    roleGroup: "PM",
    workCode: "OS",
    ...patch,
  }
}

function loadModule() {
  const source = readFileSync(new URL("../src/lib/admin-insights.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const compiledModule = { exports: {} }
  const context = vm.createContext({ console, exports: compiledModule.exports, module: compiledModule, Intl, Date, Math, Number, String })
  new vm.Script(outputText, { filename: "admin-insights.cjs" }).runInContext(context)
  return compiledModule.exports
}
