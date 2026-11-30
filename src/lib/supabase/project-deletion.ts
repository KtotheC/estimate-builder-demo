import type { SupabaseClient } from "@supabase/supabase-js"

import type { Database, Json } from "@/lib/supabase/types"

type Supabase = SupabaseClient<Database>

const PAGE_SIZE = 1000
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type ProjectDeletionRequestStatus = Database["public"]["Tables"]["project_deletion_requests"]["Row"]["status"]
export type DeletedProjectBackupStatus = Database["public"]["Tables"]["deleted_project_backups"]["Row"]["status"]

export type ProjectDeletionRequestRecord = Database["public"]["Tables"]["project_deletion_requests"]["Row"]
export type DeletedProjectBackupRecord = Omit<
  Database["public"]["Tables"]["deleted_project_backups"]["Row"],
  "snapshot"
> & {
  snapshot: ProjectDeletionSnapshot | null
}

/** The server stores exact dependent rows under these keys and validates them on restore. */
export type ProjectDeletionSnapshot = {
  version?: number
  projects?: Json[]
  estimates?: Json[]
  estimate_versions?: Json[]
  estimate_documents?: Json[]
  invoice_documents?: Json[]
  closure_documents?: Json[]
  [key: string]: Json | undefined
}

export type ProjectDeletionListOptions = {
  status?: ProjectDeletionRequestStatus
}

export type DeletedProjectBackupListOptions = {
  status?: DeletedProjectBackupStatus
}

export type ProjectDeletionRequestOutcome = "cancelled" | "absent" | "refused"
export type ProjectDeletionRejectionOutcome = "rejected" | "absent" | "refused"
export type ProjectDeletionRestoreOutcome = "restored" | "conflict" | "refused"
export type ProjectDeletionPurgeOutcome = "purged" | "absent" | "refused"

export class ProjectDeletionContractError extends Error {
  readonly contract: string
  readonly value: unknown

  constructor(contract: string, message: string, value: unknown) {
    super(`${contract}: ${message}`)
    this.name = "ProjectDeletionContractError"
    this.contract = contract
    this.value = value
  }
}

export function isProjectDeletionUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value)
}

function recordValue(value: unknown, context: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ProjectDeletionContractError(context, "expected an object row", value)
  }
  return value as Record<string, unknown>
}

function requiredString(row: Record<string, unknown>, key: string, context: string) {
  const value = row[key]
  if (typeof value !== "string" || !value.trim()) {
    throw new ProjectDeletionContractError(context, `${key} must be a nonblank string`, value)
  }
  return value.trim()
}

function nullableString(row: Record<string, unknown>, key: string, context: string) {
  const value = row[key]
  if (value === null || value === undefined || value === "") return null
  if (typeof value !== "string") {
    throw new ProjectDeletionContractError(context, `${key} must be a string or null`, value)
  }
  return value.trim() || null
}

function requiredUuid(row: Record<string, unknown>, key: string, context: string) {
  const value = requiredString(row, key, context)
  if (!isProjectDeletionUuid(value)) {
    throw new ProjectDeletionContractError(context, `${key} must be a UUID`, value)
  }
  return value
}

function nullableUuid(row: Record<string, unknown>, key: string, context: string) {
  const value = nullableString(row, key, context)
  if (value !== null && !isProjectDeletionUuid(value)) {
    throw new ProjectDeletionContractError(context, `${key} must be a UUID or null`, value)
  }
  return value
}

function timestamp(row: Record<string, unknown>, key: string, context: string) {
  const value = requiredString(row, key, context)
  if (!Number.isFinite(Date.parse(value))) {
    throw new ProjectDeletionContractError(context, `${key} must be a timestamp`, value)
  }
  return value
}

function status<T extends string>(row: Record<string, unknown>, key: string, allowed: readonly T[], context: string): T {
  const value = requiredString(row, key, context)
  if (!allowed.includes(value as T)) {
    throw new ProjectDeletionContractError(context, `${key} has an unknown value`, value)
  }
  return value as T
}

function snapshotValue(value: unknown, context: string): ProjectDeletionSnapshot | null {
  if (value === null || value === undefined) return null
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new ProjectDeletionContractError(context, "snapshot must be an object or null", value)
  }
  return value as ProjectDeletionSnapshot
}

export function normalizeProjectDeletionRequest(value: unknown): ProjectDeletionRequestRecord {
  const context = "project_deletion_requests row"
  const row = recordValue(value, context)
  return {
    id: requiredUuid(row, "id", context),
    client_project_id: requiredString(row, "client_project_id", context),
    project_id: nullableUuid(row, "project_id", context),
    project_owner_id: requiredUuid(row, "project_owner_id", context),
    requested_by: requiredUuid(row, "requested_by", context),
    reason: nullableString(row, "reason", context),
    status: status(row, "status", ["pending", "approved", "rejected", "cancelled"], context),
    requested_at: timestamp(row, "requested_at", context),
    resolved_at: nullableTimestamp(row, "resolved_at", context),
    resolved_by: nullableUuid(row, "resolved_by", context),
    resolution_note: nullableString(row, "resolution_note", context),
  }
}

export function normalizeDeletedProjectBackup(value: unknown): DeletedProjectBackupRecord {
  const context = "deleted_project_backups row"
  const row = recordValue(value, context)
  const snapshotVersion = row.snapshot_version
  if (typeof snapshotVersion !== "number" || !Number.isInteger(snapshotVersion) || snapshotVersion < 1) {
    throw new ProjectDeletionContractError(context, "snapshot_version must be a positive integer", snapshotVersion)
  }
  return {
    id: requiredUuid(row, "id", context),
    client_project_id: requiredString(row, "client_project_id", context),
    original_project_id: requiredUuid(row, "original_project_id", context),
    project_owner_id: requiredUuid(row, "project_owner_id", context),
    request_id: nullableUuid(row, "request_id", context),
    snapshot_version: snapshotVersion,
    snapshot: snapshotValue(row.snapshot, context),
    status: status(row, "status", ["deleted", "restored", "purged"], context),
    deleted_at: timestamp(row, "deleted_at", context),
    deleted_by: requiredUuid(row, "deleted_by", context),
    purge_after: timestamp(row, "purge_after", context),
    restored_at: nullableTimestamp(row, "restored_at", context),
    restored_by: nullableUuid(row, "restored_by", context),
    purged_at: nullableTimestamp(row, "purged_at", context),
    purged_by: nullableUuid(row, "purged_by", context),
  }
}

function nullableTimestamp(row: Record<string, unknown>, key: string, context: string) {
  const value = nullableString(row, key, context)
  if (value !== null && !Number.isFinite(Date.parse(value))) {
    throw new ProjectDeletionContractError(context, `${key} must be a timestamp or null`, value)
  }
  return value
}

function requiredInput(value: string, name: string) {
  const normalized = value.trim()
  if (!normalized) throw new ProjectDeletionContractError(name, "must be nonblank", value)
  return normalized
}

function requiredInputUuid(value: string, name: string) {
  const normalized = requiredInput(value, name)
  if (!isProjectDeletionUuid(normalized)) {
    throw new ProjectDeletionContractError(name, "must be a UUID", value)
  }
  return normalized
}

function readUuidResult(rpcName: string, value: unknown) {
  if (isProjectDeletionUuid(value)) return value
  throw new ProjectDeletionContractError(rpcName, "returned an invalid UUID", value)
}

function readOutcome<T extends string>(rpcName: string, value: unknown, allowed: readonly T[]): T {
  if (typeof value === "string" && allowed.includes(value as T)) return value as T
  throw new ProjectDeletionContractError(rpcName, "returned an unrecognized outcome", value)
}

async function listRows<Row>(
  query: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>,
): Promise<Row[]> {
  const rows: Row[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await query(from, from + PAGE_SIZE - 1)
    if (error) throw error
    const page = data ?? []
    rows.push(...(page as Row[]))
    if (page.length < PAGE_SIZE) return rows
  }
}

export async function listProjectDeletionRequests(
  client: Supabase,
  options: ProjectDeletionListOptions = {},
): Promise<ProjectDeletionRequestRecord[]> {
  const rows = await listRows<unknown>((from, to) => {
    let query = client
      .from("project_deletion_requests")
      .select("id,client_project_id,project_id,project_owner_id,requested_by,reason,status,requested_at,resolved_at,resolved_by,resolution_note")
      .order("requested_at", { ascending: false })
    if (options.status) query = query.eq("status", options.status)
    return query.range(from, to) as unknown as PromiseLike<{ data: unknown[] | null; error: unknown }>
  })
  return rows.map(normalizeProjectDeletionRequest)
}

export async function listDeletedProjectBackups(
  client: Supabase,
  options: DeletedProjectBackupListOptions = {},
): Promise<DeletedProjectBackupRecord[]> {
  const rows = await listRows<unknown>((from, to) => {
    let query = client
      .from("deleted_project_backups")
      .select("id,client_project_id,original_project_id,project_owner_id,request_id,snapshot_version,snapshot,status,deleted_at,deleted_by,purge_after,restored_at,restored_by,purged_at,purged_by")
      .order("deleted_at", { ascending: false })
    if (options.status) query = query.eq("status", options.status)
    return query.range(from, to) as unknown as PromiseLike<{ data: unknown[] | null; error: unknown }>
  })
  return rows.map(normalizeDeletedProjectBackup)
}

export async function requestProjectDeletion(client: Supabase, clientProjectId: string) {
  const { data, error } = await client.rpc("request_project_deletion", {
    input_client_project_id: requiredInput(clientProjectId, "client_project_id"),
  })
  if (error) throw error
  return readUuidResult("request_project_deletion", data)
}

export async function cancelProjectDeletion(client: Supabase, requestId: string): Promise<ProjectDeletionRequestOutcome> {
  const { data, error } = await client.rpc("cancel_project_deletion", {
    input_request_id: requiredInputUuid(requestId, "request_id"),
  })
  if (error) throw error
  return readOutcome("cancel_project_deletion", data, ["cancelled", "absent", "refused"] as const)
}

export async function approveProjectDeletion(client: Supabase, requestId: string) {
  const { data, error } = await client.rpc("admin_approve_project_deletion", {
    input_request_id: requiredInputUuid(requestId, "request_id"),
  })
  if (error) throw error
  return readUuidResult("admin_approve_project_deletion", data)
}

export async function rejectProjectDeletion(
  client: Supabase,
  requestId: string,
  note: string | null = null,
): Promise<ProjectDeletionRejectionOutcome> {
  const { data, error } = await client.rpc("admin_reject_project_deletion", {
    input_request_id: requiredInputUuid(requestId, "request_id"),
    input_note: note === null ? null : requiredInput(note, "note"),
  })
  if (error) throw error
  return readOutcome("admin_reject_project_deletion", data, ["rejected", "absent", "refused"] as const)
}

export async function restoreDeletedProject(
  client: Supabase,
  backupId: string,
): Promise<ProjectDeletionRestoreOutcome> {
  const { data, error } = await client.rpc("admin_restore_deleted_project", {
    input_backup_id: requiredInputUuid(backupId, "backup_id"),
  })
  if (error) throw error
  return readOutcome("admin_restore_deleted_project", data, ["restored", "conflict", "refused"] as const)
}

export async function purgeDeletedProject(
  client: Supabase,
  backupId: string,
): Promise<ProjectDeletionPurgeOutcome> {
  const { data, error } = await client.rpc("admin_purge_deleted_project", {
    input_backup_id: requiredInputUuid(backupId, "backup_id"),
  })
  if (error) throw error
  return readOutcome("admin_purge_deleted_project", data, ["purged", "absent", "refused"] as const)
}
