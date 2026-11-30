"use client"

import * as React from "react"
import { RefreshCw, Search } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  estimateTotalsForDraft,
  safeDraft,
} from "@/components/workspace/workspace-foundation"
import { buildFinancialForecast, forecastCalendarYearTotal } from "@/lib/admin-insights"
import type { FinancialForecastFilter } from "@/lib/admin-insights"
import type { AdminEstimateOverview } from "@/lib/admin-estimate-overview"
import { buildEstimateMonthlyValueAllocations } from "@/lib/estimate-monthly-allocation"
import { getBrowserSupabaseClient } from "@/lib/supabase/browser"
import { listAdminEstimateOverview } from "@/lib/supabase/estimates"
import { cn } from "@/lib/utils"

type ForecastFilter = FinancialForecastFilter
type ForecastCurrency = AdminEstimateOverview["currency"]

const forecastFilters: Array<{ value: ForecastFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "review", label: "Active" },
  { value: "draft", label: "Draft" },
]

export function AdminFinancialForecastPage({ fallbackRows = [] }: { fallbackRows?: AdminEstimateOverview[] }) {
  const client = React.useMemo(() => getBrowserSupabaseClient(), [])
  const [rows, setRows] = React.useState<AdminEstimateOverview[]>([])
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState<ForecastFilter>("all")
  const [currency, setCurrency] = React.useState<ForecastCurrency>("USD")
  const [pmFilter, setPmFilter] = React.useState("all")
  const [customerFilter, setCustomerFilter] = React.useState("all")
  const [loading, setLoading] = React.useState(Boolean(client))
  const [error, setError] = React.useState<string | null>(null)

  const load = React.useCallback(async () => {
    if (!client) return

    try {
      setLoading(true)
      setRows(await listAdminEstimateOverview(client, { includeDocuments: true }))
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

    listAdminEstimateOverview(client, { includeDocuments: true })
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
  const allocatedRows = React.useMemo(
    () => sourceRows.map(withMonthlyValueAllocations),
    [sourceRows]
  )
  const visibleError = client ? error : fallbackRows.length ? null : "Supabase is not configured for this build."

  const currencyOptions = React.useMemo(() => {
    const values = new Set(allocatedRows.map((row) => row.currency))
    return (["USD", "GBP"] as ForecastCurrency[]).filter((value) => values.has(value))
  }, [allocatedRows])
  const selectedCurrency = currencyOptions.includes(currency) ? currency : currencyOptions[0] ?? currency
  const currencyRows = React.useMemo(
    () => allocatedRows.filter((row) => row.currency === selectedCurrency),
    [allocatedRows, selectedCurrency]
  )
  const pmOptions = React.useMemo(
    () => uniqueOptions(currencyRows, ownerOption),
    [currencyRows]
  )
  const customerOptions = React.useMemo(
    () => uniqueOptions(currencyRows, customerOption),
    [currencyRows]
  )
  const selectedPm = pmOptions.some((option) => option.id === pmFilter) ? pmFilter : "all"
  const selectedCustomer = customerOptions.some((option) => option.id === customerFilter) ? customerFilter : "all"

  const normalizedQuery = query.trim().toLowerCase()
  const filteredRows = React.useMemo(() => currencyRows.filter((row) => {
    if (selectedPm !== "all" && ownerOption(row).id !== selectedPm) return false
    if (selectedCustomer !== "all" && customerOption(row).id !== selectedCustomer) return false
    if (!normalizedQuery) return true
    return [
      row.ownerName,
      row.customerName,
      row.projectCode,
      row.projectName,
      row.market,
    ].join(" ").toLowerCase().includes(normalizedQuery)
  }), [currencyRows, normalizedQuery, selectedCustomer, selectedPm])

  const forecast = React.useMemo(() => buildFinancialForecast(filteredRows, filter), [filter, filteredRows])
  const fiscalYear26Total = forecastCalendarYearTotal(forecast.byMonth, 2026)
  const maxMonth = Math.max(...forecast.byMonth.map((month) => month.total), 1)

  return (
    <section className="min-h-screen bg-[#f4f4f5] px-[22px] py-5 dark:bg-[#09090b]">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.6px] text-[#a1a1aa]">Admin</div>
          <h1 className="mt-0.5 text-lg font-extrabold text-[#18181b] dark:text-[#f4f4f5]">Estimate value</h1>
          <p className="mt-1 text-xs text-[#71717a]">Open estimate value allocated by area staffing dates, split between Active and Draft.</p>
        </div>
        <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={cn("size-3.5", loading && "animate-spin")} data-icon="inline-start" />
          Refresh
        </Button>
      </header>

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <ForecastMetric label="Active value" value={money(forecast.reviewLocked, selectedCurrency)} />
        <ForecastMetric label="Draft value" value={money(forecast.draft, selectedCurrency)} />
        <ForecastMetric label="Total open" value={money(forecast.total, selectedCurrency)} strong />
        <ForecastMetric
          label="FY26 total"
          value={money(fiscalYear26Total, selectedCurrency)}
          detail="Jan - Dec 2026"
        />
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border border-[#d4d4d8] bg-white p-2.5 dark:border-[#27272a] dark:bg-[#131316]">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#e4e4e7] bg-[#fafafa] p-1 dark:border-[#27272a] dark:bg-[#111113]">
          {(currencyOptions.length ? currencyOptions : [currency]).map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={selectedCurrency === item}
              onClick={() => setCurrency(item)}
              className={cn(
                "h-7 rounded-md px-2.5 text-[11px] font-bold transition",
                selectedCurrency === item
                  ? "bg-[#18181b] text-white dark:bg-[#f4f4f5] dark:text-[#18181b]"
                  : "text-[#71717a] hover:bg-white hover:text-[#27272a] dark:hover:bg-[#27272a] dark:hover:text-[#f4f4f5]"
              )}
            >
              {item}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#e4e4e7] bg-[#fafafa] p-1 dark:border-[#27272a] dark:bg-[#111113]">
          {forecastFilters.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={filter === item.value}
              onClick={() => setFilter(item.value)}
              className={cn(
                "h-7 rounded-md px-2.5 text-[11px] font-bold transition",
                filter === item.value
                  ? "bg-[#18181b] text-white dark:bg-[#f4f4f5] dark:text-[#18181b]"
                  : "text-[#71717a] hover:bg-white hover:text-[#27272a] dark:hover:bg-[#27272a] dark:hover:text-[#f4f4f5]"
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <label className="grid gap-1 text-[9px] font-bold uppercase tracking-[0.45px] text-[#71717a]">
          PM
          <select
            value={selectedPm}
            onChange={(event) => setPmFilter(event.target.value)}
            className="h-8 min-w-[170px] rounded-lg border border-[#d4d4d8] bg-white px-2 text-xs font-semibold normal-case tracking-normal text-[#18181b] outline-none focus:border-[#18181b] dark:border-[#27272a] dark:bg-[#111113] dark:text-[#f4f4f5]"
            aria-label="Filter estimate value by PM"
          >
            <option value="all">All PMs</option>
            {pmOptions.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-[9px] font-bold uppercase tracking-[0.45px] text-[#71717a]">
          Client
          <select
            value={selectedCustomer}
            onChange={(event) => setCustomerFilter(event.target.value)}
            className="h-8 min-w-[170px] rounded-lg border border-[#d4d4d8] bg-white px-2 text-xs font-semibold normal-case tracking-normal text-[#18181b] outline-none focus:border-[#18181b] dark:border-[#27272a] dark:bg-[#111113] dark:text-[#f4f4f5]"
            aria-label="Filter estimate value by client"
          >
            <option value="all">All clients</option>
            {customerOptions.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
          </select>
        </label>
        <div className="relative w-full xl:ml-auto xl:w-[280px]">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#a1a1aa]" aria-hidden="true" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search customer, project, owner..."
            aria-label="Search estimate value"
            className="h-8 pl-8 text-xs"
          />
        </div>
      </div>

      {visibleError ? (
        <div className="mb-3 rounded-lg border border-[#fed7aa] bg-[#fff7ed] px-4 py-3 text-xs text-[#9a3412]">
          Could not load estimate value: {visibleError}
        </div>
      ) : null}
      {!client && fallbackRows.length ? (
        <div className="mb-3 rounded-lg border border-[#bfdbfe] bg-[#eff6ff] px-4 py-3 text-xs font-semibold text-[#1d4ed8] dark:border-[#1e3a8a] dark:bg-[#172554] dark:text-[#bfdbfe]">
          Demo mode: this view is using estimates saved in this browser. Connect Supabase env vars for the full admin estimate list.
        </div>
      ) : null}

      <div className="mb-3 overflow-hidden rounded-lg border border-[#d4d4d8] bg-white dark:border-[#27272a] dark:bg-[#131316]">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#ececef] px-4 py-3 dark:border-[#27272a]">
          <div>
            <h2 className="text-sm font-extrabold text-[#18181b] dark:text-[#f4f4f5]">Monthly estimate value</h2>
            <p className="mt-0.5 text-[11px] text-[#71717a]">
              Monthly value follows area staffing and area on-site dates.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[10px] font-bold text-[#71717a]">
            <span className="flex items-center gap-1.5"><span className="size-2.5 bg-[#18181b] dark:bg-[#e4e4e7]" />Active</span>
            <span className="flex items-center gap-1.5"><span className="size-2.5 bg-[#f59e0b]" />Draft</span>
            <span>{forecast.customerCount} customers</span>
            <span>{forecast.projectCount} projects</span>
          </div>
          <p className="mt-2 text-[10px] leading-4 text-[#71717a]">
            TR and OS labor follows its staffing date. Planning, rental equipment, shipping, supplies, circuits, and expenses use each area&apos;s first on-site month; reconciliation uses its final on-site month.
          </p>
        </div>

        {loading && !sourceRows.length ? (
          <div className="px-4 py-20 text-center text-xs text-[#71717a]">Loading estimate value...</div>
        ) : forecast.byMonth.length ? (
          <div className="overflow-x-auto px-4 py-4">
            <div
              className="grid min-w-max items-end gap-3"
              style={{ gridTemplateColumns: `repeat(${forecast.byMonth.length}, minmax(84px, 1fr))` }}
            >
              {forecast.byMonth.map((month) => {
                const chartHeight = Math.max(8, (month.total / maxMonth) * 100)
                const reviewedShare = month.total ? (month.reviewLocked / month.total) * 100 : 0
                const draftShare = month.total ? (month.draft / month.total) * 100 : 0

                return (
                  <div key={month.key} className="grid w-full min-w-[84px] grid-rows-[24px_164px_34px] gap-1 text-center">
                    <div className="self-end text-[10px] font-extrabold tabular-nums text-[#52525b] dark:text-[#d4d4d8]">
                      {money(month.total, selectedCurrency)}
                    </div>
                    <div className="flex items-end justify-center border-b border-[#d4d4d8] dark:border-[#3f3f46]">
                      <div
                        className="flex w-11 flex-col-reverse overflow-hidden"
                        style={{ height: `${chartHeight}%` }}
                        title={`${month.label}: ${money(month.total, selectedCurrency)}`}
                      >
                        {reviewedShare ? (
                          <div className="bg-[#18181b] dark:bg-[#e4e4e7]" style={{ height: `${reviewedShare}%` }} />
                        ) : null}
                        {draftShare ? <div className="bg-[#f59e0b]" style={{ height: `${draftShare}%` }} /> : null}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-extrabold text-[#18181b] dark:text-[#f4f4f5]">{month.label}</div>
                      <div className="mt-0.5 text-[9px] text-[#a1a1aa]">{month.projectCount} projects</div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ) : (
          <div className="px-4 py-20 text-center text-xs text-[#71717a]">
            {sourceRows.length ? "No estimates match these filters." : "No estimates found."}
          </div>
        )}
      </div>

      <div className="mb-3 overflow-hidden rounded-lg border border-[#d4d4d8] bg-white dark:border-[#27272a] dark:bg-[#131316]">
        <div className="border-b border-[#ececef] px-4 py-3 dark:border-[#27272a]">
          <h2 className="text-sm font-extrabold text-[#18181b] dark:text-[#f4f4f5]">Monthly detail</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-left text-xs">
            <thead className="bg-[#fafafa] text-[9px] font-bold uppercase tracking-[0.45px] text-[#71717a] dark:bg-[#18181b]">
              <tr>
                <th className="border-b border-[#ececef] px-3 py-2 dark:border-[#27272a]">Month</th>
                <th className="border-b border-[#ececef] px-3 py-2 text-right dark:border-[#27272a]">Active</th>
                <th className="border-b border-[#ececef] px-3 py-2 text-right dark:border-[#27272a]">Draft</th>
                <th className="border-b border-[#ececef] px-3 py-2 text-right dark:border-[#27272a]">Total open</th>
                <th className="border-b border-[#ececef] px-3 py-2 text-right dark:border-[#27272a]">Projects</th>
              </tr>
            </thead>
            <tbody>
              {forecast.byMonth.length ? forecast.byMonth.map((month) => (
                <tr key={month.key} className="hover:bg-[#fafafa] dark:hover:bg-[#18181b]">
                  <td className="border-b border-[#f4f4f6] px-3 py-3 font-bold text-[#18181b] dark:border-[#27272a] dark:text-[#f4f4f5]">{month.label}</td>
                  <td className="border-b border-[#f4f4f6] px-3 py-3 text-right font-bold tabular-nums text-[#18181b] dark:border-[#27272a] dark:text-[#f4f4f5]">{money(month.reviewLocked, selectedCurrency)}</td>
                  <td className="border-b border-[#f4f4f6] px-3 py-3 text-right font-bold tabular-nums text-[#a16207] dark:border-[#27272a] dark:text-[#fbbf24]">{money(month.draft, selectedCurrency)}</td>
                  <td className="border-b border-[#f4f4f6] px-3 py-3 text-right font-extrabold tabular-nums text-[#18181b] dark:border-[#27272a] dark:text-[#f4f4f5]">{money(month.total, selectedCurrency)}</td>
                  <td className="border-b border-[#f4f4f6] px-3 py-3 text-right tabular-nums text-[#52525b] dark:border-[#27272a] dark:text-[#d4d4d8]">{month.projectCount}</td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-xs text-[#71717a]">No monthly value to show.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-[#d4d4d8] bg-white dark:border-[#27272a] dark:bg-[#131316]">
        <div className="border-b border-[#ececef] px-4 py-3 dark:border-[#27272a]">
          <h2 className="text-sm font-extrabold text-[#18181b] dark:text-[#f4f4f5]">Customer value</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] border-collapse text-left text-xs">
            <thead className="bg-[#fafafa] text-[9px] font-bold uppercase tracking-[0.45px] text-[#71717a] dark:bg-[#18181b]">
              <tr>
                <th className="border-b border-[#ececef] px-3 py-2 dark:border-[#27272a]">Customer</th>
                <th className="border-b border-[#ececef] px-3 py-2 text-right dark:border-[#27272a]">Active</th>
                <th className="border-b border-[#ececef] px-3 py-2 text-right dark:border-[#27272a]">Draft</th>
                <th className="border-b border-[#ececef] px-3 py-2 text-right dark:border-[#27272a]">Total open</th>
                <th className="border-b border-[#ececef] px-3 py-2 text-right dark:border-[#27272a]">Projects</th>
              </tr>
            </thead>
            <tbody>
              {forecast.byCustomer.map((customer) => (
                <tr key={customer.name} className="hover:bg-[#fafafa] dark:hover:bg-[#18181b]">
                  <td className="border-b border-[#f4f4f6] px-3 py-3 font-bold text-[#18181b] dark:border-[#27272a] dark:text-[#f4f4f5]">{customer.name}</td>
                  <td className="border-b border-[#f4f4f6] px-3 py-3 text-right font-bold tabular-nums text-[#18181b] dark:border-[#27272a] dark:text-[#f4f4f5]">{money(customer.reviewLocked, selectedCurrency)}</td>
                  <td className="border-b border-[#f4f4f6] px-3 py-3 text-right font-bold tabular-nums text-[#a16207] dark:border-[#27272a] dark:text-[#fbbf24]">{money(customer.draft, selectedCurrency)}</td>
                  <td className="border-b border-[#f4f4f6] px-3 py-3 text-right font-extrabold tabular-nums text-[#18181b] dark:border-[#27272a] dark:text-[#f4f4f5]">{money(customer.total, selectedCurrency)}</td>
                  <td className="border-b border-[#f4f4f6] px-3 py-3 text-right tabular-nums text-[#52525b] dark:border-[#27272a] dark:text-[#d4d4d8]">{customer.projects}</td>
                </tr>
              ))}
              {!forecast.byCustomer.length ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-xs text-[#71717a]">No customer value yet.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  )
}

function ForecastMetric({
  label,
  value,
  detail,
  strong = false,
}: {
  label: string
  value: string
  detail?: string
  strong?: boolean
}) {
  return (
    <div className={cn(
      "min-w-0 rounded-lg border px-3 py-2.5",
      strong
        ? "border-[#18181b] bg-[#18181b] text-white dark:border-[#f4f4f5] dark:bg-[#f4f4f5] dark:text-[#18181b]"
        : "border-[#d4d4d8] bg-white dark:border-[#27272a] dark:bg-[#131316]"
    )}>
      <div className={cn("text-[9px] font-bold uppercase tracking-[0.45px]", strong ? "text-white/60 dark:text-[#52525b]" : "text-[#a1a1aa]")}>{label}</div>
      <div className="mt-1 truncate text-lg font-extrabold tabular-nums" title={value}>{value}</div>
      {detail ? <div className={cn("mt-0.5 text-[10px] font-bold tabular-nums", strong ? "text-white/70 dark:text-[#52525b]" : "text-[#71717a]")}>{detail}</div> : null}
    </div>
  )
}

function money(value: number, currency: ForecastCurrency) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(value)
}

function errorMessage(error: unknown) {
  if (error instanceof Error && error.message.trim()) return error.message
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") return error.message
  return "Unknown error"
}

function withMonthlyValueAllocations(row: AdminEstimateOverview): AdminEstimateOverview {
  const document = recordValue(row.estimateDocument)
  const draft = safeDraft(document.draft)
  if (!draft) return row

  try {
    const totals = estimateTotalsForDraft(draft)
    return {
      ...row,
      monthlyValueAllocations: buildEstimateMonthlyValueAllocations(draft, totals, row.total),
    }
  } catch {
    // Incomplete legacy records keep the established end/start-date fallback
    // instead of making the entire admin view unavailable.
    return row
  }
}

function recordValue(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

type FilterOption = { id: string; name: string }

function uniqueOptions(
  rows: AdminEstimateOverview[],
  resolve: (row: AdminEstimateOverview) => FilterOption
) {
  const options = new Map<string, FilterOption>()
  for (const row of rows) {
    const option = resolve(row)
    if (!options.has(option.id)) options.set(option.id, option)
  }
  return [...options.values()].sort((left, right) => left.name.localeCompare(right.name))
}

function ownerOption(row: AdminEstimateOverview): FilterOption {
  const id = row.ownerId || row.ownerEmail || row.ownerName || "unknown-owner"
  return { id, name: row.ownerName || row.ownerEmail || "Unknown PM" }
}

function customerOption(row: AdminEstimateOverview): FilterOption {
  const id = row.customerId || row.customerName || "unknown-customer"
  return { id, name: row.customerName || "Unknown client" }
}
