"use client"

import * as React from "react"
import { Eye, RefreshCw, Search } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { AdminEstimateOverview } from "@/lib/admin-estimate-overview"
import {
  buildAdminInvoiceOverview,
  invoiceOverviewYear,
  type AdminInvoiceOverview,
} from "@/lib/admin-invoice-overview"
import { getBrowserSupabaseClient } from "@/lib/supabase/browser"
import { listAdminEstimateOverview } from "@/lib/supabase/estimates"
import { cn } from "@/lib/utils"

type NumberFilter = "all" | "numbered" | "unnumbered"

const numberFilters: Array<{ value: NumberFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "numbered", label: "Numbered" },
  { value: "unnumbered", label: "Needs number" },
]

export function AdminInvoiceOverviewPage({
  fallbackRows = [],
  onOpen,
}: {
  fallbackRows?: AdminEstimateOverview[]
  onOpen: (invoice: AdminInvoiceOverview) => void
}) {
  const client = React.useMemo(() => getBrowserSupabaseClient(), [])
  const [estimates, setEstimates] = React.useState<AdminEstimateOverview[]>([])
  const [query, setQuery] = React.useState("")
  const [numberFilter, setNumberFilter] = React.useState<NumberFilter>("all")
  const [yearFilter, setYearFilter] = React.useState("all")
  const [pmFilter, setPmFilter] = React.useState("all")
  const [loading, setLoading] = React.useState(Boolean(client))
  const [error, setError] = React.useState<string | null>(null)

  const load = React.useCallback(async () => {
    if (!client) return
    try {
      setLoading(true)
      setEstimates(await listAdminEstimateOverview(client))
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
      .then((rows) => {
        if (!active) return
        setEstimates(rows)
        setError(null)
      })
      .catch((loadError) => {
        if (active) setError(errorMessage(loadError))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [client])

  const sourceEstimates = client ? estimates : fallbackRows
  const rows = React.useMemo(() => buildAdminInvoiceOverview(sourceEstimates), [sourceEstimates])
  const normalizedQuery = query.trim().toLowerCase()
  const yearOptions = React.useMemo(() => {
    return [...new Set(rows.map(invoiceOverviewYear).filter(Boolean))]
      .sort((left, right) => right.localeCompare(left))
  }, [rows])
  const pmOptions = React.useMemo(() => {
    const owners = new Map<string, string>()
    rows.forEach((row) => {
      const key = row.ownerId || row.ownerEmail || row.ownerName
      if (key) owners.set(key, row.ownerName || row.ownerEmail || "Unknown PM")
    })
    return [...owners.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((left, right) => left.name.localeCompare(right.name))
  }, [rows])
  const filteredRows = React.useMemo(() => rows.filter((row) => {
    const hasNumber = Boolean(row.invoice.number.trim())
    if (numberFilter === "numbered" && !hasNumber) return false
    if (numberFilter === "unnumbered" && hasNumber) return false
    if (yearFilter !== "all" && invoiceOverviewYear(row) !== yearFilter) return false
    if (pmFilter !== "all" && (row.ownerId || row.ownerEmail || row.ownerName) !== pmFilter) return false
    if (!normalizedQuery) return true
    return [
      row.invoice.number,
      row.invoice.providedFor,
      row.projectCode,
      row.projectName,
      row.customerName,
      row.ownerName,
      row.ownerEmail,
      row.optionName,
    ].join(" ").toLowerCase().includes(normalizedQuery)
  }), [normalizedQuery, numberFilter, pmFilter, rows, yearFilter])

  const projectCount = new Set(rows.map((row) => row.projectRecordId || `${row.ownerId}:${row.projectCode}`)).size
  const unnumberedCount = rows.filter((row) => !row.invoice.number.trim()).length
  const totalsByCurrency = rows.reduce<Record<string, number>>((totals, row) => {
    totals[row.currency] = (totals[row.currency] ?? 0) + row.total
    return totals
  }, {})
  const visibleError = client ? error : fallbackRows.length ? null : "Supabase is not configured for this build."

  return (
    <section className="min-h-screen bg-[#f4f4f5] px-[22px] py-5 dark:bg-[#09090b]">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.6px] text-[#a1a1aa]">Invoice library</div>
          <h1 className="mt-0.5 text-lg font-extrabold text-[#18181b] dark:text-[#f4f4f5]">All invoicing</h1>
          <p className="mt-1 text-xs text-[#71717a]">Read-only invoice lookup across PM workspaces and project options.</p>
        </div>
        <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={cn("size-3.5", loading && "animate-spin")} data-icon="inline-start" />
          Refresh
        </Button>
      </header>

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <OverviewMetric label="Invoices" value={String(rows.length)} />
        <OverviewMetric label="Projects" value={String(projectCount)} />
        <OverviewMetric label="Needs number" value={String(unnumberedCount)} />
        <OverviewMetric label="Invoiced total" value={formatCurrencyTotals(totalsByCurrency)} />
      </div>

      <div className="overflow-hidden rounded-lg border border-[#d4d4d8] bg-white dark:border-[#27272a] dark:bg-[#131316]">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#ececef] bg-[#fafafa] px-3 py-2.5 dark:border-[#27272a] dark:bg-[#18181b]">
          <div className="flex items-center gap-1 rounded-lg border border-[#e4e4e7] bg-white p-1 dark:border-[#3f3f46] dark:bg-[#111113]">
            {numberFilters.map((filter) => (
              <button
                key={filter.value}
                type="button"
                aria-pressed={numberFilter === filter.value}
                onClick={() => setNumberFilter(filter.value)}
                className={cn(
                  "h-7 rounded-md px-2.5 text-[11px] font-bold transition",
                  numberFilter === filter.value
                    ? "bg-[#18181b] text-white dark:bg-white dark:text-[#18181b]"
                    : "text-[#71717a] hover:bg-[#f4f4f5] hover:text-[#27272a] dark:hover:bg-[#27272a] dark:hover:text-white"
                )}
              >
                {filter.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <FilterSelect label="Year" value={yearFilter} onChange={setYearFilter} ariaLabel="Filter invoices by year">
              <option value="all">All years</option>
              {yearOptions.map((year) => <option key={year} value={year}>{year}</option>)}
            </FilterSelect>
            <FilterSelect label="PM" value={pmFilter} onChange={setPmFilter} ariaLabel="Filter invoices by PM" wide>
              <option value="all">All PMs</option>
              {pmOptions.map((pm) => <option key={pm.id} value={pm.id}>{pm.name}</option>)}
            </FilterSelect>
          </div>
          <div className="relative w-full sm:w-[320px]">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#a1a1aa]" aria-hidden="true" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search invoice, project, customer, PM..."
              aria-label="Search all invoices"
              className="h-8 pl-8 text-xs"
            />
          </div>
        </div>

        {visibleError ? (
          <div className="border-b border-[#fed7aa] bg-[#fff7ed] px-4 py-3 text-xs text-[#9a3412] dark:border-[#9a3412] dark:bg-[#431407] dark:text-[#fdba74]">
            Could not load invoices: {visibleError}
          </div>
        ) : null}
        {!client && fallbackRows.length ? (
          <div className="border-b border-[#bfdbfe] bg-[#eff6ff] px-4 py-3 text-xs font-semibold text-[#1d4ed8] dark:border-[#1e3a8a] dark:bg-[#172554] dark:text-[#bfdbfe]">
            Demo mode: invoices are coming from estimates saved in this browser.
          </div>
        ) : null}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1040px] border-collapse text-left text-xs">
            <thead className="bg-[#fafafa] text-[9px] font-bold uppercase tracking-[0.45px] text-[#71717a] dark:bg-[#18181b]">
              <tr>
                <TableHead>Invoice</TableHead>
                <TableHead>Project / customer</TableHead>
                <TableHead>PM</TableHead>
                <TableHead>Invoice date</TableHead>
                <TableHead alignRight>Amount</TableHead>
                <TableHead>Updated</TableHead>
                <TableHead alignRight>Actions</TableHead>
              </tr>
            </thead>
            <tbody>
              {loading && !rows.length ? (
                <tr><td colSpan={7} className="px-4 py-12 text-center text-xs text-[#71717a]">Loading invoices...</td></tr>
              ) : filteredRows.length ? filteredRows.map((row) => (
                <tr key={row.id} className="align-top hover:bg-[#fafafa] dark:hover:bg-[#18181b]">
                  <TableCell>
                    <div className="font-extrabold text-[#18181b] dark:text-[#f4f4f5]">{row.invoice.number.trim() ? `#${row.invoice.number}` : "Unnumbered invoice"}</div>
                    <div className="mt-0.5 text-[10px] text-[#71717a] dark:text-[#a1a1aa]">{row.invoice.projectIdLabel || row.optionName}</div>
                  </TableCell>
                  <TableCell>
                    <div className="font-bold text-[#18181b] dark:text-[#f4f4f5]">{row.projectCode} - {row.projectName}</div>
                    <div className="mt-0.5 text-[10px] text-[#71717a] dark:text-[#a1a1aa]">{row.customerName} · {row.market} · {row.optionName}</div>
                  </TableCell>
                  <TableCell>
                    <div className="font-bold text-[#27272a] dark:text-[#f4f4f5]">{row.ownerName}</div>
                    <div className="mt-0.5 text-[10px] text-[#a1a1aa]">{row.ownerEmail || "No email"}</div>
                  </TableCell>
                  <TableCell>{formatInvoiceDate(row.invoice.date)}</TableCell>
                  <TableCell alignRight className="font-extrabold tabular-nums text-[#18181b] dark:text-[#f4f4f5]">{money(row.total, row.currency)}</TableCell>
                  <TableCell>{formatUpdatedAt(row.updatedAt)}</TableCell>
                  <TableCell alignRight>
                    <Button size="xs" variant="outline" onClick={() => onOpen(row)}>
                      <Eye data-icon="inline-start" />
                      View invoice
                    </Button>
                  </TableCell>
                </tr>
              )) : (
                <tr><td colSpan={7} className="px-4 py-12 text-center text-xs text-[#71717a]">{rows.length ? "No invoices match these filters." : "No invoices found."}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="border-t border-[#ececef] bg-[#fafafa] px-3 py-2 text-[10px] text-[#71717a] dark:border-[#27272a] dark:bg-[#18181b]">
          {filteredRows.length} of {rows.length} invoices · Read only
        </div>
      </div>
    </section>
  )
}

function OverviewMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[#d4d4d8] bg-white px-3 py-2.5 dark:border-[#27272a] dark:bg-[#131316]">
      <div className="text-[9px] font-bold uppercase tracking-[0.45px] text-[#a1a1aa]">{label}</div>
      <div className="mt-1 truncate text-lg font-extrabold tabular-nums text-[#18181b] dark:text-[#f4f4f5]" title={value}>{value}</div>
    </div>
  )
}

function FilterSelect({ label, value, onChange, ariaLabel, wide = false, children }: {
  label: string
  value: string
  onChange: (value: string) => void
  ariaLabel: string
  wide?: boolean
  children: React.ReactNode
}) {
  return (
    <label className="grid gap-1 text-[10px] font-bold uppercase tracking-[0.45px] text-[#71717a]">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          "h-8 rounded-lg border border-[#d4d4d8] bg-white px-2 text-xs font-semibold normal-case tracking-normal text-[#18181b] outline-none focus:border-[#18181b] dark:border-[#3f3f46] dark:bg-[#111113] dark:text-[#f4f4f5]",
          wide ? "min-w-[180px]" : "min-w-[104px]"
        )}
        aria-label={ariaLabel}
      >
        {children}
      </select>
    </label>
  )
}

function TableHead({ children, alignRight = false }: { children: React.ReactNode; alignRight?: boolean }) {
  return <th className={cn("border-b border-[#ececef] px-3 py-2 dark:border-[#27272a]", alignRight && "text-right")}>{children}</th>
}

function TableCell({ children, alignRight = false, className }: { children: React.ReactNode; alignRight?: boolean; className?: string }) {
  return <td className={cn("border-b border-[#f4f4f6] px-3 py-3 text-[#52525b] dark:border-[#27272a] dark:text-[#d4d4d8]", alignRight && "text-right", className)}>{children}</td>
}

function money(value: number, currency: "USD" | "GBP") {
  return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 2 }).format(value)
}

function formatCurrencyTotals(totals: Record<string, number>) {
  const entries = Object.entries(totals).filter(([, value]) => value !== 0)
  if (!entries.length) return "$0"
  return entries.map(([currency, value]) => money(value, currency as "USD" | "GBP")).join(" + ")
}

function formatInvoiceDate(value: string) {
  if (!value) return "Not set"
  const date = new Date(`${value}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime())) return "Not set"
  return date.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
}

function formatUpdatedAt(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "Unknown"
  return date.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
}

function errorMessage(error: unknown) {
  if (error instanceof Error && error.message.trim()) return error.message
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") return error.message
  return "Unknown error"
}
