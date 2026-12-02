"use client"

import * as React from "react"
import { Archive, Copy, Plus, RefreshCw, Search, Trash2, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { ResetDemoButton } from "@/components/workspace/reset-demo-button"
import { Input } from "@/components/ui/input"
import {
  customerName,
  estimateRecipientLabel,
  estimateTotalsForDraft,
  formatShortDateTime,
  money,
  priceBookForId,
  priceBookForMarket,
  projectDisplayStatus,
  safeMarket,
  useStableEvent,
  type EstimateRecord,
  type EstimateStatus,
  type PricingOptions,
  type ProjectDisplayStatus,
  type ProjectSummary,
  type WorkspaceDraft,
} from "@/components/workspace/workspace-foundation"
import { formatDateRange } from "@/lib/dates"
import { type Currency, type PriceBook } from "@/lib/estimate-totals"
import { VersionHistoryPanel } from "@/components/workspace/revision-history-view"
import {
  PROJECT_DELETE_OWNER_ERROR,
  PROJECT_STATUS_OWNER_ERROR,
  canManageProjectStatus,
} from "@/lib/estimate-sync-mapping"
import type { ProjectStatus } from "@/lib/project-options"
import { cn } from "@/lib/utils"
import { displayRateCardLabel } from "@/lib/rate-card-label"
import type { ProjectDeletionRequest } from "@/lib/project-deletion-ui"

type ProjectOptionDisplay = {
  priceBook: PriceBook
  eventTotal: number
  totalLabel: string
  currency: Currency
  searchText: string
}

export function ProjectsIndexView({
  records,
  projects,
  currentUserId,
  activeEstimateId,
  customers,
  priceBooks,
  onOpen,
  onNewProject,
  onNewOption,
  onDuplicateOption,
  onDuplicateProject,
  onArchiveProject,
  onRestoreProject,
  pendingDeletionByProject,
  deletionApiAvailable,
  onRequestDeletion,
  onCancelDeletion,
  onDeleteOption,
  onCompareVersion,
  onRestoreVersion,
}: {
  records: EstimateRecord[]
  projects: ProjectSummary[]
  currentUserId: string | null
  activeEstimateId: string | null
  customers: Array<{ id: string; name: string }>
  priceBooks: PriceBook[]
  onOpen: (recordId: string) => void
  onNewProject: () => void
  onNewOption: (projectRecordId: string) => void
  onDuplicateOption: (recordId: string) => void
  onDuplicateProject: (projectRecordId: string) => void
  onArchiveProject: (projectRecordId: string) => void
  onRestoreProject: (projectRecordId: string) => void
  pendingDeletionByProject: Map<string, ProjectDeletionRequest>
  deletionApiAvailable: boolean
  onRequestDeletion: (projectRecordId: string) => Promise<void>
  onCancelDeletion: (requestId: string) => Promise<void>
  onDeleteOption: (recordId: string) => void
  onCompareVersion: (recordId: string, versionId: string) => void
  onRestoreVersion: (recordId: string, versionId: string) => void
}) {
  const [query, setQuery] = React.useState("")
  const [statusFilter, setStatusFilter] = React.useState<ProjectStatus>("active")
  const [versionRecordId, setVersionRecordId] = React.useState<string | null>(activeEstimateId)
  const [requestProjectId, setRequestProjectId] = React.useState<string | null>(null)
  const [requestError, setRequestError] = React.useState<string | null>(null)
  const [requestSubmitting, setRequestSubmitting] = React.useState(false)
  const handleOpen = useStableEvent(onOpen)
  const handleNewOption = useStableEvent(onNewOption)
  const handleDuplicateOption = useStableEvent(onDuplicateOption)
  const handleDuplicateProject = useStableEvent(onDuplicateProject)
  const handleArchiveProject = useStableEvent(onArchiveProject)
  const handleRestoreProject = useStableEvent(onRestoreProject)
  const handleRequestDeletion = useStableEvent(onRequestDeletion)
  const handleCancelDeletion = useStableEvent(onCancelDeletion)
  const handleDeleteOption = useStableEvent(onDeleteOption)
  const handleCompareVersion = useStableEvent(onCompareVersion)
  const handleRestoreVersion = useStableEvent(onRestoreVersion)
  const normalizedQuery = query.trim().toLowerCase()
  const pricingOptions = React.useMemo<PricingOptions>(() => ({ customers, priceBooks }), [customers, priceBooks])
  const displayPriceBook = React.useCallback(
    (draft: WorkspaceDraft) => priceBookForMarket(draft.priceBookSnapshot ?? priceBookForId(draft.priceBookId, pricingOptions), safeMarket(draft.market)),
    [pricingOptions]
  )
  const optionDisplayById = React.useMemo(() => {
    const displays = new Map<string, ProjectOptionDisplay>()

    for (const record of records) {
      const optionPriceBook = displayPriceBook(record.draft)
      const totals = estimateTotalsForDraft(record.draft, pricingOptions)
      displays.set(record.id, {
        priceBook: optionPriceBook,
        eventTotal: totals.eventTotal,
        totalLabel: money(totals.eventTotal, optionPriceBook.currency),
        currency: optionPriceBook.currency,
        searchText: [
          record.optionName,
          record.draft.estimateProvidedFor,
          record.draft.status,
          optionPriceBook.label,
          optionPriceBook.currency,
        ].join(" ").toLowerCase(),
      })
    }

    return displays
  }, [displayPriceBook, pricingOptions, records])
  const filteredProjects = React.useMemo(() => projects.filter((project) => {
    if (project.status !== statusFilter) return false
    if (!normalizedQuery) return true
    const draft = project.draft
    const projectSearchText = [
      draft.projectId,
      draft.projectName,
      draft.projectLocation,
      customerName(draft.customerId, pricingOptions),
      safeMarket(draft.market),
      project.owner,
      project.status,
      ...project.options.map((option) => optionDisplayById.get(option.id)?.searchText ?? ""),
    ].join(" ").toLowerCase()

    return projectSearchText.includes(normalizedQuery)
  }), [normalizedQuery, optionDisplayById, pricingOptions, projects, statusFilter])
  const requestProject = projects.find((project) => project.id === requestProjectId) ?? null

  async function submitDeletionRequest() {
    if (!requestProject) return
    setRequestSubmitting(true)
    setRequestError(null)
    try {
      await handleRequestDeletion(requestProject.id)
      setRequestProjectId(null)
    } catch (error) {
      setRequestError(error instanceof Error ? error.message : "Could not submit the deletion request.")
    } finally {
      setRequestSubmitting(false)
    }
  }
  const visibleOptions = React.useMemo(() => filteredProjects.flatMap((project) => project.options), [filteredProjects])
  const selectedVersionRecord = React.useMemo(() =>
    records.find((record) => record.id === versionRecordId)
      ?? visibleOptions.find((record) => record.id === activeEstimateId)
      ?? visibleOptions[0]
      ?? null,
  [activeEstimateId, records, versionRecordId, visibleOptions])
  const projectMetrics = React.useMemo(() => {
    let versionCount = 0
    let reviewCount = 0
    let totalEstimateValue = 0
    const currencies = new Set<Currency>()

    for (const record of visibleOptions) {
      const display = optionDisplayById.get(record.id)
      versionCount += record.versions.length
      if (record.draft.status === "review") reviewCount += 1
      if (display) {
        totalEstimateValue += display.eventTotal
        currencies.add(display.currency)
      }
    }

    return { versionCount, reviewCount, totalEstimateValue, currencies }
  }, [optionDisplayById, visibleOptions])
  const currencies = projectMetrics.currencies
  const filteredValueLabel = currencies.size === 1
    ? money(projectMetrics.totalEstimateValue, [...currencies][0])
    : visibleOptions.length
      ? "Mixed currencies"
      : money(0)

  return (
    <section className="flex min-h-screen flex-col">
      <header className="border-b border-[#ececef] bg-white px-[22px] py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] text-[#a1a1aa]">Projects</div>
            <h1 className="text-lg font-bold text-[#18181b]">Project workspace</h1>
            <div className="mt-1 max-w-3xl text-xs text-[#71717a]">
              Projects hold client scenarios as options; each option has its own saved revision history and pricing snapshot.
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ResetDemoButton />
            <Button size="sm" onClick={onNewProject}>
              <Plus data-icon="inline-start" />
              New project
            </Button>
          </div>
        </div>
      </header>

      <div className="min-w-0 flex-1 px-[22px] py-[18px]">
        <div className="mb-4 grid gap-2 lg:grid-cols-4">
          <EstimateIndexMetric label="Projects" value={String(filteredProjects.length)} />
          <EstimateIndexMetric label="Options" value={String(visibleOptions.length)} />
          <EstimateIndexMetric label="Saved revisions" value={String(projectMetrics.versionCount)} />
          <EstimateIndexMetric label="Filtered value" value={filteredValueLabel} strong />
        </div>

        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-bold">Projects and options</div>
            <div className="mt-0.5 text-xs text-[#71717a]">{projectMetrics.reviewCount} option{projectMetrics.reviewCount === 1 ? "" : "s"} currently in review.</div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-[#d4d4d8] bg-white p-0.5">
              {(["active", "archived"] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-xs font-semibold capitalize",
                    statusFilter === status ? "bg-[#18181b] text-white" : "text-[#71717a] hover:bg-[#f4f4f5]"
                  )}
                >
                  {status === "active" ? "Open" : "Archived"}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-[#a1a1aa]" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search project, option, customer..."
                className="h-9 w-[300px] pl-8 text-xs"
              />
            </div>
          </div>
        </div>

        <div className="grid gap-4 min-[1440px]:grid-cols-[minmax(0,1fr)_minmax(320px,340px)]">
          <div className="min-w-0 space-y-3">
            {filteredProjects.map((project) => {
              return (
                <ProjectCard
                  key={project.id}
                  project={project}
                  currentUserId={currentUserId}
                  pricingOptions={pricingOptions}
                  optionDisplayById={optionDisplayById}
                  activeEstimateId={activeEstimateId}
                  selectedRecordId={selectedVersionRecord?.id ?? null}
                  onSelect={setVersionRecordId}
                  onOpen={handleOpen}
                  onNewOption={handleNewOption}
                  onDuplicateOption={handleDuplicateOption}
                  onDuplicateProject={handleDuplicateProject}
                  onArchiveProject={handleArchiveProject}
                  onRestoreProject={handleRestoreProject}
                  pendingDeletion={pendingDeletionByProject.get(project.draft.projectId.trim()) ?? null}
                  deletionApiAvailable={deletionApiAvailable}
                  onRequestDeletion={() => {
                    setRequestProjectId(project.id)
                    setRequestError(null)
                  }}
                  onCancelDeletion={handleCancelDeletion}
                  onDeleteOption={handleDeleteOption}
                />
              )
            })}
            {!filteredProjects.length && (
              <div className="rounded-[10px] border border-[#d4d4d8] bg-white px-4 py-10 text-center text-xs text-[#71717a]">
                {normalizedQuery
                  ? `No ${statusFilter === "active" ? "open" : "archived"} projects match this search.`
                  : `No ${statusFilter === "active" ? "open" : "archived"} projects yet.`}
              </div>
            )}
          </div>

          <div className="min-w-0 space-y-4">
            <VersionHistoryPanel
              record={selectedVersionRecord}
              pricingOptions={pricingOptions}
              onCompare={handleCompareVersion}
              onRestore={handleRestoreVersion}
            />
          </div>
        </div>
      </div>
      {requestProject ? (
        <DeletionRequestDialog
          project={requestProject}
          error={requestError}
          submitting={requestSubmitting}
          onSubmit={() => { void submitDeletionRequest() }}
          onClose={() => {
            if (!requestSubmitting) {
              setRequestProjectId(null)
              setRequestError(null)
            }
          }}
        />
      ) : null}
    </section>
  )
}

function projectHasOption(project: ProjectSummary, recordId: string | null) {
  return Boolean(recordId && project.options.some((record) => record.id === recordId))
}

const ProjectCard = React.memo(function ProjectCard({
  project,
  currentUserId,
  pricingOptions,
  optionDisplayById,
  activeEstimateId,
  selectedRecordId,
  onSelect,
  onOpen,
  onNewOption,
  onDuplicateOption,
  onDuplicateProject,
  onArchiveProject,
  onRestoreProject,
  pendingDeletion,
  deletionApiAvailable,
  onRequestDeletion,
  onCancelDeletion,
  onDeleteOption,
}: {
  project: ProjectSummary
  currentUserId: string | null
  pricingOptions: PricingOptions
  optionDisplayById: Map<string, ProjectOptionDisplay>
  activeEstimateId: string | null
  selectedRecordId: string | null
  onSelect: (recordId: string) => void
  onOpen: (recordId: string) => void
  onNewOption: (projectRecordId: string) => void
  onDuplicateOption: (recordId: string) => void
  onDuplicateProject: (projectRecordId: string) => void
  onArchiveProject: (projectRecordId: string) => void
  onRestoreProject: (projectRecordId: string) => void
  pendingDeletion: ProjectDeletionRequest | null
  deletionApiAvailable: boolean
  onRequestDeletion: () => void
  onCancelDeletion: (requestId: string) => Promise<void>
  onDeleteOption: (recordId: string) => void
}) {
  const draft = project.draft
  const canChangeStatus = canManageProjectStatus(project.ownerId, currentUserId)
  const hasProjectId = Boolean(draft.projectId.trim())
  const canRequestDeletion = canChangeStatus && deletionApiAvailable && hasProjectId && !pendingDeletion

  return (
    <div className="overflow-hidden rounded-[10px] border border-[#d4d4d8] bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#f4f4f6] bg-[#fafafa] px-4 py-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="text-sm font-extrabold text-[#18181b]">{draft.projectId || "New project"}</div>
            <ProjectStatusPill status={projectDisplayStatus(project.status, draft)} />
            {pendingDeletion ? (
              <span className="inline-flex items-center rounded-full border border-[#fed7aa] bg-[#fff7ed] px-2 py-0.5 text-[10px] font-bold uppercase text-[#c2410c]">
                Deletion pending
              </span>
            ) : null}
          </div>
          <div className="mt-0.5 text-xs font-semibold text-[#3f3f46]">{draft.projectName || "Untitled project"}</div>
          <div className="mt-1 text-[11px] text-[#71717a]">
            {customerName(draft.customerId, pricingOptions)} - {safeMarket(draft.market)} - {formatDateRange(draft.startDate, draft.endDate)}
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-1.5">
          {!canChangeStatus ? (
            <span className="self-center text-[10px] font-semibold text-[#a1a1aa]">Owner only</span>
          ) : null}
          <Button size="xs" variant="outline" onClick={() => onNewOption(project.id)} disabled={project.status === "archived"}>
            <Plus data-icon="inline-start" />
            New option
          </Button>
          <Button size="xs" variant="outline" onClick={() => onDuplicateProject(project.id)}>
            <Copy data-icon="inline-start" />
            Duplicate project
          </Button>
          {project.status === "archived" ? (
            <Button
              size="xs"
              variant="outline"
              onClick={() => onRestoreProject(project.id)}
              disabled={!canChangeStatus}
              title={!canChangeStatus ? PROJECT_STATUS_OWNER_ERROR : undefined}
            >
              <RefreshCw data-icon="inline-start" />
              Restore
            </Button>
          ) : (
            <Button
              size="xs"
              variant="ghost"
              onClick={() => onArchiveProject(project.id)}
              disabled={!canChangeStatus}
              title={!canChangeStatus ? PROJECT_STATUS_OWNER_ERROR : undefined}
            >
              <Archive data-icon="inline-start" />
              Archive
            </Button>
          )}
          {pendingDeletion ? (
            <Button
              size="xs"
              variant="outline"
              className="text-[#c2410c]"
              onClick={() => { void onCancelDeletion(pendingDeletion.id) }}
              disabled={!canChangeStatus}
              title={!canChangeStatus ? PROJECT_DELETE_OWNER_ERROR : "Cancel the pending deletion request"}
            >
              <X data-icon="inline-start" />
              Cancel request
            </Button>
          ) : (
            <Button
              size="xs"
              variant="ghost"
              className="text-[#b91c1c] hover:bg-[#fef2f2] hover:text-[#991b1b]"
              onClick={onRequestDeletion}
              disabled={!canRequestDeletion}
              title={!canChangeStatus
                ? PROJECT_DELETE_OWNER_ERROR
                : !deletionApiAvailable
                  ? "Recoverable deletion is unavailable until Supabase is configured and migrated"
                  : !hasProjectId
                    ? "Add a Project ID before requesting deletion"
                  : `Request deletion for ${project.options.length} option${project.options.length === 1 ? "" : "s"}`}
            >
              <Trash2 data-icon="inline-start" />
              Request deletion
            </Button>
          )}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-separate min-[1280px]:min-w-[780px] border-spacing-0 text-xs">
          <thead>
            <tr className="bg-white text-[9px] uppercase tracking-[0.4px] text-[#71717a]">
              <th className="w-[200px] min-w-[180px] border-b border-[#e4e4e7] px-3 py-2 text-left font-semibold">Option</th>
              <th className="border-b border-[#e4e4e7] px-3 py-2 text-left font-semibold">Rate card</th>
              <th className="border-b border-[#e4e4e7] px-3 py-2 text-left font-semibold">Status</th>
              <th className="border-b border-[#e4e4e7] px-3 py-2 text-right font-semibold">Total</th>
              <th className="border-b border-[#e4e4e7] px-3 py-2 text-left font-semibold">Revisions</th>
              <th className="hidden border-b border-[#e4e4e7] px-3 py-2 text-left font-semibold min-[1280px]:table-cell">Updated</th>
              <th className="sticky right-0 border-b border-[#e4e4e7] bg-white px-3 py-2 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {project.options.map((record) => {
              const optionDisplay = optionDisplayById.get(record.id)
              if (!optionDisplay) return null
              return (
                <ProjectOptionRow
                  key={record.id}
                  record={record}
                  display={optionDisplay}
                  activeEstimateId={activeEstimateId}
                  selected={selectedRecordId === record.id}
                  onSelect={onSelect}
                  onOpen={onOpen}
                  onDuplicate={onDuplicateOption}
                  onDelete={onDeleteOption}
                />
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="px-4 py-2 text-[11px] font-semibold text-[#71717a]">
        <span>{project.options.length} option{project.options.length === 1 ? "" : "s"}</span>
      </div>
    </div>
  )
}, (previous, next) => {
  if (
    previous.project !== next.project ||
    previous.currentUserId !== next.currentUserId ||
    previous.pricingOptions !== next.pricingOptions ||
    previous.optionDisplayById !== next.optionDisplayById ||
    previous.activeEstimateId !== next.activeEstimateId ||
    previous.onSelect !== next.onSelect ||
    previous.onOpen !== next.onOpen ||
    previous.onNewOption !== next.onNewOption ||
    previous.onDuplicateOption !== next.onDuplicateOption ||
    previous.onDuplicateProject !== next.onDuplicateProject ||
    previous.onArchiveProject !== next.onArchiveProject ||
    previous.onRestoreProject !== next.onRestoreProject ||
    previous.pendingDeletion !== next.pendingDeletion ||
    previous.deletionApiAvailable !== next.deletionApiAvailable ||
    previous.onRequestDeletion !== next.onRequestDeletion ||
    previous.onCancelDeletion !== next.onCancelDeletion ||
    previous.onDeleteOption !== next.onDeleteOption
  ) {
    return false
  }

  if (previous.selectedRecordId === next.selectedRecordId) return true

  return !projectHasOption(next.project, previous.selectedRecordId) && !projectHasOption(next.project, next.selectedRecordId)
})

const ProjectOptionRow = React.memo(function ProjectOptionRow({
  record,
  display,
  activeEstimateId,
  selected,
  onSelect,
  onOpen,
  onDuplicate,
  onDelete,
}: {
  record: EstimateRecord
  display: ProjectOptionDisplay
  activeEstimateId: string | null
  selected: boolean
  onSelect: (recordId: string) => void
  onOpen: (recordId: string) => void
  onDuplicate: (recordId: string) => void
  onDelete: (recordId: string) => void
}) {
  const recipientLabel = estimateRecipientLabel(record.draft.estimateProvidedFor)

  return (
    <tr
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      onClick={() => onSelect(record.id)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault()
          onSelect(record.id)
        }
      }}
      className={cn(
        "group cursor-pointer transition-colors hover:bg-[#f8f8fb] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#6366f1]",
        selected && "bg-[#eef2ff]",
        record.id === activeEstimateId && !selected && "bg-[#fbfbff]"
      )}
    >
      <td className={cn("w-[200px] min-w-[180px] border-b border-[#f4f4f6] px-3 py-3", selected && "border-l-4 border-l-[#4f46e5] pl-2")}>
        <div className="font-bold text-[#18181b]">{record.optionName}</div>
        <div
          className="mt-0.5 max-w-[170px] truncate whitespace-nowrap text-[11px] text-[#71717a]"
          title={recipientLabel}
        >
          {recipientLabel}
        </div>
      </td>
      <td className="border-b border-[#f4f4f6] px-3 py-3">
        <div className="whitespace-nowrap font-semibold text-[#27272a]">{displayRateCardLabel(display.priceBook.label)}</div>
        <div className="mt-0.5 text-[11px] text-[#71717a]">{display.priceBook.currency}</div>
      </td>
      <td className="border-b border-[#f4f4f6] px-3 py-3">
        <EstimateStatusPill status={record.draft.status} locked={record.draft.snapshotLocked} />
      </td>
      <td className="border-b border-[#f4f4f6] px-3 py-3 text-right font-extrabold tabular-nums text-[#18181b]">
        {display.totalLabel}
      </td>
      <td className="border-b border-[#f4f4f6] px-3 py-3">
        {record.versions.length ? `${record.versions.length} saved` : "None"}
      </td>
      <td className="hidden border-b border-[#f4f4f6] whitespace-nowrap px-3 py-3 text-[11px] text-[#71717a] min-[1280px]:table-cell">
        {formatShortDateTime(record.updatedAt)}
      </td>
      <td
        className={cn(
          "sticky right-0 border-b border-[#f4f4f6] px-3 py-3 group-hover:bg-[#f8f8fb]",
          selected ? "bg-[#eef2ff]" : record.id === activeEstimateId ? "bg-[#fbfbff]" : "bg-white"
        )}
      >
        <div className="flex justify-end gap-1.5">
          <Button size="xs" variant="outline" onClick={(event) => { event.stopPropagation(); onOpen(record.id) }}>
            Open
          </Button>
          <Button size="xs" variant="ghost" onClick={(event) => { event.stopPropagation(); onDuplicate(record.id) }}>
            Duplicate
          </Button>
          <Button
            size="xs"
            variant="ghost"
            className="text-[#b91c1c] hover:bg-[#fef2f2] hover:text-[#991b1b]"
            onClick={(event) => { event.stopPropagation(); onDelete(record.id) }}
          >
            <Trash2 data-icon="inline-start" />
            Delete
          </Button>
        </div>
      </td>
    </tr>
  )
})

function EstimateIndexMetric({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("rounded-[10px] border border-[#e4e4e7] bg-white px-3 py-2.5", strong && "bg-[#18181b] text-white")}>
      <div className={cn("text-[9px] font-bold uppercase tracking-[0.4px] text-[#a1a1aa]", strong && "text-white/60")}>{label}</div>
      <div className="mt-1 text-lg font-extrabold tabular-nums">{value}</div>
    </div>
  )
}

function EstimateStatusPill({ status, locked }: { status: EstimateStatus; locked: boolean }) {
  const label = status === "sent" ? "Sent to client" : locked ? "Review locked" : "Draft"
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase",
        status === "sent"
          ? "border-[#bfdbfe] bg-[#eff6ff] text-[#1d4ed8]"
          : locked
            ? "border-[#bbf7d0] bg-[#f0fdf4] text-[#15803d]"
            : "border-[#fde68a] bg-[#fef9c3] text-[#a16207]"
      )}
    >
      {label}
    </span>
  )
}

function ProjectStatusPill({ status }: { status: ProjectDisplayStatus }) {
  const label = status === "upcoming" ? "Upcoming" : status === "archived" ? "Archived" : "Active"
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase",
        status === "archived"
          ? "border-[#e4e4e7] bg-[#fafafa] text-[#71717a]"
          : status === "upcoming"
            ? "border-[#bfdbfe] bg-[#eff6ff] text-[#1d4ed8]"
            : "border-[#bbf7d0] bg-[#f0fdf4] text-[#15803d]"
      )}
    >
      {label}
    </span>
  )
}

function DeletionRequestDialog({
  project,
  error,
  submitting,
  onSubmit,
  onClose,
}: {
  project: ProjectSummary
  error: string | null
  submitting: boolean
  onSubmit: () => void
  onClose: () => void
}) {
  const draft = project.draft
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4" role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="request-deletion-title"
        className="w-full max-w-lg rounded-xl border border-[#d4d4d8] bg-white p-5 shadow-xl dark:border-[#3f3f46] dark:bg-[#18181b]"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="request-deletion-title" className="text-base font-bold text-[#18181b] dark:text-[#f4f4f5]">Request project deletion</h2>
            <p className="mt-1 text-xs text-[#71717a]">the reviewer must approve this request. The project stays available while it is pending.</p>
          </div>
          <Button size="icon-xs" variant="ghost" onClick={onClose} disabled={submitting} aria-label="Close request deletion dialog">
            <X />
          </Button>
        </div>
        <div className="mt-4 grid gap-2 rounded-lg border border-[#e4e4e7] bg-[#fafafa] p-3 text-xs dark:border-[#3f3f46] dark:bg-[#27272a]">
          <div className="flex justify-between gap-4"><span className="text-[#71717a]">Project ID</span><strong>{draft.projectId || "No project ID"}</strong></div>
          <div className="flex justify-between gap-4"><span className="text-[#71717a]">Project</span><strong>{draft.projectName || "Untitled project"}</strong></div>
          <div className="flex justify-between gap-4"><span className="text-[#71717a]">Options</span><strong>{project.options.length}</strong></div>
        </div>
        {error ? <p role="alert" className="mt-2 text-xs font-semibold text-[#b91c1c]">{error}</p> : null}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={submitting}>Cancel</Button>
          <Button variant="destructive" onClick={onSubmit} disabled={submitting}>
            {submitting ? "Requesting..." : "Request deletion"}
          </Button>
        </div>
      </div>
    </div>
  )
}
