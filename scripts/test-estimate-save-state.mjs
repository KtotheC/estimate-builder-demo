import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const { jsonValuesEqual, planEstimateRecordSave, planExternalRecordMerge } = loadModule()

test("an unchanged record set is a complete save no-op", () => {
  const records = [record("estimate-1", "2026-07-28T20:00:00.000Z", true)]
  const serialized = JSON.stringify(records)

  assert.deepEqual(
    plain(planEstimateRecordSave(records, serialized, {}, (candidate) => candidate.syncable)),
    {
      serialized,
      shouldWrite: false,
      shouldAnnounceCloudSync: false,
    }
  )
})

test("JSON object key order does not turn an unchanged draft into an edit", () => {
  const records = [{
    id: "estimate-1",
    updatedAt: "2026-07-28T20:00:00.000Z",
    syncable: true,
    draft: { projectName: "Acme Spring Summit", market: "US" },
  }]
  const reordered = [{
    updatedAt: records[0].updatedAt,
    id: records[0].id,
    draft: { market: "US", projectName: "Acme Spring Summit" },
    syncable: true,
  }]

  assert.equal(jsonValuesEqual(records, reordered), true)
  assert.equal(
    planEstimateRecordSave(
      records,
      JSON.stringify(reordered),
      {},
      (candidate) => candidate.syncable
    ).shouldWrite,
    false
  )
})

test("a changed but unsyncable draft writes locally without announcing a cloud push", () => {
  const records = [record("estimate-local", "2026-07-28T20:00:00.000Z", false)]

  assert.deepEqual(
    plain(planEstimateRecordSave(records, null, {}, (candidate) => candidate.syncable)),
    {
      serialized: JSON.stringify(records),
      shouldWrite: true,
      shouldAnnounceCloudSync: false,
    }
  )
})

test("a changed syncable record announces only while its exact revision is unpushed", () => {
  const records = [record("estimate-1", "2026-07-28T20:00:00.000Z", true)]

  assert.equal(
    planEstimateRecordSave(records, null, {}, (candidate) => candidate.syncable).shouldAnnounceCloudSync,
    true
  )
  assert.equal(
    planEstimateRecordSave(
      records,
      null,
      { "estimate-1": records[0].updatedAt },
      (candidate) => candidate.syncable
    ).shouldAnnounceCloudSync,
    false
  )
})

test("an external merge is adopted without echoing when the incoming snapshot already is the merge", () => {
  const current = [record("estimate-1", "2026-07-28T19:00:00.000Z", true)]
  const incoming = [record("estimate-1", "2026-07-28T20:00:00.000Z", true)]

  assert.deepEqual(
    plain(planExternalRecordMerge(current, incoming, incoming)),
    {
      action: "adopt",
      serialized: JSON.stringify(incoming),
    }
  )
})

test("an external merge with normalized key order is adopted instead of echoed", () => {
  const current = [{ id: "estimate-1", updatedAt: "2026-07-28T19:00:00.000Z", draft: { market: "US" } }]
  const incoming = [{
    id: "estimate-1",
    updatedAt: "2026-07-28T20:00:00.000Z",
    draft: { projectName: "Acme Spring Summit", market: "US" },
  }]
  const normalizedMerge = [{
    draft: { market: "US", projectName: "Acme Spring Summit" },
    updatedAt: "2026-07-28T20:00:00.000Z",
    id: "estimate-1",
  }]

  assert.equal(planExternalRecordMerge(current, incoming, normalizedMerge).action, "adopt")
})

test("an external merge is ignored when it does not change this tab", () => {
  const current = [record("estimate-1", "2026-07-28T20:00:00.000Z", true)]
  const incoming = [record("estimate-1", "2026-07-28T19:00:00.000Z", true)]

  assert.equal(planExternalRecordMerge(current, incoming, current).action, "ignore")
})

test("a true union is persisted once so the other tab can adopt it", () => {
  const current = [record("estimate-1", "2026-07-28T20:00:00.000Z", true)]
  const incoming = [record("estimate-2", "2026-07-28T20:00:00.000Z", true)]
  const merged = [...current, ...incoming]

  assert.equal(planExternalRecordMerge(current, incoming, merged).action, "persist")
})

function record(id, updatedAt, syncable) {
  return { id, updatedAt, syncable }
}

function plain(value) {
  return JSON.parse(JSON.stringify(value))
}

function loadModule() {
  const source = readFileSync(new URL("../src/lib/estimate-save-state.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const compiledModule = { exports: {} }
  const context = vm.createContext({ console, exports: compiledModule.exports, module: compiledModule, JSON, Object })
  new vm.Script(outputText, { filename: "estimate-save-state.cjs" }).runInContext(context)
  return compiledModule.exports
}
