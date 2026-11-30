/**
 * Pure mapping between the browser's estimate records and the Supabase rows they sync to.
 *
 * Shape of the sync: the whole record (draft + saved revisions) is stored as a JSON
 * document in `estimates.estimate`, and the fields the database needs to filter, join or
 * enforce policy on are projected into real columns. The browser stays the source of
 * truth for the document; the columns exist so Postgres can do its job (FKs, RLS,
 * ordering, snapshots).
 *
 * Identity: rows are keyed by the client-generated id (`client_draft_id`,
 * `client_project_id`), which lets the same estimate be upserted idempotently from any
 * tab or device without the browser ever learning its uuid.
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type SyncStatus = "draft" | "review" | "sent"

export type SyncableDraft = {
  projectName: string
  projectId: string
  projectLocation: string
  startDate: string
  endDate: string
  quoteCreated: string
  ukQuoteNumber?: string
  customerId: string
  priceBookId: string
  market: string
  clientVendorId: string
  clientPoNumber: string
  status: SyncStatus
  priceBookSnapshot?: unknown
}

export type SyncableRecord = {
  id: string
  projectRecordId: string
  ownerId: string | null
  optionName: string
  projectStatus: "active" | "archived"
  createdAt: string
  updatedAt: string
  draft: SyncableDraft
  versions: unknown[]
  invoices: SyncableInvoiceRecord[]
}

export type SyncableInvoiceRecord = {
  id: string
  number: string
  date: string
  providedFor: string
  customerAddress: string
  projectIdLabel: string
  note: string
  clientPoNumber?: string
  lines: Record<string, number>
  createdAt: string
  updatedAt: string
}

export const PROJECT_STATUS_OWNER_ERROR = "Only the project owner can archive or restore this project."
export const PROJECT_DELETE_OWNER_ERROR = "Only the project owner can delete this project."

/**
 * Server-backed records carry an owner id. A missing id is allowed for legacy
 * browser-only records created before ownership was persisted; cross-user records
 * always receive their owner from `estimates.created_by`.
 */
export function canManageProjectStatus(projectOwnerId: string | null | undefined, currentUserId: string | null) {
  return !projectOwnerId || projectOwnerId === currentUserId
}

export function assertRecordOwnerForSync(record: Pick<SyncableRecord, "ownerId">, currentUserId: string) {
  if (!canManageProjectStatus(record.ownerId, currentUserId)) {
    throw new Error(PROJECT_STATUS_OWNER_ERROR)
  }
}

export type EstimateTombstone = {
  clientDraftId: string
  deletedAt: string
}

const ESTIMATE_TOMBSTONES_STORAGE_KEY_PREFIX = "estimate-demo-deleted-estimates-v1"

export function estimateTombstonesStorageKey(userId: string) {
  return `${ESTIMATE_TOMBSTONES_STORAGE_KEY_PREFIX}:${userId}`
}

export function normalizeEstimateTombstones(value: unknown): EstimateTombstone[] {
  if (!Array.isArray(value)) return []

  return value.flatMap((candidate) => {
    if (!candidate || typeof candidate !== "object") return []
    const row = candidate as { clientDraftId?: unknown; deletedAt?: unknown }
    if (typeof row.clientDraftId !== "string" || !row.clientDraftId.trim()) return []
    if (typeof row.deletedAt !== "string" || !Number.isFinite(Date.parse(row.deletedAt))) return []
    return [{ clientDraftId: row.clientDraftId, deletedAt: row.deletedAt }]
  })
}

export function mergeEstimateTombstones(
  current: EstimateTombstone[],
  incoming: EstimateTombstone[]
): EstimateTombstone[] {
  const byId = new Map<string, EstimateTombstone>()
  for (const tombstone of [...normalizeEstimateTombstones(current), ...normalizeEstimateTombstones(incoming)]) {
    const existing = byId.get(tombstone.clientDraftId)
    if (!existing || Date.parse(tombstone.deletedAt) >= Date.parse(existing.deletedAt)) {
      byId.set(tombstone.clientDraftId, tombstone)
    }
  }
  return [...byId.values()].sort((left, right) => left.clientDraftId.localeCompare(right.clientDraftId))
}

export type ProjectRow = {
  client_project_id: string
  created_by: string
  customer_id: string
  project_code: string | null
  name: string
  location: string | null
  market: string
  status: "active" | "archived"
  start_date: string | null
  end_date: string | null
  client_vendor_id: string | null
  client_po_number: string | null
}

export type EstimateRow = {
  client_draft_id: string
  created_by: string
  customer_id: string
  price_book_version_id: string
  project_record_id?: string | null
  option_name: string | null
  status: SyncStatus
  project_id: string | null
  project_name: string | null
  project_location: string | null
  start_date: string | null
  end_date: string | null
  quote_created: string | null
  estimate: unknown
  pricing_snapshot: unknown
  totals_snapshot: unknown
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value)
}

/**
 * An estimate can only be stored once it has project identity and its customer and price
 * book are real Supabase rows. Untouched blank projects stay local, while drafts built
 * against the offline catalog stay local until the PM picks a real card.
 */
export function canSyncRecord(record: SyncableRecord): boolean {
  return Boolean(
    (record.draft.projectName.trim() || record.draft.projectId.trim())
    && isUuid(record.draft.customerId)
    && isUuid(record.draft.priceBookId)
  )
}

/** Reason a record is not syncable, for surfacing in the UI. */
export function syncBlockReason(record: SyncableRecord): string | null {
  if (!record.draft.projectName.trim() && !record.draft.projectId.trim()) {
    return "Add a project name or project ID before this draft can be saved to the server."
  }
  if (!isUuid(record.draft.customerId)) return "This estimate uses a local customer, so it is only saved in this browser."
  if (!isUuid(record.draft.priceBookId)) return "This estimate uses a local rate card, so it is only saved in this browser."
  return null
}

function nullIfBlank(value: string | undefined | null) {
  const trimmed = typeof value === "string" ? value.trim() : ""
  return trimmed ? trimmed : null
}

function safeDate(value: string | undefined | null) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null
}

export function projectRowFromRecord(record: SyncableRecord, userId: string): ProjectRow {
  return {
    client_project_id: record.projectRecordId,
    created_by: userId,
    customer_id: record.draft.customerId,
    project_code: nullIfBlank(record.draft.projectId),
    name: nullIfBlank(record.draft.projectName) ?? "Untitled project",
    location: nullIfBlank(record.draft.projectLocation),
    market: record.draft.market === "UK" ? "UK" : "US",
    status: record.projectStatus === "archived" ? "archived" : "active",
    start_date: safeDate(record.draft.startDate),
    end_date: safeDate(record.draft.endDate),
    client_vendor_id: nullIfBlank(record.draft.clientVendorId),
    client_po_number: nullIfBlank(record.draft.clientPoNumber),
  }
}

export function estimateRowFromRecord(
  record: SyncableRecord,
  userId: string,
  projectRecordId: string | null,
  totalsSnapshot: unknown
): EstimateRow {
  return {
    client_draft_id: record.id,
    created_by: userId,
    customer_id: record.draft.customerId,
    price_book_version_id: record.draft.priceBookId,
    project_record_id: projectRecordId,
    option_name: nullIfBlank(record.optionName),
    status: record.draft.status,
    project_id: nullIfBlank(record.draft.projectId),
    project_name: nullIfBlank(record.draft.projectName),
    project_location: nullIfBlank(record.draft.projectLocation),
    start_date: safeDate(record.draft.startDate),
    end_date: safeDate(record.draft.endDate),
    quote_created: safeDate(record.draft.quoteCreated),
    // The document: everything the browser needs to rebuild this estimate exactly.
    estimate: {
      draft: record.draft,
      versions: record.versions,
      invoices: record.invoices,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    },
    // RLS requires a jsonb object here, and it is the frozen rate card for this estimate.
    pricing_snapshot: isPlainObject(record.draft.priceBookSnapshot) ? record.draft.priceBookSnapshot : {},
    totals_snapshot: isPlainObject(totalsSnapshot) ? totalsSnapshot : {},
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

export type RemoteEstimateRow = {
  client_draft_id: string | null
  created_by?: string | null
  option_name: string | null
  updated_at: string
  estimate: unknown
  projects?: { client_project_id: string | null; status?: string | null } | null
}

/**
 * Rebuild a browser record from a stored row. Returns null when the document is missing
 * or malformed — a bad remote row must never replace good local work.
 */
export function recordFromRemoteRow(row: RemoteEstimateRow): SyncableRecord | null {
  if (!row.client_draft_id) return null
  const document = row.estimate
  if (!isPlainObject(document) || !isPlainObject(document.draft)) return null

  const projectRecordId = row.projects?.client_project_id
  if (typeof projectRecordId !== "string" || !projectRecordId) return null

  return {
    id: row.client_draft_id,
    projectRecordId,
    ownerId: typeof row.created_by === "string" && row.created_by ? row.created_by : null,
    optionName: row.option_name ?? "",
    // Read the archive flag back, or pulling would silently un-archive the project and
    // the next push would write that back over the server's copy.
    projectStatus: row.projects?.status === "archived" ? "archived" : "active",
    createdAt: typeof document.createdAt === "string" ? document.createdAt : row.updated_at,
    updatedAt: typeof document.updatedAt === "string" ? document.updatedAt : row.updated_at,
    draft: document.draft as SyncableDraft,
    versions: Array.isArray(document.versions) ? document.versions : [],
    invoices: syncableInvoices(document.invoices),
  }
}

/**
 * Last write wins, by the record's own updatedAt. Ties keep the local copy: the user is
 * sitting in front of it. A record only present on one side is kept. A garbage timestamp
 * counts as oldest, so a malformed date can never beat a valid copy.
 *
 * Saved revisions are unioned from both sides regardless of which draft wins — a device
 * that checkpointed offline must not have its revision history discarded because another
 * device edited the draft later.
 *
 * Archiving is a project-level action owned by the server, not a field of the estimate
 * document, so the remote project status always wins for projects the server knows about.
 * Otherwise an older local copy of any one option could un-archive the whole project.
 */
export function mergeRecords(local: SyncableRecord[], remote: SyncableRecord[]): SyncableRecord[] {
  const stamp = (value: string) => {
    const parsed = Date.parse(value)
    return Number.isFinite(parsed) ? parsed : 0
  }

  const localById = new Map(local.map((record) => [record.id, record]))
  const remoteById = new Map(remote.map((record) => [record.id, record]))
  const recordIds = new Set([...localById.keys(), ...remoteById.keys()])

  const remoteProjectStatus = new Map<string, SyncableRecord["projectStatus"]>()
  for (const record of remote) remoteProjectStatus.set(record.projectRecordId, record.projectStatus)

  return [...recordIds].flatMap((recordId) => {
    const localRecord = localById.get(recordId)
    const remoteRecord = remoteById.get(recordId)
    const record = !localRecord
      ? remoteRecord
      : !remoteRecord || stamp(localRecord.updatedAt) >= stamp(remoteRecord.updatedAt)
        ? localRecord
        : remoteRecord
    if (!record) return []

    const other = record === localRecord ? remoteRecord : localRecord
    let next = record
    if (remoteRecord?.ownerId && remoteRecord.ownerId !== next.ownerId) {
      next = { ...next, ownerId: remoteRecord.ownerId }
    }
    if (other) {
      const versions = unionVersions(record.versions, other.versions)
      const invoices = unionInvoices(record.invoices, other.invoices)
      if (versions !== record.versions || invoices !== record.invoices) next = { ...next, versions, invoices }
    }
    const serverStatus = remoteProjectStatus.get(next.projectRecordId)
    if (serverStatus && serverStatus !== next.projectStatus) next = { ...next, projectStatus: serverStatus }
    return [next]
  })
}

export function applyDeletedEstimateTombstones<T extends { id: string }>(
  records: T[],
  tombstones: EstimateTombstone[]
): T[] {
  if (!tombstones.length) return records
  const deletedIds = new Set(tombstones.map((tombstone) => tombstone.clientDraftId).filter(Boolean))
  if (!deletedIds.size) return records
  const filtered = records.filter((record) => !deletedIds.has(record.id))
  return filtered.length === records.length ? records : filtered
}

export function mergeRecordsWithTombstones(
  local: SyncableRecord[],
  remote: SyncableRecord[],
  tombstones: EstimateTombstone[]
): SyncableRecord[] {
  return mergeRecords(
    applyDeletedEstimateTombstones(local, tombstones),
    applyDeletedEstimateTombstones(remote, tombstones)
  )
}

/** Union two revision lists by version id (falling back to version number), oldest first. */
function unionVersions(winner: unknown[], loser: unknown[]): unknown[] {
  if (!loser.length) return winner
  const key = (entry: unknown, index: number) => {
    if (entry && typeof entry === "object") {
      const candidate = entry as { id?: unknown; version?: unknown }
      if (typeof candidate.id === "string") return candidate.id
      if (typeof candidate.version === "number") return `v${candidate.version}`
    }
    return `i${index}`
  }
  const seen = new Set(winner.map(key))
  const extras = loser.filter((entry, index) => !seen.has(key(entry, index)))
  return extras.length ? [...winner, ...extras] : winner
}

function syncableInvoices(value: unknown): SyncableInvoiceRecord[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return []
    const candidate = item as Partial<SyncableInvoiceRecord>
    if (typeof candidate.id !== "string" || !candidate.id) return []
    const lines = candidate.lines && typeof candidate.lines === "object" && !Array.isArray(candidate.lines)
      ? Object.fromEntries(Object.entries(candidate.lines).filter((entry): entry is [string, number] =>
        typeof entry[1] === "number" && Number.isFinite(entry[1])
      ))
      : {}
    return [{
      id: candidate.id,
      number: typeof candidate.number === "string" ? candidate.number : "",
      date: typeof candidate.date === "string" ? candidate.date : "",
      providedFor: typeof candidate.providedFor === "string" ? candidate.providedFor : "",
      customerAddress: typeof candidate.customerAddress === "string" ? candidate.customerAddress.slice(0, 800) : "",
      projectIdLabel: typeof candidate.projectIdLabel === "string" ? candidate.projectIdLabel : "",
      note: typeof candidate.note === "string" ? candidate.note.slice(0, 400) : "",
      clientPoNumber: typeof candidate.clientPoNumber === "string" ? candidate.clientPoNumber : undefined,
      lines,
      createdAt: typeof candidate.createdAt === "string" ? candidate.createdAt : "",
      updatedAt: typeof candidate.updatedAt === "string" ? candidate.updatedAt : "",
    }]
  })
}

function unionInvoices(winner: SyncableInvoiceRecord[], loser: SyncableInvoiceRecord[]) {
  if (!loser.length) return winner
  const stamp = (value: string) => {
    const parsed = Date.parse(value)
    return Number.isFinite(parsed) ? parsed : 0
  }
  const byId = new Map(winner.map((invoice) => [invoice.id, invoice]))
  let changed = false
  for (const invoice of loser) {
    const existing = byId.get(invoice.id)
    if (!existing || stamp(invoice.updatedAt) > stamp(existing.updatedAt)) {
      byId.set(invoice.id, invoice)
      changed = true
    }
  }
  if (!changed) return winner
  return [...byId.values()].sort((left, right) => stamp(left.createdAt) - stamp(right.createdAt))
}
