import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const {
  PROJECT_DELETION_REVIEWER_EMAIL,
  canPurgeProjectBackup,
  isProjectDeletionReviewerEmail,
  pendingRequestByProject,
  projectDeletionUnavailableMessage,
} = loadHelpers()

const projectsIndexSource = readFileSync(
  new URL("../src/components/workspace/projects-index-view.tsx", import.meta.url),
  "utf8",
)
const reviewerSource = readFileSync(
  new URL("../src/components/admin-project-deletion.tsx", import.meta.url),
  "utf8",
)
const workspaceSource = readFileSync(
  new URL("../src/components/estimate-workspace.tsx", import.meta.url),
  "utf8",
)

test("only the reviewer's exact work email is recognized by the reviewer UI", () => {
  assert.equal(PROJECT_DELETION_REVIEWER_EMAIL, "reviewer@example.com")
  assert.equal(isProjectDeletionReviewerEmail(" reviewer@example.com "), true)
  assert.equal(isProjectDeletionReviewerEmail("someone@other.example"), false)
  assert.equal(isProjectDeletionReviewerEmail("other-admin@example.com"), false)
  assert.equal(isProjectDeletionReviewerEmail(null), false)
})

test("local and demo deletion stays explicitly unavailable", () => {
  assert.match(projectDeletionUnavailableMessage(null), /Local and demo data cannot be deleted or restored/)
  assert.match(projectDeletionUnavailableMessage({}), /migration or client contract is not deployed/)
})

test("purge is disabled until the retention timestamp", () => {
  const now = new Date("2026-08-03T12:00:00.000Z")
  assert.equal(canPurgeProjectBackup("2026-11-01T12:00:00.000Z", now), false)
  assert.equal(canPurgeProjectBackup("2026-08-03T12:00:00.000Z", now), true)
  assert.equal(canPurgeProjectBackup("not-a-date", now), false)
})

test("pending requests map to client project IDs and ignore resolved rows", () => {
  const requests = [
    { id: "request-1", clientProjectId: "26-AE-1", status: "pending" },
    { id: "request-2", clientProjectId: "26-AE-2", status: "rejected" },
  ]
  const pending = pendingRequestByProject(requests)
  assert.equal(pending.get("26-AE-1")?.id, "request-1")
  assert.equal(pending.has("26-AE-2"), false)
})

test("PM deletion uses a short confirmation without asking for a reason", () => {
  assert.match(projectsIndexSource, /the reviewer must approve this request/)
  assert.match(projectsIndexSource, /Requesting\.\.\./)
  assert.doesNotMatch(projectsIndexSource, /requestReason|Why should this project be deleted|Required for the audit trail/)
  assert.match(workspaceSource, /Send the whole project to the reviewer for deletion review/)
  assert.doesNotMatch(workspaceSource, /request deletion of the whole project\. Enter a reason/)
  assert.doesNotMatch(reviewerSource, /<TableHead>Reason<\/TableHead>/)
})

test("projects without a Project ID cannot open a deletion request", () => {
  assert.match(projectsIndexSource, /const hasProjectId = Boolean\(draft\.projectId\.trim\(\)\)/)
  assert.match(projectsIndexSource, /Add a Project ID before requesting deletion/)
})

function loadHelpers() {
  const accessSource = readFileSync(new URL("../src/lib/reviewer-admin-access.ts", import.meta.url), "utf8")
  const { outputText: accessOutput } = ts.transpileModule(accessSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const accessModule = { exports: {} }
  new vm.Script(`const exports = module.exports;\n${accessOutput}`, { filename: "reviewer-admin-access.cjs" }).runInContext(
    vm.createContext({ module: accessModule, Set })
  )

  const source = readFileSync(new URL("../src/lib/project-deletion-ui-helpers.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const compiledModule = { exports: {} }
  const require = (specifier) => {
    if (specifier === "@/lib/reviewer-admin-access") return accessModule.exports
    throw new Error(`Unexpected test import: ${specifier}`)
  }
  const context = vm.createContext({ console, Date, Number, Map, require })
  new vm.Script(`const exports = module.exports;\n${outputText}`, { filename: "project-deletion-ui-helpers.cjs" }).runInContext(
    vm.createContext({ ...context, module: compiledModule })
  )
  return compiledModule.exports
}
