import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const {
  assertRecordOwnerForSync,
  canSyncRecord,
  canManageProjectStatus,
  applyDeletedEstimateTombstones,
  estimateTombstonesStorageKey,
  estimateRowFromRecord,
  isUuid,
  mergeEstimateTombstones,
  mergeRecords,
  mergeRecordsWithTombstones,
  normalizeEstimateTombstones,
  projectRowFromRecord,
  recordFromRemoteRow,
  syncBlockReason,
} = loadModule()

const USER = "00000000-0000-4000-8000-0000000000a1"
const OTHER_USER = "00000000-0000-4000-8000-0000000000a2"
const CUSTOMER = "00000000-0000-4000-8000-0000000000c1"
const VERSION = "00000000-0000-4000-8000-0000000000b1"

const { pushEstimateRecords } = loadEstimatesModule()

test("only estimates backed by real Supabase pricing are syncable", () => {
  assert.equal(canSyncRecord(buildRecord()), true)
  // The offline/builtin catalog uses ids like "acme-events" / "fy27" — no FK would accept them.
  assert.equal(canSyncRecord(buildRecord({ customerId: "acme-events" })), false)
  assert.equal(canSyncRecord(buildRecord({ priceBookId: "fy27" })), false)
  assert.match(syncBlockReason(buildRecord({ customerId: "acme-events" })), /local customer/)
  assert.match(syncBlockReason(buildRecord({ priceBookId: "fy27" })), /local rate card/)
  assert.equal(syncBlockReason(buildRecord()), null)
})

test("an untouched blank project stays local until it has a name or project ID", () => {
  const blank = buildRecord({ projectName: "", projectId: "" })

  assert.equal(canSyncRecord(blank), false)
  assert.match(syncBlockReason(blank), /project name or project ID/)
  assert.equal(canSyncRecord(buildRecord({ projectName: "Named project", projectId: "" })), true)
  assert.equal(canSyncRecord(buildRecord({ projectName: "", projectId: "26-AE-TEST" })), true)
})

test("batch sync reports only records that actually reached the server as pushed", async () => {
  const synced = buildRecord({}, { id: "estimate-synced", projectRecordId: "project-synced" })
  const localOnly = buildRecord(
    { projectName: "", projectId: "" },
    { id: "estimate-local-only", projectRecordId: "project-local-only" }
  )
  const failed = buildRecord({}, { id: "estimate-failed", projectRecordId: "project-failed" })

  const result = await pushEstimateRecords(
    fakeSupabaseClient({ failingProjectId: failed.projectRecordId }),
    [synced, localOnly, failed],
    USER,
    () => ({})
  )

  assert.equal(result.pushed, 1)
  sameJson(result.pushedIds, [synced.id])
  assert.equal(result.skipped, 1)
  assert.equal(result.failures.length, 1)
  assert.equal(result.failures[0].id, failed.id)
})

test("batch sync classifies a database tombstone rejection without retrying it as a generic failure", async () => {
  const deleted = buildRecord({}, { id: "estimate-deleted", projectRecordId: "project-deleted" })

  const result = await pushEstimateRecords(
    fakeSupabaseClient({ deletedProjectId: deleted.projectRecordId }),
    [deleted],
    USER,
    () => ({})
  )

  sameJson(result.tombstonedIds, [deleted.id])
  assert.equal(result.pushed, 0)
  assert.equal(result.failures.length, 0)
})

test("only the project owner can archive or restore a server-backed project", () => {
  assert.equal(canManageProjectStatus(USER, USER), true)
  assert.equal(canManageProjectStatus(USER, OTHER_USER), false)
  assert.doesNotThrow(() => assertRecordOwnerForSync(buildRecord(), USER))
  assert.throws(
    () => assertRecordOwnerForSync(buildRecord({}, { ownerId: OTHER_USER }), USER),
    /Only the project owner can archive or restore this project/
  )
})

test("legacy browser-only projects without an owner id remain manageable", () => {
  assert.equal(canManageProjectStatus(null, USER), true)
  assert.doesNotThrow(() => assertRecordOwnerForSync(buildRecord({}, { ownerId: null }), USER))
})

test("isUuid rejects the client-generated ids", () => {
  assert.equal(isUuid(VERSION), true)
  assert.equal(isUuid("project-00000000-0000-4000-8000-0000000000d1"), false)
  assert.equal(isUuid("estimate-default"), false)
  assert.equal(isUuid("project-10t8cze"), false)
})

test("the estimate row carries the whole record as its document", () => {
  const record = buildRecord()
  const row = estimateRowFromRecord(record, USER, "proj-uuid", { eventTotal: 185464 })

  assert.equal(row.client_draft_id, "estimate-abc")
  assert.equal(row.created_by, USER)
  assert.equal(row.customer_id, CUSTOMER)
  assert.equal(row.price_book_version_id, VERSION)
  assert.equal(row.project_record_id, "proj-uuid")
  assert.equal(row.option_name, "Option A")
  assert.equal(row.status, "review")
  sameJson(row.estimate.draft, record.draft, "the browser must be able to rebuild the estimate exactly")
  sameJson(row.estimate.versions, record.versions, "revision history has to survive the round trip")
  sameJson(row.estimate.invoices, record.invoices, "invoices have to survive the round trip outside revisions")
  sameJson(row.totals_snapshot, { eventTotal: 185464 })
})

test("pricing_snapshot is always a json object, because RLS requires one", () => {
  sameJson(estimateRowFromRecord(buildRecord({ priceBookSnapshot: undefined }), USER, null, null).pricing_snapshot, {})
  sameJson(estimateRowFromRecord(buildRecord({ priceBookSnapshot: [1, 2] }), USER, null, null).pricing_snapshot, {})
  sameJson(estimateRowFromRecord(buildRecord(), USER, null, null).pricing_snapshot, { label: "Default FY27 US" })
  sameJson(estimateRowFromRecord(buildRecord(), USER, null, "not-an-object").totals_snapshot, {})
})

test("blank text becomes null and bad dates never reach a date column", () => {
  const row = estimateRowFromRecord(buildRecord({ projectLocation: "   ", startDate: "not-a-date", quoteCreated: "" }), USER, null, {})

  assert.equal(row.project_location, null)
  assert.equal(row.start_date, null)
  assert.equal(row.quote_created, null)
  assert.equal(row.end_date, "2026-07-17")
})

test("the project row keys on the client project id and clamps the market", () => {
  const row = projectRowFromRecord(buildRecord({ market: "FR", projectName: "  " }), USER)

  assert.equal(row.client_project_id, "project-xyz")
  assert.equal(row.market, "US", "market is constrained to US/UK by a check constraint")
  assert.equal(row.name, "Untitled project", "name is NOT NULL")
  assert.equal(row.created_by, USER)
})

test("a remote row rebuilds into the record the browser stored", () => {
  const record = buildRecord()
  const row = estimateRowFromRecord(record, USER, "proj-uuid", {})

  const restored = recordFromRemoteRow({
    client_draft_id: row.client_draft_id,
    created_by: USER,
    option_name: row.option_name,
    updated_at: "2026-07-09T20:00:00.000Z",
    estimate: row.estimate,
    projects: { client_project_id: "project-xyz" },
  })

  assert.equal(restored.id, record.id)
  assert.equal(restored.projectRecordId, record.projectRecordId)
  assert.equal(restored.ownerId, USER)
  sameJson(restored.draft, record.draft)
  sameJson(restored.versions, record.versions)
  sameJson(restored.invoices, record.invoices)
})

test("legacy remote records normalize to an empty invoice list", () => {
  const record = buildRecord()
  const row = estimateRowFromRecord(record, USER, "proj-uuid", {})
  delete row.estimate.invoices

  const restored = recordFromRemoteRow({
    client_draft_id: row.client_draft_id,
    created_by: USER,
    option_name: row.option_name,
    updated_at: "2026-07-09T20:00:00.000Z",
    estimate: row.estimate,
    projects: { client_project_id: "project-xyz" },
  })

  sameJson(restored.invoices, [])
})

test("an archived project stays archived across a round trip", () => {
  const archived = buildRecord({}, { projectStatus: "archived" })

  assert.equal(projectRowFromRecord(archived, USER).status, "archived")

  const restored = recordFromRemoteRow({
    client_draft_id: "estimate-abc",
    option_name: "Option A",
    updated_at: "2026-07-09T20:00:00.000Z",
    estimate: estimateRowFromRecord(archived, USER, "proj-uuid", {}).estimate,
    projects: { client_project_id: "project-xyz", status: "archived" },
  })

  // Pulling an archived project back as "active" would un-archive it, and the next push
  // would write that over the server's copy.
  assert.equal(restored.projectStatus, "archived")
  assert.equal(
    recordFromRemoteRow({
      client_draft_id: "estimate-abc",
      option_name: "A",
      updated_at: "2026-07-09T20:00:00.000Z",
      estimate: { draft: {} },
      projects: { client_project_id: "project-xyz", status: "active" },
    }).projectStatus,
    "active"
  )
})

test("a malformed remote row is discarded, never applied over local work", () => {
  const base = { client_draft_id: "estimate-abc", option_name: "A", updated_at: "2026-07-09T20:00:00.000Z", projects: { client_project_id: "project-xyz" } }

  assert.equal(recordFromRemoteRow({ ...base, estimate: null }), null)
  assert.equal(recordFromRemoteRow({ ...base, estimate: { versions: [] } }), null, "no draft -> unusable")
  assert.equal(recordFromRemoteRow({ ...base, estimate: { draft: {} }, projects: null }), null, "no project id -> ungroupable")
  assert.equal(recordFromRemoteRow({ ...base, client_draft_id: null, estimate: { draft: {} } }), null)
})

test("merge keeps the newer copy of each estimate and loses nothing", () => {
  const localNewer = buildRecord({}, { id: "estimate-1", updatedAt: "2026-07-09T12:00:00.000Z" })
  const remoteOlder = buildRecord({}, { id: "estimate-1", updatedAt: "2026-07-09T09:00:00.000Z" })
  const remoteOnly = buildRecord({}, { id: "estimate-2", updatedAt: "2026-07-09T09:00:00.000Z" })
  const localOnly = buildRecord({}, { id: "estimate-3", updatedAt: "2026-07-09T09:00:00.000Z" })

  const merged = mergeRecords([localNewer, localOnly], [remoteOlder, remoteOnly])
  const byId = Object.fromEntries(merged.map((r) => [r.id, r]))

  assert.equal(merged.length, 3, "an estimate present on only one side must survive")
  assert.equal(byId["estimate-1"].updatedAt, "2026-07-09T12:00:00.000Z", "newer local wins")
  assert.ok(byId["estimate-2"])
  assert.ok(byId["estimate-3"])
})

test("deleted estimate tombstones remove stale local records before merge", () => {
  const deleted = buildRecord({}, { id: "estimate-deleted" })
  const kept = buildRecord({}, { id: "estimate-kept" })

  const filtered = applyDeletedEstimateTombstones([deleted, kept], [
    { clientDraftId: "estimate-deleted", deletedAt: "2026-07-10T08:00:00.000Z" },
  ])

  assert.deepEqual(filtered.map((record) => record.id), ["estimate-kept"])
})

test("deleted estimate tombstones ignore unrelated ids", () => {
  const records = [buildRecord({}, { id: "estimate-kept" })]

  assert.equal(
    applyDeletedEstimateTombstones(records, [
      { clientDraftId: "estimate-other", deletedAt: "2026-07-10T08:00:00.000Z" },
    ]),
    records
  )
})

test("tombstones filter both sides of hydration so a resurrected server row cannot return", () => {
  const resurrectedRemote = buildRecord({}, {
    id: "estimate-deleted",
    updatedAt: "2026-07-28T23:17:55.745Z",
  })
  const local = buildRecord({}, { id: "estimate-kept" })

  const merged = mergeRecordsWithTombstones([local], [resurrectedRemote], [
    { clientDraftId: "estimate-deleted", deletedAt: "2026-07-12T23:41:37.744Z" },
  ])

  sameJson(merged.map((record) => record.id), ["estimate-kept"])
})

test("browser tombstones normalize safely and retain the newest deletion per estimate", () => {
  const merged = mergeEstimateTombstones(
    [{ clientDraftId: "estimate-1", deletedAt: "2026-07-10T08:00:00.000Z" }],
    normalizeEstimateTombstones([
      null,
      { clientDraftId: "", deletedAt: "2026-07-12T08:00:00.000Z" },
      { clientDraftId: "estimate-1", deletedAt: "2026-07-12T08:00:00.000Z" },
      { clientDraftId: "estimate-2", deletedAt: "not-a-date" },
    ])
  )

  sameJson(merged, [{ clientDraftId: "estimate-1", deletedAt: "2026-07-12T08:00:00.000Z" }])
  assert.equal(estimateTombstonesStorageKey(USER), `estimate-demo-deleted-estimates-v1:${USER}`)
})

test("a newer remote copy wins, so another device's work is not clobbered", () => {
  const local = buildRecord({}, { id: "estimate-1", updatedAt: "2026-07-09T09:00:00.000Z" })
  const remote = buildRecord({ projectName: "From another laptop" }, { id: "estimate-1", updatedAt: "2026-07-09T12:00:00.000Z" })

  const merged = mergeRecords([local], [remote])

  assert.equal(merged.length, 1)
  assert.equal(merged[0].draft.projectName, "From another laptop")
})

test("the server owns the archive flag, even when the local estimate wins the merge", () => {
  // Local option is newer (so its content wins) but stale about the project being archived.
  const local = buildRecord({}, { id: "estimate-1", updatedAt: "2026-07-09T12:00:00.000Z", projectStatus: "active" })
  const remote = buildRecord({}, { id: "estimate-1", updatedAt: "2026-07-09T09:00:00.000Z", projectStatus: "archived" })

  const merged = mergeRecords([local], [remote])

  assert.equal(merged[0].updatedAt, "2026-07-09T12:00:00.000Z", "newer local content still wins")
  assert.equal(merged[0].projectStatus, "archived", "but an archived project must not be resurrected")
})

test("a local-only estimate keeps its own project status", () => {
  const localOnly = buildRecord({}, { id: "estimate-new", projectStatus: "archived" })

  assert.equal(mergeRecords([localOnly], [])[0].projectStatus, "archived")
})

test("a garbage timestamp never beats a valid copy", () => {
  const localValid = buildRecord({ projectName: "Valid" }, { id: "estimate-1", updatedAt: "2026-07-09T12:00:00.000Z" })
  const remoteGarbage = buildRecord({ projectName: "Garbage" }, { id: "estimate-1", updatedAt: "not-a-date" })

  assert.equal(mergeRecords([localValid], [remoteGarbage])[0].draft.projectName, "Valid")
  assert.equal(mergeRecords([remoteGarbage], [localValid])[0].draft.projectName, "Valid",
    "garbage local must lose to valid remote too")
})

test("the merge unions revision history instead of discarding the loser's checkpoints", () => {
  // Device A checkpointed v1+v2; device B edited the draft later but only has v1.
  const remoteWithCheckpoints = buildRecord({}, {
    id: "estimate-1", updatedAt: "2026-07-09T09:00:00.000Z",
    versions: [{ id: "v1", version: 1 }, { id: "v2", version: 2 }],
  })
  const localNewerDraft = buildRecord({ projectName: "Newer draft" }, {
    id: "estimate-1", updatedAt: "2026-07-09T12:00:00.000Z",
    versions: [{ id: "v1", version: 1 }],
  })

  const merged = mergeRecords([localNewerDraft], [remoteWithCheckpoints])[0]

  assert.equal(merged.draft.projectName, "Newer draft", "newer draft still wins")
  assert.equal(merged.versions.length, 2, "the checkpoint only the server had must survive")
  assert.ok(merged.versions.some((v) => v.id === "v2"))
})

test("the merge unions revision history when the remote draft is newer", () => {
  const localWithCheckpoint = buildRecord({}, {
    id: "estimate-1", updatedAt: "2026-07-09T09:00:00.000Z",
    versions: [{ id: "v1", version: 1 }, { id: "v2", version: 2 }],
  })
  const remoteNewerDraft = buildRecord({ projectName: "Remote draft" }, {
    id: "estimate-1", updatedAt: "2026-07-09T12:00:00.000Z",
    versions: [{ id: "v1", version: 1 }],
  })

  const merged = mergeRecords([localWithCheckpoint], [remoteNewerDraft])[0]

  assert.equal(merged.draft.projectName, "Remote draft")
  assert.ok(merged.versions.some((version) => version.id === "v2"))
})

test("the merge preserves invoices from both tabs independently of the winning draft", () => {
  const localInvoice = buildInvoice("invoice-local", "2026-07-09T09:00:00.000Z", { shipping: 100 })
  const remoteInvoice = buildInvoice("invoice-remote", "2026-07-09T10:00:00.000Z", { supplies: 200 })
  const local = buildRecord({}, {
    id: "estimate-1",
    updatedAt: "2026-07-09T09:00:00.000Z",
    invoices: [localInvoice],
  })
  const remote = buildRecord({ projectName: "Newer remote draft" }, {
    id: "estimate-1",
    updatedAt: "2026-07-09T12:00:00.000Z",
    invoices: [remoteInvoice],
  })

  const merged = mergeRecords([local], [remote])[0]

  assert.equal(merged.draft.projectName, "Newer remote draft")
  assert.deepEqual(new Set(merged.invoices.map((invoice) => invoice.id)), new Set(["invoice-local", "invoice-remote"]))
})

test("the newest copy of the same invoice wins during a two-tab merge", () => {
  const localInvoice = buildInvoice("invoice-shared", "2026-07-09T12:00:00.000Z", { shipping: 450 })
  const remoteInvoice = buildInvoice("invoice-shared", "2026-07-09T10:00:00.000Z", { shipping: 100 })
  const local = buildRecord({}, { id: "estimate-1", invoices: [localInvoice] })
  const remote = buildRecord({}, { id: "estimate-1", invoices: [remoteInvoice] })

  const merged = mergeRecords([local], [remote])[0]

  assert.equal(merged.invoices.length, 1)
  assert.equal(merged.invoices[0].lines.shipping, 450)
  assert.equal(merged.invoices[0].customerAddress, "Acme Events Inc.\n100 Example Street")
  assert.equal(merged.invoices[0].updatedAt, "2026-07-09T12:00:00.000Z")
})

test("a tie keeps the local copy the user is looking at", () => {
  const stamp = "2026-07-09T12:00:00.000Z"
  const local = buildRecord({ projectName: "Local" }, { id: "estimate-1", updatedAt: stamp })
  const remote = buildRecord({ projectName: "Remote" }, { id: "estimate-1", updatedAt: stamp })

  assert.equal(mergeRecords([local], [remote])[0].draft.projectName, "Local")
})

/** VM-created objects come from another realm, so compare by value, not prototype. */
function sameJson(actual, expected, message) {
  assert.equal(JSON.stringify(actual), JSON.stringify(expected), message)
}

function buildRecord(draftOverrides = {}, recordOverrides = {}) {
  return {
    id: "estimate-abc",
    projectRecordId: "project-xyz",
    ownerId: USER,
    optionName: "Option A",
    projectStatus: "active",
    createdAt: "2026-07-09T08:00:00.000Z",
    updatedAt: "2026-07-09T10:00:00.000Z",
    versions: [{ version: 1, eventTotal: 185464 }],
    invoices: [buildInvoice("invoice-1", "2026-07-09T09:30:00.000Z", { projectManagement: 6250 })],
    draft: {
      projectName: "Acme Spring Summit",
      projectId: "26-AE-0001",
      projectLocation: "Springfield, WA",
      estimateNote: "Includes final customer walkthrough.",
      startDate: "2026-07-06",
      endDate: "2026-07-17",
      quoteCreated: "2026-06-25",
      customerId: CUSTOMER,
      priceBookId: VERSION,
      market: "US",
      clientVendorId: "1234567",
      clientPoNumber: "TBD",
      status: "review",
      priceBookSnapshot: { label: "Default FY27 US" },
      ...draftOverrides,
    },
    ...recordOverrides,
  }
}

function buildInvoice(id, updatedAt, lineOverrides = {}) {
  return {
    id,
    number: "49445",
    date: "2026-07-09",
    providedFor: "Sam Patel",
    customerAddress: "Acme Events Inc.\n100 Example Street",
    projectIdLabel: "26-AE-0001 Invoice 1",
    note: "Please reference the project ID with payment.",
    clientPoNumber: "TBD",
    lines: {
      projectManagement: 0,
      inventoryManagement: 0,
      technicalSupport: 0,
      equipmentRentals: 0,
      equipmentTax: 0,
      shipping: 0,
      supplies: 0,
      ispCircuits: 0,
      logistics: 0,
      miscellaneousExpenses: 0,
      laborTax: 0,
      eventDiscount: 0,
      ...lineOverrides,
    },
    createdAt: "2026-07-09T09:00:00.000Z",
    updatedAt,
  }
}

function fakeSupabaseClient({ failingProjectId, deletedProjectId }) {
  return {
    from(table) {
      let row
      const chain = {
        upsert(value) {
          row = value
          return chain
        },
        select() {
          return chain
        },
        async single() {
          if (table === "projects" && row.client_project_id === deletedProjectId) {
            return {
              data: null,
              error: {
                code: "P0001",
                message: "Deleted project cannot be recreated by sync [deleted-sync]",
              },
            }
          }
          if (table === "projects" && row.client_project_id === failingProjectId) {
            return { data: null, error: new Error("simulated project write failure") }
          }
          return {
            data: { id: table === "projects" ? `server-${row.client_project_id}` : `server-${row.client_draft_id}` },
            error: null,
          }
        },
      }
      return chain
    },
  }
}

function loadModule() {
  const source = readFileSync(new URL("../src/lib/estimate-sync-mapping.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const compiledModule = { exports: {} }
  const context = vm.createContext({ console, exports: compiledModule.exports, module: compiledModule })
  new vm.Script(outputText, { filename: "estimate-sync-mapping.cjs" }).runInContext(context)
  return compiledModule.exports
}

function loadEstimatesModule() {
  const source = readFileSync(new URL("../src/lib/supabase/estimates.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const compiledModule = { exports: {} }
  const modules = {
    "@/lib/admin-estimate-overview": {
      adminEstimateSelect: () => "",
      buildAdminEstimateOverview: () => [],
    },
    "@/lib/delete-outcome": {
      readDeleteOutcome: (_rpcName, value) => value,
    },
    "@/lib/estimate-sync-mapping": loadModule(),
  }
  const context = vm.createContext({
    console,
    exports: compiledModule.exports,
    module: compiledModule,
    require(name) {
      if (modules[name]) return modules[name]
      throw new Error(`Unexpected test module import: ${name}`)
    },
  })
  new vm.Script(outputText, { filename: "supabase-estimates.cjs" }).runInContext(context)
  return compiledModule.exports
}
