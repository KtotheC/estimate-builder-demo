"use client"

import * as React from "react"
import { Eye, RefreshCw, Search } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { AdminEstimateOverview } from "@/lib/admin-estimate-overview"
import { getBrowserSupabaseClient } from "@/lib/supabase/browser"
import { listAdminEstimateOverview } from "@/lib/supabase/estimates"
import { cn } from "@/lib/utils"

type StatusFilter = "all" | "draft" | "review" | "sent"

const statusFilters: Array<{ value: StatusFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "draft", label: "Draft" },
  { value: "review", label: "In review" },
  { value: "sent", label: "Sent" },
]

export function AdminEstimateOverviewPage({
  fallbackRows = [],
  onOpen,
}: {
  fallbackRows?: AdminEstimateOverview[]
  onOpen: (estimate: AdminEstimateOverview) => void
}) {
  const client = React.useMemo(() => getBrowserSupabaseClient(), [])
  const [rows, setRows] = React.useState<AdminEstimateOverview[]>([])
  const [query, setQuery] = React.useState("")
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>("all")
  const [yearFilter, setYearFilter] = React.useState("all")
  const [pmFilter, setPmFilter] = React.useState("all")
  const [loading, setLoading] = React.useState(Boolean(client))
  const [error, setError] = React.useState<string | null>(null)

  const load = React.useCallback(async () => {
    if (!client) return

    try {
      setLoading(true)
      const nextRows = await listAdminEstimateOverview(client)
      setRows(nextRows)
      setError(null)
    } catch (loadError) {
      setError(errorMessage(loadError))
    } finally {
      setLoading(false)
    }
  }, [client])

  React.useEffect(() => {
    if (!client) return
    let active = true

    listAdminEstimateOverview(client)
      .then((nextRows) => {
        if (!active) return
        setRows(nextRows)
        setError(null)
      })
      .catch((loadError) => {
        if (!active) return
        setError(errorMessage(loadError))
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [client])

  const sourceRows = client ? rows : fallbackRows
  const visibleError = client ? error : fallbackRows.length ? null : "Supabase is not configured for this build."
  const normalizedQuery = query.trim().toLowerCase()
  const yearOptions = React.useMemo(() => {
    const years = new Set(sourceRows.map(estimateYear).filter(Boolean))
    return [...years].sort((left, right) => right.localeCompare(left))
  }, [sourceRows])
  const pmOptions = React.useMemo(() => {
    const owners = new Map<string, string>()
    sourceRows.forEach((row) => {
      const key = row.ownerId || row.ownerEmail || row.ownerName
      if (!key) return
      owners.set(key, row.ownerName || row.ownerEmail || "Unknown PM")
    })
    return [...owners.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((left, right) => left.name.localeCompare(right.name))
  }, [sourceRows])
  const filteredRows = React.useMemo(() => sourceRows.filter((row) => {
    if (statusFilter !== "all" && row.status !== statusFilter) return false
    if (yearFilter !== "all" && estimateYear(row) !== yearFilter) return false
    if (pmFilter !== "all" && (row.ownerId || row.ownerEmail || row.ownerName) !== pmFilter) return false
    if (!normalizedQuery) return true
    return [
      row.ownerName,
      row.ownerEmail,
      row.customerName,
      row.projectCode,
      row.projectName,
      row.optionName,
      row.status,
      estimateYear(row),
    ].join(" ").toLowerCase().includes(normalizedQuery)
  }), [normalizedQuery, pmFilter, sourceRows, statusFilter, yearFilter])

  const ownerCount = new Set(sourceRows.map((row) => row.ownerId || row.ownerEmail || row.ownerName).filter(Boolean)).size
  const projectCount = new Set(sourceRows.map((row) => row.projectRecordId || `${row.ownerId}:${row.projectCode}`)).size
  const sentCount = sourceRows.filter((row) => row.status === "sent").length

  return (
    <section className="min-h-screen bg-[#f4f4f5] px-[22px] py-5 dark:bg-[#09090b]">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.6px] text-[#a1a1aa]">Estimate library</div>
          <h1 className="mt-0.5 text-lg font-extrabold text-[#18181b] dark:text-[#f4f4f5]">All project estimates</h1>
          <p className="mt-1 text-xs text-[#71717a]">Read-only lookup across PM workspaces. Filter by year, PM, status, customer, or project.</p>
        </div>
        <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={cn("size-3.5", loading && "animate-spin")} data-icon="inline-start" />
          Refresh
        </Button>
      </header>

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <OverviewMetric label="PMs" value={ownerCount} />
        <OverviewMetric label="Projects" value={projectCount} />
        <OverviewMetric label="Options" value={sourceRows.length} />
        <OverviewMetric label="Sent" value={sentCount} />
      </div>

      <div className="overflow-hidden rounded-lg border border-[#d4d4d8] bg-white dark:border-[#27272a] dark:bg-[#131316]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ececef] bg-[#fafafa] px-3 py-2.5 dark:border-[#27272a] dark:bg-[#18181b]">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#e4e4e7] bg-white p-1">
            {statusFilters.map((filter) => (
              <button
                key={filter.value}
                type="button"
                aria-pressed={statusFilter === filter.value}
                onClick={() => setStatusFilter(filter.value)}
                className={cn(
                  "h-7 rounded-md px-2.5 text-[11px] font-bold transition",
                  statusFilter === filter.value
                    ? "bg-[#18181b] text-white"
                    : "text-[#71717a] hover:bg-[#f4f4f5] hover:text-[#27272a]"
                )}
              >
                {filter.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="grid gap-1 text-[10px] font-bold uppercase tracking-[0.45px] text-[#71717a]">
              Year
              <select
                value={yearFilter}
                onChange={(event) => setYearFilter(event.target.value)}
                className="h-8 min-w-[104px] rounded-lg border border-[#d4d4d8] bg-white px-2 text-xs font-semibold normal-case tracking-normal text-[#18181b] outline-none focus:border-[#18181b] dark:border-[#27272a] dark:bg-[#111113] dark:text-[#f4f4f5]"
                aria-label="Filter estimates by year"
              >
                <option value="all">All years</option>
                {yearOptions.map((year) => <option key={year} value={year}>{year}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-[10px] font-bold uppercase tracking-[0.45px] text-[#71717a]">
              PM
              <select
                value={pmFilter}
                onChange={(event) => setPmFilter(event.target.value)}
                className="h-8 min-w-[180px] rounded-lg border border-[#d4d4d8] bg-white px-2 text-xs font-semibold normal-case tracking-normal text-[#18181b] outline-none focus:border-[#18181b] dark:border-[#27272a] dark:bg-[#111113] dark:text-[#f4f4f5]"
                aria-label="Filter estimates by PM"
              >
                <option value="all">All PMs</option>
                {pmOptions.map((pm) => <option key={pm.id} value={pm.id}>{pm.name}</option>)}
              </select>
            </label>
          </div>
          <div className="relative w-full sm:w-[320px]">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#a1a1aa]" aria-hidden="true" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search PM, year, customer, project..."
              aria-label="Search all estimates"
              className="h-8 pl-8 text-xs"
            />
          </div>
        </div>

        {visibleError ? (
          <div className="border-b border-[#fed7aa] bg-[#fff7ed] px-4 py-3 text-xs text-[#9a3412]">
            Could not load all estimates: {visibleError}
          </div>
        ) : null}
        {!client && fallbackRows.length ? (
          <div className="border-b border-[#bfdbfe] bg-[#eff6ff] px-4 py-3 text-xs font-semibold text-[#1d4ed8] dark:border-[#1e3a8a] dark:bg-[#172554] dark:text-[#bfdbfe]">
            Demo mode: this library is using estimates saved in this browser. Connect Supabase env vars for cross-PM data.
          </div>
        ) : null}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1020px] border-collapse text-left text-xs">
            <thead className="bg-[#fafafa] text-[9px] font-bold uppercase tracking-[0.45px] text-[#71717a] dark:bg-[#18181b]">
              <tr>
                <th className="border-b border-[#ececef] px-3 py-2 dark:border-[#27272a]">PM</th>
                <th className="border-b border-[#ececef] px-3 py-2 dark:border-[#27272a]">Project</th>
                <th className="border-b border-[#ececef] px-3 py-2 dark:border-[#27272a]">Year</th>
                <th className="border-b border-[#ececef] px-3 py-2 dark:border-[#27272a]">Option</th>
                <th className="border-b border-[#ececef] px-3 py-2 dark:border-[#27272a]">Status</th>
                <th className="border-b border-[#ececef] px-3 py-2 text-right dark:border-[#27272a]">Total</th>
                <th className="border-b border-[#ececef] px-3 py-2 text-right dark:border-[#27272a]">Revisions</th>
                <th className="border-b border-[#ececef] px-3 py-2 dark:border-[#27272a]">Updated</th>
                <th className="border-b border-[#ececef] px-3 py-2 text-right dark:border-[#27272a]">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && !sourceRows.length ? (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-xs text-[#71717a]">Loading estimates...</td>
                </tr>
              ) : filteredRows.length ? filteredRows.map((row) => (
                <tr key={row.id} className="align-top hover:bg-[#fafafa] dark:hover:bg-[#18181b]">
                  <td className="border-b border-[#f4f4f6] px-3 py-3 dark:border-[#27272a]">
                    <div className="font-bold text-[#27272a] dark:text-[#f4f4f5]">{row.ownerName}</div>
                    <div className="mt-0.5 text-[10px] text-[#a1a1aa]">{row.ownerEmail || "No email"}</div>
                  </td>
                  <td className="border-b border-[#f4f4f6] px-3 py-3 dark:border-[#27272a]">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[#18181b] dark:text-[#f4f4f5]">{row.projectCode}</span>
                      <ProjectState status={row.projectStatus} />
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#52525b] dark:text-[#d4d4d8]">{row.projectName}</div>
                    <div className="mt-1 text-[10px] text-[#a1a1aa]">{row.customerName} · {row.market}</div>
                  </td>
                  <td className="border-b border-[#f4f4f6] px-3 py-3 font-semibold text-[#52525b] dark:border-[#27272a] dark:text-[#d4d4d8]">{estimateYear(row) || "-"}</td>
                  <td className="border-b border-[#f4f4f6] px-3 py-3 font-semibold text-[#27272a] dark:border-[#27272a] dark:text-[#f4f4f5]">{row.optionName}</td>
                  <td className="border-b border-[#f4f4f6] px-3 py-3 dark:border-[#27272a]"><EstimateState status={row.status} /></td>
                  <td className="border-b border-[#f4f4f6] px-3 py-3 text-right font-extrabold tabular-nums text-[#18181b] dark:border-[#27272a] dark:text-[#f4f4f5]">
                    {money(row.total, row.currency)}
                  </td>
                  <td className="border-b border-[#f4f4f6] px-3 py-3 text-right tabular-nums text-[#52525b] dark:border-[#27272a] dark:text-[#d4d4d8]">{row.revisionCount}</td>
                  <td className="border-b border-[#f4f4f6] px-3 py-3 text-[#52525b] dark:border-[#27272a] dark:text-[#d4d4d8]">{formatUpdatedAt(row.updatedAt)}</td>
                  <td className="border-b border-[#f4f4f6] px-3 py-3 text-right dark:border-[#27272a]">
                    <Button size="xs" variant="outline" onClick={() => onOpen(row)}>
                      <Eye data-icon="inline-start" />
                      View estimate
                    </Button>
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-xs text-[#71717a]">
                    {sourceRows.length ? "No estimates match these filters." : "No estimates found."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="border-t border-[#ececef] bg-[#fafafa] px-3 py-2 text-[10px] text-[#71717a] dark:border-[#27272a] dark:bg-[#18181b]">
          {filteredRows.length} of {sourceRows.length} options · Read only
        </div>
      </div>
    </section>
  )
}

function OverviewMetric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-[#d4d4d8] bg-white px-3 py-2.5 dark:border-[#27272a] dark:bg-[#131316]">
      <div className="text-[9px] font-bold uppercase tracking-[0.45px] text-[#a1a1aa]">{label}</div>
      <div className="mt-1 text-lg font-extrabold tabular-nums text-[#18181b] dark:text-[#f4f4f5]">{value}</div>
    </div>
  )
}

function EstimateState({ status }: { status: string }) {
  const label = status === "review" ? "In review" : status === "sent" ? "Sent" : status === "draft" ? "Draft" : status
  return (
    <span className={cn(
      "inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase",
      status === "sent"
        ? "border-[#bfdbfe] bg-[#eff6ff] text-[#1d4ed8]"
        : status === "review"
          ? "border-[#bbf7d0] bg-[#f0fdf4] text-[#15803d]"
          : "border-[#fde68a] bg-[#fef9c3] text-[#a16207]"
    )}>
      {label}
    </span>
  )
}

function ProjectState({ status }: { status: AdminEstimateOverview["projectStatus"] }) {
  return (
    <span className={cn(
      "rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase",
      status === "archived"
        ? "border-[#e4e4e7] bg-[#fafafa] text-[#71717a]"
        : "border-[#bbf7d0] bg-[#f0fdf4] text-[#15803d]"
    )}>
      {status}
    </span>
  )
}

function money(value: number, currency: "USD" | "GBP") {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(value)
}

function formatUpdatedAt(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "Unknown"
  return date.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
}

function estimateYear(row: AdminEstimateOverview) {
  // Date-only strings parse as UTC midnight, so the year must be read in UTC or Jan 1
  // events file under the prior year in western timezones. End date first, matching how
  // the demand/value dashboards bucket months.
  const candidates = [row.endDate, row.startDate, row.updatedAt]
  for (const value of candidates) {
    const date = new Date(value)
    if (!Number.isNaN(date.getTime())) return String(date.getUTCFullYear())
  }
  return ""
}

function errorMessage(error: unknown) {
  if (error instanceof Error && error.message.trim()) return error.message
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") return error.message
  return "Unknown error"
}
