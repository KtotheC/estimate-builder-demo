import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const {
  REVIEWER_ADMIN_EMAIL,
  hasReviewerAdminAccess,
  isReviewerAdminEmail,
  isReviewerOnlyAdminView,
} = loadHelpers()

const leftNavSource = readFileSync(
  new URL("../src/components/workspace/left-nav.tsx", import.meta.url),
  "utf8",
)
const workspaceSource = readFileSync(
  new URL("../src/components/estimate-workspace.tsx", import.meta.url),
  "utf8",
)
const authSource = readFileSync(
  new URL("../src/components/auth.tsx", import.meta.url),
  "utf8",
)

test("the reviewer's signed-in work identity and current Admin role are both required", () => {
  assert.equal(REVIEWER_ADMIN_EMAIL, "reviewer@example.com")
  assert.equal(isReviewerAdminEmail(" reviewer@example.com "), true)
  assert.equal(hasReviewerAdminAccess("admin", "reviewer@example.com"), true)
  assert.equal(hasReviewerAdminAccess("estimator", "reviewer@example.com"), false)
  assert.equal(hasReviewerAdminAccess("admin", "other-admin@example.com"), false)
  assert.equal(hasReviewerAdminAccess("admin", null), false)
})

test("only the two requested analytics views are reviewer-only", () => {
  assert.equal(isReviewerOnlyAdminView("financial"), true)
  assert.equal(isReviewerOnlyAdminView("staffing"), true)
  assert.equal(isReviewerOnlyAdminView("admin"), false)
  assert.equal(isReviewerOnlyAdminView("users"), false)
  assert.equal(isReviewerOnlyAdminView("deletion"), false)
})

test("the sidebar includes both analytics entries only behind the the reviewer access check", () => {
  assert.match(leftNavSource, /canViewReviewerAdminInsights \? \[\{ label: "Estimate value"/)
  assert.match(leftNavSource, /canViewReviewerAdminInsights \? \[\{ label: "Staffing demand"/)
  assert.doesNotMatch(leftNavSource, /isAdmin \|\| authInactive \? \[\{ label: "Estimate value"/)
  assert.doesNotMatch(leftNavSource, /isAdmin \|\| authInactive \? \[\{ label: "Staffing demand"/)
})

test("the workspace blocks restricted view selection and rendering", () => {
  assert.match(workspaceSource, /isReviewerOnlyAdminView\(nextView\) && !canViewReviewerAdminInsights/)
  assert.match(workspaceSource, /const visibleAppView = isReviewerOnlyAdminView\(appView\)/)
  assert.match(workspaceSource, /<ReviewerAdminOnly>[\s\S]*?<AdminFinancialForecastPage/)
  assert.match(workspaceSource, /<ReviewerAdminOnly>[\s\S]*?<AdminStaffingForecastPage/)
  assert.match(authSource, /hasReviewerAdminAccess\(role, email\)/)
})

function loadHelpers() {
  const source = readFileSync(new URL("../src/lib/reviewer-admin-access.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const compiledModule = { exports: {} }
  new vm.Script(`const exports = module.exports;\n${outputText}`, { filename: "reviewer-admin-access.cjs" }).runInContext(
    vm.createContext({ module: compiledModule, Set })
  )
  return compiledModule.exports
}
