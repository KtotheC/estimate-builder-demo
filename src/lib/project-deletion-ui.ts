import type { SupabaseClient } from "@supabase/supabase-js"

import {
  approveProjectDeletion,
  cancelProjectDeletion,
  listDeletedProjectBackups,
  listProjectDeletionRequests,
  purgeDeletedProject,
  rejectProjectDeletion,
  requestProjectDeletion,
  restoreDeletedProject,
  type DeletedProjectBackupRecord,
  type ProjectDeletionRequestRecord,
} from "@/lib/supabase/project-deletion"
import type { Database, Json } from "@/lib/supabase/types"
export {
  canPurgeProjectBackup,
  isProjectDeletionReviewerEmail,
  pendingRequestByProject,
  projectDeletionUnavailableMessage,
} from "@/lib/project-deletion-ui-helpers"

export type ProjectDeletionRequestStatus = ProjectDeletionRequestRecord["status"]

export type ProjectDeletionRequest = {
  id: string
  clientProjectId: string
  projectId: string | null
  projectOwnerId: string
  requestedBy: string
  reason: string | null
  status: ProjectDeletionRequestStatus
  requestedAt: string
  resolvedAt: string | null
  resolvedBy: string | null
  resolutionNote: string | null
  projectName: string
  projectCode: string
  customerName: string
  optionCount: number
  currentValue: number | null
  ownerName: string
  ownerEmail: string
}

export type DeletedProjectBackup = {
  id: string
  clientProjectId: string
  originalProjectId: string
  projectOwnerId: string
  requestId: string | null
  status: DeletedProjectBackupRecord["status"]
  deletedAt: string
  purgeAfter: string
  restoredAt: string | null
  purgedAt: string | null
  projectName: string
  projectCode: string
  customerName: string
  optionCount: number
  ownerName: string
  ownerEmail: string
  externalProjectId: number | null
}

export type ProjectDeletionApi = {
  listRequests: (scope: "mine" | "all") => Promise<ProjectDeletionRequest[]>
  listBackups: () => Promise<DeletedProjectBackup[]>
  request: (clientProjectId: string) => Promise<string>
  cancel: (requestId: string) => Promise<string>
  approve: (requestId: string) => Promise<string>
  reject: (requestId: string, note: string) => Promise<string>
  restore: (backupId: string) => Promise<string>
  purge: (backupId: string) => Promise<string>
}

type AnyClient = SupabaseClient<Database>
type RawRow = Record<string, unknown>

export function createProjectDeletionApi(client: SupabaseClient): ProjectDeletionApi {
  const supabase = client as AnyClient
  return {
    listRequests: async (scope) => {
      const rows = await listProjectDeletionRequests(supabase, { status: "pending" })
      const currentUserId = scope === "mine" ? (await supabase.auth.getUser()).data.user?.id ?? null : null
      const visibleRows = currentUserId ? rows.filter((row) => row.requested_by === currentUserId) : rows
      return enrichRequests(supabase, visibleRows)
    },
    listBackups: async () => {
      const rows = await listDeletedProjectBackups(supabase, { status: "deleted" })
      return enrichBackups(supabase, rows)
    },
    request: (clientProjectId) => requestProjectDeletion(supabase, clientProjectId),
    cancel: async (requestId) => cancelProjectDeletion(supabase, requestId),
    approve: (requestId) => approveProjectDeletion(supabase, requestId),
    reject: async (requestId, note) => rejectProjectDeletion(supabase, requestId, note),
    restore: (backupId) => restoreDeletedProject(supabase, backupId),
    purge: (backupId) => purgeDeletedProject(supabase, backupId),
  }
}

async function enrichRequests(client: AnyClient, rows: ProjectDeletionRequestRecord[]) {
  const projectIds = rows.map((row) => row.project_id).filter((id): id is string => Boolean(id))
  const metadata = await loadProjectMetadata(client, projectIds)
  return rows.map((row) => {
    const project = metadata.get(row.project_id ?? "")
    const owner = project?.owner ?? {}
    return {
      id: row.id,
      clientProjectId: row.client_project_id,
      projectId: row.project_id,
      projectOwnerId: row.project_owner_id,
      requestedBy: row.requested_by,
      reason: row.reason,
      status: row.status,
      requestedAt: row.requested_at,
      resolvedAt: row.resolved_at,
      resolvedBy: row.resolved_by,
      resolutionNote: row.resolution_note,
      projectName: project?.projectName ?? "Untitled project",
      projectCode: project?.projectCode ?? row.client_project_id,
      customerName: project?.customerName ?? "Unknown customer",
      optionCount: project?.optionCount ?? 0,
      currentValue: project?.currentValue ?? null,
      ownerName: textValue(owner.full_name, "Unknown owner"),
      ownerEmail: textValue(owner.email),
    }
  })
}

async function enrichBackups(client: AnyClient, rows: DeletedProjectBackupRecord[]) {
  const snapshotProjects = rows.map((row) => firstSnapshotRow(row.snapshot?.projects))
  const customerIds = snapshotProjects.map((row) => textValue(row?.customer_id)).filter(Boolean)
  const ownerIds = rows.map((row) => row.project_owner_id).filter(Boolean)
  const [customersResult, ownersResult] = await Promise.all([
    customerIds.length ? client.from("customers").select("id, name").in("id", customerIds) : Promise.resolve({ data: [], error: null }),
    ownerIds.length ? client.from("profiles").select("id, email, full_name").in("id", ownerIds) : Promise.resolve({ data: [], error: null }),
  ])
  if (customersResult.error) throw customersResult.error
  if (ownersResult.error) throw ownersResult.error
  const customerNames = new Map(((customersResult.data ?? []) as RawRow[]).map((row) => [textValue(row.id), textValue(row.name, "Unknown customer")]))
  const owners = new Map(((ownersResult.data ?? []) as RawRow[]).map((row) => [textValue(row.id), row]))

  return rows.map((row, index) => {
    const project = snapshotProjects[index] ?? {}
    const estimates = row.snapshot?.estimates
    const owner = owners.get(row.project_owner_id) ?? {}
    return {
      id: row.id,
      clientProjectId: row.client_project_id,
      originalProjectId: row.original_project_id,
      projectOwnerId: row.project_owner_id,
      requestId: row.request_id,
      status: row.status,
      deletedAt: row.deleted_at,
      purgeAfter: row.purge_after,
      restoredAt: row.restored_at,
      purgedAt: row.purged_at,
      projectName: textValue(project.name, "Untitled project"),
      projectCode: textValue(project.project_code, row.client_project_id),
      customerName: customerNames.get(textValue(project.customer_id)) ?? "Unknown customer",
      optionCount: Array.isArray(estimates) ? estimates.length : 0,
      ownerName: textValue(owner.full_name, "Unknown owner"),
      ownerEmail: textValue(owner.email),
      externalProjectId: numberValue(project.external_project_id),
    }
  })
}

async function loadProjectMetadata(client: AnyClient, projectIds: string[]) {
  const result = new Map<string, {
    projectName: string
    projectCode: string
    customerName: string
    optionCount: number
    currentValue: number | null
    owner: RawRow
  }>()
  if (!projectIds.length) return result

  const { data: projects, error: projectError } = await client
    .from("projects")
    .select("id, customer_id, project_code, name, created_by")
    .in("id", projectIds)
  if (projectError) throw projectError
  const projectRows = (projects ?? []) as RawRow[]
  const customerIds = projectRows.map((row) => textValue(row.customer_id)).filter(Boolean)
  const ownerIds = projectRows.map((row) => textValue(row.created_by)).filter(Boolean)
  const [customersResult, ownersResult, estimatesResult] = await Promise.all([
    customerIds.length ? client.from("customers").select("id, name").in("id", customerIds) : Promise.resolve({ data: [], error: null }),
    ownerIds.length ? client.from("profiles").select("id, email, full_name").in("id", ownerIds) : Promise.resolve({ data: [], error: null }),
    client.from("estimates").select("project_record_id, totals_snapshot").in("project_record_id", projectIds),
  ])
  if (customersResult.error) throw customersResult.error
  if (ownersResult.error) throw ownersResult.error
  if (estimatesResult.error) throw estimatesResult.error
  const customerNames = new Map(((customersResult.data ?? []) as RawRow[]).map((row) => [textValue(row.id), textValue(row.name, "Unknown customer")]))
  const owners = new Map(((ownersResult.data ?? []) as RawRow[]).map((row) => [textValue(row.id), row]))
  const totalsByProject = new Map<string, { count: number; total: number }>()
  for (const estimate of (estimatesResult.data ?? []) as RawRow[]) {
    const key = textValue(estimate.project_record_id)
    const current = totalsByProject.get(key) ?? { count: 0, total: 0 }
    current.count += 1
    current.total += numberValue(recordValue(estimate.totals_snapshot).eventTotal)
    totalsByProject.set(key, current)
  }
  for (const row of projectRows) {
    const id = textValue(row.id)
    const totals = totalsByProject.get(id) ?? { count: 0, total: 0 }
    result.set(id, {
      projectName: textValue(row.name, "Untitled project"),
      projectCode: textValue(row.project_code, "No project ID"),
      customerName: customerNames.get(textValue(row.customer_id)) ?? "Unknown customer",
      optionCount: totals.count,
      currentValue: totals.count ? totals.total : null,
      owner: owners.get(textValue(row.created_by)) ?? {},
    })
  }
  return result
}

function firstSnapshotRow(value: Json[] | undefined) {
  const row = value?.[0]
  return recordValue(row)
}

function recordValue(value: unknown): RawRow {
  return value && typeof value === "object" && !Array.isArray(value) ? value as RawRow : {}
}

function textValue(value: unknown, fallback = "") {
  return typeof value === "string" && value.trim() ? value.trim() : fallback
}

function numberValue(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0
}
