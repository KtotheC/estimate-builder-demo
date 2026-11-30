import type { SupabaseClient } from "@supabase/supabase-js"

import {
  adminEstimateSelect,
  buildAdminEstimateOverview,
  type AdminCustomerRow,
  type AdminEstimateOverview,
  type AdminEstimateRow,
  type AdminProfileRow,
  type AdminProjectRow,
} from "@/lib/admin-estimate-overview"
import {
  assertRecordOwnerForSync,
  canSyncRecord,
  type EstimateTombstone,
  estimateRowFromRecord,
  projectRowFromRecord,
  recordFromRemoteRow,
  type SyncableRecord,
} from "@/lib/estimate-sync-mapping"
import { readDeleteOutcome, type DeleteOutcome } from "@/lib/delete-outcome"
import type { Database, Json } from "@/lib/supabase/types"

type Supabase = SupabaseClient<Database>
const PULL_PAGE_SIZE = 1000

export type SyncedEstimate = {
  record: SyncableRecord
  updatedAt: string
}

export type PulledEstimateRecords = {
  records: SyncableRecord[]
  tombstones: EstimateTombstone[]
}

function isDeletedSyncError(error: unknown) {
  if (!error || typeof error !== "object") return false
  const candidate = error as { code?: unknown; message?: unknown }
  return candidate.code === "P0001"
    && typeof candidate.message === "string"
    && candidate.message.includes("[deleted-sync]")
}

/** Read-only cross-owner estimate data for the estimate library. RLS is the server-side gate:
 * admins and estimators can read all project estimates, while writes stay scoped elsewhere. */
export async function listAdminEstimateOverview(
  client: Supabase,
  { includeDocuments = true }: { includeDocuments?: boolean } = {}
): Promise<AdminEstimateOverview[]> {
  const [estimates, projects, profiles, customers] = await Promise.all([
    pullAdminEstimateRows(client, includeDocuments),
    pullAdminProjectRows(client),
    pullAdminProfileRows(client),
    pullAdminCustomerRows(client),
  ])

  return buildAdminEstimateOverview(estimates, projects, profiles, customers)
}

/**
 * Persist one estimate (and the project it belongs to) for the signed-in user.
 *
 * Both writes are upserts keyed on the client-generated id, so this is idempotent and
 * safe to retry or run from two tabs — no read-then-insert race, no duplicate rows.
 *
 * Returns `null` for an estimate that cannot be stored yet (built against the offline
 * catalog, so its customer/rate-card ids are not Supabase uuids). That is a normal
 * state, not an error; the estimate stays in localStorage.
 */
export async function pushEstimateRecord(
  client: Supabase,
  record: SyncableRecord,
  userId: string,
  totalsSnapshot: unknown
): Promise<{ estimateId: string } | null> {
  if (!canSyncRecord(record)) return null
  assertRecordOwnerForSync(record, userId)

  const { data: project, error: projectError } = await client
    .from("projects")
    .upsert(projectRowFromRecord(record, userId) as never, { onConflict: "created_by,client_project_id" })
    .select("id")
    .single()

  if (projectError) throw projectError

  const projectId = (project as { id: string } | null)?.id ?? null
  const row = estimateRowFromRecord(record, userId, projectId, totalsSnapshot)

  const { data: estimate, error: estimateError } = await client
    .from("estimates")
    .upsert(row as never, { onConflict: "created_by,client_draft_id" })
    .select("id")
    .single()

  if (estimateError) throw estimateError

  return { estimateId: (estimate as { id: string }).id }
}

/** Push several estimates, reporting which failed rather than aborting the whole batch. */
export async function pushEstimateRecords(
  client: Supabase,
  records: SyncableRecord[],
  userId: string,
  totalsFor: (record: SyncableRecord) => unknown
): Promise<{
  pushed: number
  pushedIds: string[]
  tombstonedIds: string[]
  skipped: number
  failures: Array<{ id: string; error: unknown }>
}> {
  let pushed = 0
  const pushedIds: string[] = []
  const tombstonedIds: string[] = []
  let skipped = 0
  const failures: Array<{ id: string; error: unknown }> = []

  for (const record of records) {
    try {
      const result = await pushEstimateRecord(client, record, userId, totalsFor(record))
      if (result) {
        pushed += 1
        pushedIds.push(record.id)
      } else {
        skipped += 1
      }
    } catch (error) {
      if (isDeletedSyncError(error)) tombstonedIds.push(record.id)
      else failures.push({ id: record.id, error })
    }
  }

  return { pushed, pushedIds, tombstonedIds, skipped, failures }
}

/**
 * This user's estimates, rebuilt into browser records. Scoped to created_by even though
 * RLS lets admins read everything: the workspace is a personal working set, and pulling
 * another user's records would re-push them stamped with this user's created_by — the
 * upsert key is (created_by, client_draft_id), so every admin would duplicate every
 * other user's estimates on first sync. Rows whose document is unreadable are dropped
 * rather than allowed to overwrite local work.
 */
export async function pullEstimateRecords(client: Supabase, userId: string): Promise<PulledEstimateRecords> {
  const data = await pullEstimateRows(client, userId)
  const tombstoneRows = await pullEstimateTombstoneRows(client, userId)

  const records = ((data ?? []) as unknown as Parameters<typeof recordFromRemoteRow>[0][])
    .map(recordFromRemoteRow)
    .filter((record): record is SyncableRecord => record !== null)

  const tombstones = ((tombstoneRows ?? []) as Array<{ client_draft_id: string | null; deleted_at: string | null }>)
    .filter((row) => Boolean(row.client_draft_id && row.deleted_at))
    .map((row) => ({ clientDraftId: row.client_draft_id as string, deletedAt: row.deleted_at as string }))

  return { records, tombstones }
}

async function pullEstimateRows(client: Supabase, userId: string) {
  const rows: unknown[] = []

  for (let from = 0; ; from += PULL_PAGE_SIZE) {
    const { data, error } = await client
      .from("estimates")
      .select("client_draft_id, created_by, option_name, updated_at, estimate, projects(client_project_id, status)")
      .eq("created_by", userId)
      .order("created_at", { ascending: true })
      .range(from, from + PULL_PAGE_SIZE - 1)

    if (error) throw error
    rows.push(...(data ?? []))
    if ((data ?? []).length < PULL_PAGE_SIZE) return rows
  }
}

async function pullEstimateTombstoneRows(client: Supabase, userId: string) {
  const rows: Array<{ client_draft_id: string | null; deleted_at: string | null }> = []

  for (let from = 0; ; from += PULL_PAGE_SIZE) {
    const { data, error } = await client
      .from("deleted_estimates")
      .select("client_draft_id, deleted_at")
      .eq("created_by", userId)
      .order("deleted_at", { ascending: true })
      .range(from, from + PULL_PAGE_SIZE - 1)

    if (error) throw error
    rows.push(...((data ?? []) as Array<{ client_draft_id: string | null; deleted_at: string | null }>))
    if ((data ?? []).length < PULL_PAGE_SIZE) return rows
  }
}

async function pullAdminEstimateRows(client: Supabase, includeDocuments: boolean) {
  const rows: AdminEstimateRow[] = []
  for (let from = 0; ; from += PULL_PAGE_SIZE) {
    const { data, error } = await client
      .from("estimates")
      .select(adminEstimateSelect(includeDocuments))
      .order("updated_at", { ascending: false })
      .range(from, from + PULL_PAGE_SIZE - 1)
    if (error) throw error
    rows.push(...((data ?? []) as unknown as AdminEstimateRow[]))
    if ((data ?? []).length < PULL_PAGE_SIZE) return rows
  }
}

async function pullAdminProjectRows(client: Supabase) {
  const rows: AdminProjectRow[] = []
  for (let from = 0; ; from += PULL_PAGE_SIZE) {
    const { data, error } = await client
      .from("projects")
      .select("id,customer_id,project_code,name,status,market,start_date,end_date")
      .order("updated_at", { ascending: false })
      .range(from, from + PULL_PAGE_SIZE - 1)
    if (error) throw error
    rows.push(...((data ?? []) as unknown as AdminProjectRow[]))
    if ((data ?? []).length < PULL_PAGE_SIZE) return rows
  }
}

async function pullAdminProfileRows(client: Supabase) {
  const rows: AdminProfileRow[] = []
  for (let from = 0; ; from += PULL_PAGE_SIZE) {
    const { data, error } = await client
      .from("profiles")
      .select("id,email,full_name")
      .order("created_at", { ascending: true })
      .range(from, from + PULL_PAGE_SIZE - 1)
    if (error) throw error
    rows.push(...((data ?? []) as unknown as AdminProfileRow[]))
    if ((data ?? []).length < PULL_PAGE_SIZE) return rows
  }
}

async function pullAdminCustomerRows(client: Supabase) {
  const rows: AdminCustomerRow[] = []
  for (let from = 0; ; from += PULL_PAGE_SIZE) {
    const { data, error } = await client
      .from("customers")
      .select("id,name")
      .order("created_at", { ascending: true })
      .range(from, from + PULL_PAGE_SIZE - 1)
    if (error) throw error
    rows.push(...((data ?? []) as unknown as AdminCustomerRow[]))
    if ((data ?? []).length < PULL_PAGE_SIZE) return rows
  }
}

/**
 * Delete this user's server copy of an estimate, and say what actually happened.
 * A 0-row DELETE is not an error to PostgREST, so the row count must be verified:
 * "refused" means the row exists but RLS did not allow this user to delete it. The caller
 * must keep the local copy, or it will resurrect from the server on the next merge.
 */
export async function deleteEstimateRecord(
  client: Supabase,
  clientDraftId: string
): Promise<DeleteOutcome> {
  const { data, error } = await client.rpc("delete_estimate_with_tombstone", {
    input_client_draft_id: clientDraftId,
  })
  if (error) throw error

  return readDeleteOutcome("delete_estimate_with_tombstone", data)
}

/** Delete an owned project and all of its options in one server transaction. */
export async function deleteProjectRecord(
  client: Supabase,
  clientProjectId: string
): Promise<DeleteOutcome> {
  const { data, error } = await client.rpc("delete_project_with_tombstones", {
    input_client_project_id: clientProjectId,
  })
  if (error) throw error

  return readDeleteOutcome("delete_project_with_tombstones", data)
}

/**
 * Append an immutable revision. The workspace keeps its revision history inside the
 * estimate document; this mirrors a checkpoint into `estimate_versions` for auditing.
 */
export async function createEstimateVersion(
  client: Supabase,
  estimateId: string,
  input: {
    label?: string
    status: Database["public"]["Tables"]["estimates"]["Row"]["status"]
    estimateSnapshot: Json
    pricingSnapshot: Json
    totalsSnapshot: Json
  }
) {
  const { data: existingVersions, error: versionError } = await client
    .from("estimate_versions")
    .select("version_number")
    .eq("estimate_id", estimateId)
    .order("version_number", { ascending: false })
    .limit(1)

  if (versionError) throw versionError

  const versionNumber = (existingVersions?.[0]?.version_number ?? 0) + 1

  const { data, error } = await client
    .from("estimate_versions")
    .insert({
      estimate_id: estimateId,
      version_number: versionNumber,
      label: input.label ?? null,
      status: input.status,
      estimate_snapshot: input.estimateSnapshot,
      pricing_snapshot: input.pricingSnapshot,
      totals_snapshot: input.totalsSnapshot,
    } as never)
    .select("id,version_number,created_at")
    .single()

  if (error) throw error
  return data
}
