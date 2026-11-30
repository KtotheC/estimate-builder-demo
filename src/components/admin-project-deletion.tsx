"use client"

import * as React from "react"
import { Archive, Check, RefreshCw, RotateCcw, ShieldAlert, Trash2, X } from "lucide-react"

import { useAuth } from "@/components/auth"
import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { getBrowserSupabaseClient } from "@/lib/supabase/browser"
import {
  canPurgeProjectBackup,
  createProjectDeletionApi,
  isProjectDeletionReviewerEmail,
  projectDeletionUnavailableMessage,
  type DeletedProjectBackup,
  type ProjectDeletionApi,
  type ProjectDeletionRequest,
} from "@/lib/project-deletion-ui"
import { cn } from "@/lib/utils"

type DeletionTab = "pending" | "recycle"

export function AdminProjectDeletionPage() {
  const { state, role } = useAuth()
  const isReviewer = role === "admin" && isProjectDeletionReviewerEmail(
    state.status === "signed-in" ? state.session.user.email : null
  )
  const client = React.useMemo(() => getBrowserSupabaseClient(), [])
  const api = React.useMemo(() => client ? createProjectDeletionApi(client) : null, [client])
  const [tab, setTab] = React.useState<DeletionTab>("pending")
  const [requests, setRequests] = React.useState<ProjectDeletionRequest[]>([])
  const [backups, setBackups] = React.useState<DeletedProjectBackup[]>([])
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [actionError, setActionError] = React.useState<string | null>(null)
  const [busyId, setBusyId] = React.useState<string | null>(null)

  const reload = React.useCallback(async () => {
    setLoading(true)
    setError(null)
    if (!isReviewer) {
      setLoading(false)
      setRequests([])
      setBackups([])
      return
    }
    if (!api) {
      setLoading(false)
      setError(projectDeletionUnavailableMessage(client))
      return
    }
    try {
      const [nextRequests, nextBackups] = await Promise.all([api.listRequests("all"), api.listBackups()])
      setRequests(nextRequests)
      setBackups(nextBackups)
    } catch (cause) {
      setError(errorMessage(cause, "Could not load project deletion records."))
    } finally {
      setLoading(false)
    }
  }, [api, client, isReviewer])

  React.useEffect(() => {
    queueMicrotask(() => { void reload() })
  }, [reload])

  async function runAction(id: string, action: (api: ProjectDeletionApi) => Promise<string>) {
    if (!api) {
      setActionError(projectDeletionUnavailableMessage(client))
      return
    }
    setBusyId(id)
    setActionError(null)
    try {
      await action(api)
      await reload()
    } catch (cause) {
      setActionError(errorMessage(cause, "The project deletion action could not be completed."))
    } finally {
      setBusyId(null)
    }
  }

  function approve(request: ProjectDeletionRequest) {
    if (!window.confirm(`Approve deletion of project ${request.clientProjectId}?\n\nThe project and its estimates will move to the recycle bin.`)) return
    void runAction(request.id, (deletionApi) => deletionApi.approve(request.id))
  }

  function reject(request: ProjectDeletionRequest) {
    const note = window.prompt(`Reject deletion request for ${request.clientProjectId}. Add a reviewer note:`)
    if (note === null || !note.trim()) return
    void runAction(request.id, async (deletionApi) => {
      const outcome = await deletionApi.reject(request.id, note.trim())
      if (outcome !== "rejected") {
        throw new Error(outcome === "absent" ? "The deletion request no longer exists." : "The deletion request is no longer pending.")
      }
      return outcome
    })
  }

  function restore(backup: DeletedProjectBackup) {
    if (!window.confirm(`Restore project ${backup.clientProjectId}?\n\nThe original project and estimates will return to the owner's workspace.`)) return
    void runAction(backup.id, async (deletionApi) => {
      const outcome = await deletionApi.restore(backup.id)
      if (outcome === "conflict") {
        throw new Error("This project cannot be restored because a live project or estimate now uses one of its original IDs.")
      }
      if (outcome !== "restored") {
        throw new Error("The project is no longer eligible to be restored.")
      }
      return outcome
    })
  }

  function purge(backup: DeletedProjectBackup) {
    if (!canPurgeProjectBackup(backup.purgeAfter)) return
    const confirmation = window.prompt(`Permanently purge project ${backup.clientProjectId}? This removes the recovery payload and cannot be undone.\n\nType the project ID to confirm:`)
    if (confirmation?.trim() !== backup.clientProjectId) return
    void runAction(backup.id, async (deletionApi) => {
      const outcome = await deletionApi.purge(backup.id)
      if (outcome !== "purged") {
        throw new Error(outcome === "absent" ? "The recovery record no longer exists." : "The project is not eligible for permanent purge.")
      }
      return outcome
    })
  }

  if (!isReviewer) {
    return (
      <PageShell>
        <EmptyState
          icon={<ShieldAlert />}
          title={client ? "Reviewer access required" : "Supabase unavailable"}
          description={client ? "Only the reviewer@example.com admin profile can review, delete, or restore projects." : projectDeletionUnavailableMessage(client)}
        />
      </PageShell>
    )
  }

  return (
    <PageShell action={
      <Button variant="outline" size="sm" onClick={() => { void reload() }} disabled={loading}>
        <RefreshCw data-icon="inline-start" className={cn(loading && "animate-spin")} />
        Refresh
      </Button>
    }>
      <div className="mb-4 max-w-3xl">
        <div className="text-[10px] font-bold uppercase tracking-[1.5px] text-[#a1a1aa]">Reviewer approval</div>
        <h1 className="mt-1 text-xl font-bold text-[#18181b] dark:text-[#f4f4f5]">Project deletion</h1>
        <p className="mt-1 text-sm text-[#71717a]">Review owner requests and recover projects during the 90-day retention window.</p>
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {actionError ? <Notice tone="error">{actionError}</Notice> : null}
      <div className="mb-3 flex gap-1 rounded-lg border border-[#e4e4e7] bg-white p-1 dark:border-[#3f3f46] dark:bg-[#18181b]" role="tablist" aria-label="Project deletion views">
        {([
          ["pending", `Pending requests (${requests.length})`],
          ["recycle", `Recycle bin (${backups.length})`],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={cn(
              "rounded-md px-3 py-1.5 text-xs font-semibold transition",
              tab === value ? "bg-[#18181b] text-white dark:bg-white dark:text-[#18181b]" : "text-[#71717a] hover:bg-[#f4f4f5] dark:hover:bg-[#27272a]"
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {loading ? (
        <div className="rounded-lg border border-[#e4e4e7] bg-white p-8 text-center text-sm text-[#71717a] dark:border-[#3f3f46] dark:bg-[#18181b]">Loading deletion records...</div>
      ) : tab === "pending" ? (
        <PendingRequests rows={requests} busyId={busyId} onApprove={approve} onReject={reject} />
      ) : (
        <RecycleBin rows={backups} busyId={busyId} onRestore={restore} onPurge={purge} />
      )}
    </PageShell>
  )
}

function PendingRequests({ rows, busyId, onApprove, onReject }: {
  rows: ProjectDeletionRequest[]
  busyId: string | null
  onApprove: (request: ProjectDeletionRequest) => void
  onReject: (request: ProjectDeletionRequest) => void
}) {
  if (!rows.length) return <EmptyState icon={<Check />} title="No pending requests" description="New owner deletion requests will appear here for review." />
  return (
    <DataTable title="Pending requests" description="Approval removes the project from the owner's workspace and stores its recovery snapshot.">
      <TableHeader><TableRow><TableHead>Project</TableHead><TableHead>Owner</TableHead><TableHead>Requested</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id}>
            <TableCell><ProjectLabel code={row.clientProjectId} name={row.projectName} customer={row.customerName} /></TableCell>
            <TableCell><PersonLabel name={row.ownerName} email={row.ownerEmail} /></TableCell>
            <TableCell className="text-xs text-[#71717a]">{formatDate(row.requestedAt)}</TableCell>
            <TableCell><div className="flex justify-end gap-1.5"><Button size="xs" variant="outline" disabled={busyId === row.id} onClick={() => onReject(row)}><X data-icon="inline-start" />Reject</Button><Button size="xs" disabled={busyId === row.id} onClick={() => onApprove(row)}><Check data-icon="inline-start" />Approve</Button></div></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </DataTable>
  )
}

function RecycleBin({ rows, busyId, onRestore, onPurge }: {
  rows: DeletedProjectBackup[]
  busyId: string | null
  onRestore: (backup: DeletedProjectBackup) => void
  onPurge: (backup: DeletedProjectBackup) => void
}) {
  if (!rows.length) return <EmptyState icon={<Archive />} title="Recycle bin is empty" description="Approved deletions will remain recoverable here until they are restored or purged." />
  return (
    <DataTable title="Recycle bin" description="Recovery payloads are retained for 90 days. Purge is unavailable until the retention date.">
      <TableHeader><TableRow><TableHead>Project</TableHead><TableHead>Owner</TableHead><TableHead>Deleted</TableHead><TableHead>Retention</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
      <TableBody>
        {rows.map((row) => {
          const purgeReady = canPurgeProjectBackup(row.purgeAfter)
          return <TableRow key={row.id}>
            <TableCell><ProjectLabel code={row.clientProjectId} name={row.projectName} customer={row.customerName} /></TableCell>
            <TableCell><PersonLabel name={row.ownerName} email={row.ownerEmail} /></TableCell>
            <TableCell className="text-xs text-[#71717a]">{formatDate(row.deletedAt)}</TableCell>
            <TableCell className="text-xs text-[#71717a]">{purgeReady ? "Eligible to purge" : `Until ${formatDate(row.purgeAfter)}`}</TableCell>
            <TableCell><div className="flex justify-end gap-1.5"><Button size="xs" variant="outline" disabled={busyId === row.id} onClick={() => onRestore(row)}><RotateCcw data-icon="inline-start" />Restore</Button><Button size="xs" variant="destructive" disabled={!purgeReady || busyId === row.id} title={purgeReady ? "Permanently remove recovery payload" : "Purge is disabled during the retention period"} onClick={() => onPurge(row)}><Trash2 data-icon="inline-start" />Purge</Button></div></TableCell>
          </TableRow>
        })}
      </TableBody>
    </DataTable>
  )
}

function PageShell({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return <section className="min-h-full px-5 py-5 lg:px-7 lg:py-6"><div className="flex items-start justify-between gap-4"><div className="min-w-0 flex-1">{children}</div>{action ? <div className="shrink-0">{action}</div> : null}</div></section>
}

function DataTable({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return <div className="w-full rounded-lg border border-[#e4e4e7] bg-white dark:border-[#3f3f46] dark:bg-[#18181b]"><div className="border-b border-[#ececef] px-4 py-3 dark:border-[#3f3f46]"><h2 className="text-sm font-bold text-[#18181b] dark:text-[#f4f4f5]">{title}</h2><p className="mt-0.5 text-xs text-[#71717a]">{description}</p></div><Table>{children}</Table></div>
}

function EmptyState({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }) {
  return <div className="w-full rounded-lg border border-dashed border-[#d4d4d8] bg-white p-10 text-center dark:border-[#3f3f46] dark:bg-[#18181b]"><div className="mx-auto flex size-8 items-center justify-center rounded-full bg-[#f4f4f5] text-[#71717a] dark:bg-[#27272a]">{icon}</div><h2 className="mt-3 text-sm font-bold text-[#18181b] dark:text-[#f4f4f5]">{title}</h2><p className="mt-1 text-xs text-[#71717a]">{description}</p></div>
}

function Notice({ children }: { children: React.ReactNode; tone?: "error" }) {
  return <div role="alert" className="mb-3 w-full rounded-lg border border-[#fecaca] bg-[#fef2f2] px-3 py-2 text-xs font-medium text-[#b91c1c] dark:border-[#7f1d1d] dark:bg-[#450a0a] dark:text-[#fecaca]">{children}</div>
}

function ProjectLabel({ code, name, customer }: { code: string; name: string; customer: string }) {
  return <div><div className="font-semibold text-[#18181b] dark:text-[#f4f4f5]">{code}</div><div className="text-xs text-[#52525b] dark:text-[#d4d4d8]">{name}</div><div className="text-[11px] text-[#71717a]">{customer}</div></div>
}

function PersonLabel({ name, email }: { name: string; email: string }) {
  return <div><div className="text-xs font-semibold text-[#3f3f46] dark:text-[#e4e4e7]">{name}</div><div className="text-[11px] text-[#71717a]">{email || "No email"}</div></div>
}

function formatDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? "Unknown" : new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(date)
}

function errorMessage(cause: unknown, fallback: string) {
  return cause instanceof Error && cause.message ? cause.message : fallback
}
