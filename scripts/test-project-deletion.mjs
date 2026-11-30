import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const {
  ProjectDeletionContractError,
  approveProjectDeletion,
  cancelProjectDeletion,
  listDeletedProjectBackups,
  listProjectDeletionRequests,
  normalizeDeletedProjectBackup,
  normalizeProjectDeletionRequest,
  purgeDeletedProject,
  rejectProjectDeletion,
  requestProjectDeletion,
  restoreDeletedProject,
} = loadModule()

const UUID = "11111111-1111-4111-8111-111111111111"
const OTHER_UUID = "22222222-2222-4222-8222-222222222222"

test("normalizes requests with or without a historical reason and preserves nullable audit fields", () => {
  const request = normalizeProjectDeletionRequest({
    id: ` ${UUID} `,
    client_project_id: " project-1 ",
    project_id: OTHER_UUID,
    project_owner_id: UUID,
    requested_by: UUID,
    reason: null,
    status: "pending",
    requested_at: "2026-08-03T16:00:00.000Z",
    resolved_at: null,
    resolved_by: null,
    resolution_note: null,
  })
  assert.equal(request.id, UUID)
  assert.equal(request.client_project_id, "project-1")
  assert.equal(request.reason, null)

  const historicalRequest = normalizeProjectDeletionRequest({
    ...request,
    reason: "  Duplicate project  ",
  })
  assert.equal(historicalRequest.reason, "Duplicate project")

  const backup = normalizeDeletedProjectBackup({
    id: UUID,
    client_project_id: "project-1",
    original_project_id: OTHER_UUID,
    project_owner_id: UUID,
    request_id: UUID,
    snapshot_version: 1,
    snapshot: { projects: [{ id: OTHER_UUID }], estimates: [] },
    status: "deleted",
    deleted_at: "2026-08-03T16:01:00.000Z",
    deleted_by: UUID,
    purge_after: "2026-11-01T16:01:00.000Z",
    restored_at: null,
    restored_by: null,
    purged_at: null,
    purged_by: null,
  })
  assert.equal(backup.snapshot?.estimates instanceof Array, true)
  assert.equal(backup.restored_at, null)
})

test("row normalization fails closed for malformed statuses, UUIDs, and snapshots", () => {
  assert.throws(
    () => normalizeProjectDeletionRequest({
      id: "not-a-uuid",
      client_project_id: "project-1",
      project_id: UUID,
      project_owner_id: UUID,
      requested_by: UUID,
      reason: "reason",
      status: "pending",
      requested_at: "2026-08-03T16:00:00.000Z",
    }),
    ProjectDeletionContractError,
  )
  assert.throws(
    () => normalizeProjectDeletionRequest({
      id: UUID,
      client_project_id: "project-1",
      project_id: UUID,
      project_owner_id: UUID,
      requested_by: UUID,
      reason: "reason",
      status: "unknown",
      requested_at: "2026-08-03T16:00:00.000Z",
    }),
    /unknown value/,
  )
  assert.throws(
    () => normalizeDeletedProjectBackup({
      id: UUID,
      client_project_id: "project-1",
      original_project_id: UUID,
      project_owner_id: UUID,
      request_id: null,
      snapshot_version: 1,
      snapshot: [],
      status: "purged",
      deleted_at: "2026-08-03T16:00:00.000Z",
      deleted_by: UUID,
      purge_after: "2026-11-01T16:00:00.000Z",
    }),
    /snapshot must be an object or null/,
  )
})

test("approved requests remain valid after the project foreign key is nulled", () => {
  const request = normalizeProjectDeletionRequest({
    id: UUID,
    client_project_id: "project-1",
    project_id: null,
    project_owner_id: UUID,
    requested_by: UUID,
    reason: "reason",
    status: "approved",
    requested_at: "2026-08-03T16:00:00.000Z",
    resolved_at: "2026-08-03T16:01:00.000Z",
    resolved_by: UUID,
    resolution_note: null,
  })
  assert.equal(request.project_id, null)
  assert.equal(request.status, "approved")
})

test("request needs only a project ID and omits the optional reason RPC argument", async () => {
  const calls = []
  const client = {
    rpc(name, args) {
      calls.push({ name, args })
      return Promise.resolve({ data: UUID, error: null })
    },
  }

  assert.equal(await requestProjectDeletion(client, " project-1 "), UUID)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].name, "request_project_deletion")
  assert.equal(calls[0].args.input_client_project_id, "project-1")
  assert.equal(calls[0].args.input_client_project_id, "project-1")
  assert.equal(Object.hasOwn(calls[0].args, "input_reason"), false)
  await assert.rejects(
    () => requestProjectDeletion(client, "   "),
    /client_project_id: must be nonblank/,
  )
})

test("lists both lifecycle tables through RLS-scoped reads and normalizes the rows", async () => {
  const requestRow = {
    id: UUID,
    client_project_id: "project-1",
    project_id: OTHER_UUID,
    project_owner_id: UUID,
    requested_by: UUID,
    reason: "reason",
    status: "pending",
    requested_at: "2026-08-03T16:00:00.000Z",
    resolved_at: null,
    resolved_by: null,
    resolution_note: null,
  }
  const backupRow = {
    id: UUID,
    client_project_id: "project-1",
    original_project_id: OTHER_UUID,
    project_owner_id: UUID,
    request_id: UUID,
    snapshot_version: 1,
    snapshot: { project: { id: OTHER_UUID } },
    status: "deleted",
    deleted_at: "2026-08-03T16:01:00.000Z",
    deleted_by: UUID,
    purge_after: "2026-11-01T16:01:00.000Z",
    restored_at: null,
    restored_by: null,
    purged_at: null,
    purged_by: null,
  }
  const client = {
    from(table) {
      const query = {
        select() { return query },
        order() { return query },
        eq() { return query },
        range() {
          return Promise.resolve({ data: table === "project_deletion_requests" ? [requestRow] : [backupRow], error: null })
        },
      }
      return query
    },
  }

  const requests = await listProjectDeletionRequests(client, { status: "pending" })
  const backups = await listDeletedProjectBackups(client, { status: "deleted" })
  assert.equal(requests.length, 1)
  assert.equal(requests[0].status, "pending")
  assert.equal(backups.length, 1)
  assert.equal(backups[0].status, "deleted")
})

test("parses every lifecycle RPC outcome and preserves database errors", async () => {
  const responses = {
    cancel_project_deletion: "cancelled",
    admin_approve_project_deletion: UUID,
    admin_reject_project_deletion: "rejected",
    admin_restore_deleted_project: "conflict",
    admin_purge_deleted_project: "purged",
  }
  const client = {
    rpc(name) {
      return Promise.resolve({ data: responses[name], error: null })
    },
  }

  assert.equal(await cancelProjectDeletion(client, UUID), "cancelled")
  assert.equal(await approveProjectDeletion(client, UUID), UUID)
  assert.equal(await rejectProjectDeletion(client, UUID, "duplicate"), "rejected")
  assert.equal(await restoreDeletedProject(client, UUID), "conflict")
  assert.equal(await purgeDeletedProject(client, UUID), "purged")

  await assert.rejects(
    () => cancelProjectDeletion({ rpc: () => Promise.resolve({ data: null, error: new Error("RLS denied") }) }, UUID),
    /RLS denied/,
  )
})

test("restore parses only documented outcomes and never treats an unknown value as success", async () => {
  const client = {
    rpc() {
      return Promise.resolve({ data: "restored", error: null })
    },
  }
  assert.equal(await restoreDeletedProject(client, UUID), "restored")

  await assert.rejects(
    () => restoreDeletedProject({ rpc: () => Promise.resolve({ data: "deleted", error: null }) }, UUID),
    /admin_restore_deleted_project: returned an unrecognized outcome/,
  )
  await assert.rejects(
    () => restoreDeletedProject(client, "client-backup-1"),
    /backup_id: must be a UUID/,
  )
})

function loadModule() {
  const source = readFileSync(new URL("../src/lib/supabase/project-deletion.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  })
  const compiledModule = { exports: {} }
  const context = vm.createContext({
    console,
    Error,
    Date,
    Number,
    Object,
    Array,
    Set,
    exports: compiledModule.exports,
    module: compiledModule,
  })
  new vm.Script(outputText, { filename: "project-deletion.cjs" }).runInContext(context)
  return compiledModule.exports
}
