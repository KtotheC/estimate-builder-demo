"use client"

import * as React from "react"
import { AlertTriangle, CalendarRange, RefreshCw, Search, UsersRound } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  buildStaffingForecast,
  buildStaffingPlanningView,
  type StaffingPlanningCell,
} from "@/lib/admin-insights"
import type { AdminEstimateOverview } from "@/lib/admin-estimate-overview"
import { getBrowserSupabaseClient } from "@/lib/supabase/browser"
import { listAdminEstimateOverview } from "@/lib/supabase/estimates"
import { cn } from "@/lib/utils"

type StaffingFilter = "active" | "draft" | "all"
type WeekCount = 4 | 8 | 12 | "all"
type SelectedCell = { roleGroup: string; weekKey: string } | null

const staffingFilters: Array<{ value: StaffingFilter; label: string }> = [
  { value: "active", label: "Active" },
  { value: "draft", label: "Draft" },
  { value: "all", label: "All" },
]

const weekCounts: Array<{ value: WeekCount; label: string }> = [
  { value: 4, label: "4 weeks" },
  { value: 8, label: "8 weeks" },
  { value: 12, label: "12 weeks" },
  { value: "all", label: "All" },
]

export function AdminStaffingForecastPage({ fallbackRows = [] }: { fallbackRows?: AdminEstimateOverview[] }) {
  const client = React.useMemo(() => getBrowserSupabaseClient(), [])
  const [rows, setRows] = React.useState<AdminEstimateOverview[]>([])
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState<StaffingFilter>("all")
  const [weekCount, setWeekCount] = React.useState<WeekCount>(12)
  const [startDate, setStartDate] = React.useState(currentWeekStart)
  const [pmFilter, setPmFilter] = React.useState("all")
  const [customerFilter, setCustomerFilter] = React.useState("all")
  const [roleFilter, setRoleFilter] = React.useState("all")
  const [selectedCell, setSelectedCell] = React.useState<SelectedCell>(null)
  const [showAllOverlaps, setShowAllOverlaps] = React.useState(false)
  const [loading, setLoading] = React.useState(Boolean(client))
  const [error, setError] = React.useState<string | null>(null)

  const load = React.useCallback(async () => {
    if (!client) return

    try {
      setLoading(true)
      setRows(await listAdminEstimateOverview(client))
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
  const eligibleRows = React.useMemo(
    () => sourceRows.filter((row) => row.projectStatus !== "archived" && row.status !== "void" && row.status !== "closed"),
    [sourceRows]
  )
  const pmOptions = React.useMemo(() => uniqueOptions(
    eligibleRows.map((row) => ({ value: ownerKey(row), label: row.ownerName || row.ownerEmail || "Unknown PM" }))
  ), [eligibleRows])
  const customerOptions = React.useMemo(() => uniqueOptions(
    eligibleRows.map((row) => ({ value: customerKey(row), label: row.customerName || "Unknown customer" }))
  ), [eligibleRows])

  const normalizedQuery = query.trim().toLowerCase()
  const filteredRows = React.useMemo(() => eligibleRows.filter((row) => {
    if (filter === "active" && row.status === "draft") return false
    if (filter === "draft" && row.status !== "draft") return false
    if (pmFilter !== "all" && ownerKey(row) !== pmFilter) return false
    if (customerFilter !== "all" && customerKey(row) !== customerFilter) return false
    if (!normalizedQuery) return true
    return [
      row.customerName,
      row.projectCode,
      row.projectName,
      row.optionName,
      row.ownerName,
      row.ownerEmail,
      row.status,
      row.staffingAssignments.map((assignment) => assignment.roleGroup).join(" "),
    ].join(" ").toLowerCase().includes(normalizedQuery)
  }), [customerFilter, eligibleRows, filter, normalizedQuery, pmFilter])

  const forecast = React.useMemo(() => buildStaffingForecast(filteredRows), [filteredRows])
  const roleOptions = forecast.roles.map((role) => ({ value: role.roleGroup, label: role.roleGroup }))
  const planning = React.useMemo(() => buildStaffingPlanningView(forecast, {
    startDate,
    weekCount,
    roleGroup: roleFilter === "all" ? "" : roleFilter,
  }), [forecast, roleFilter, startDate, weekCount])

  const detail = selectedCell
    ? planning.roles
      .find((role) => role.roleGroup === selectedCell.roleGroup)
      ?.weeks.find((week) => week.weekKey === selectedCell.weekKey)
    : undefined
  const detailWeek = selectedCell ? planning.weeks.find((week) => week.key === selectedCell.weekKey) : undefined
  const visibleOverlaps = showAllOverlaps ? planning.overlaps : planning.overlaps.slice(0, 12)

  return (
    <section className="min-h-screen bg-[#f4f4f5] px-[22px] py-5 dark:bg-[#09090b]">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase text-[#a1a1aa]">Admin</div>
          <h1 className="mt-0.5 text-lg font-extrabold text-[#18181b] dark:text-[#f4f4f5]">Staffing demand</h1>
          <p className="mt-1 text-xs text-[#71717a]">Weekly role demand and overlapping project needs from saved staffing grids.</p>
        </div>
        <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={cn("size-3.5", loading && "animate-spin")} data-icon="inline-start" />
          Refresh
        </Button>
      </header>

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StaffingMetric
          label="Peak daily demand"
          value={planning.peakStaff}
          detail={planning.peakDate ? formatLongDate(planning.peakDate) : "No demand in range"}
          strong
        />
        <StaffingMetric
          label="Concurrent projects"
          value={planning.concurrentProjects}
          detail={planning.concurrentDate ? formatLongDate(planning.concurrentDate) : "No overlap in range"}
        />
        <StaffingMetric
          label="Overlap days"
          value={planning.overlapDayCount}
          detail="Same role needed by 2+ projects"
        />
        <StaffingMetric
          label="Staffed projects"
          value={planning.projectCount}
          detail={roleFilter === "all" ? "Projects in selected period" : `Projects needing ${roleFilter}`}
        />
      </div>

      <div className="mb-4 rounded-lg border border-[#d4d4d8] bg-white dark:border-[#27272a] dark:bg-[#131316]">
        <div className="grid gap-3 p-3 md:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-[minmax(150px,auto)_minmax(220px,auto)_150px_repeat(3,minmax(150px,1fr))_minmax(220px,1.3fr)]">
          <FilterGroup label="Status">
            <SegmentedButtons
              items={staffingFilters}
              value={filter}
              onChange={(value) => setFilter(value as StaffingFilter)}
            />
          </FilterGroup>
          <FilterGroup label="Period">
            <SegmentedButtons
              items={weekCounts}
              value={weekCount}
              onChange={(value) => setWeekCount(value as WeekCount)}
            />
          </FilterGroup>
          <FilterGroup label="Starts">
            <Input
              type="date"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
              disabled={weekCount === "all"}
              aria-label="Staffing period start date"
              className="h-8 text-xs"
            />
          </FilterGroup>
          <FilterGroup label="PM">
            <FilterSelect value={pmFilter} onChange={setPmFilter} label="All PMs" options={pmOptions} />
          </FilterGroup>
          <FilterGroup label="Customer">
            <FilterSelect value={customerFilter} onChange={setCustomerFilter} label="All customers" options={customerOptions} />
          </FilterGroup>
          <FilterGroup label="Role">
            <FilterSelect value={roleFilter} onChange={setRoleFilter} label="All roles" options={roleOptions} />
          </FilterGroup>
          <FilterGroup label="Search">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#a1a1aa]" aria-hidden="true" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Project, customer, role..."
                aria-label="Search staffing demand"
                className="h-8 pl-8 text-xs"
              />
            </div>
          </FilterGroup>
        </div>

        {visibleError ? (
          <div className="border-t border-[#fed7aa] bg-[#fff7ed] px-4 py-3 text-xs text-[#9a3412] dark:border-[#7c2d12] dark:bg-[#431407] dark:text-[#fed7aa]">
            Could not load staffing demand: {visibleError}
          </div>
        ) : null}
        {!client && fallbackRows.length ? (
          <div className="border-t border-[#bfdbfe] bg-[#eff6ff] px-4 py-3 text-xs font-semibold text-[#1d4ed8] dark:border-[#1e3a8a] dark:bg-[#172554] dark:text-[#bfdbfe]">
            Demo mode: this view is using estimates saved in this browser. Connect Supabase env vars for all PM estimates.
          </div>
        ) : null}
      </div>

      <section className="mb-4 overflow-hidden rounded-lg border border-[#d4d4d8] bg-white dark:border-[#27272a] dark:bg-[#131316]">
        <SectionHeader
          icon={<UsersRound className="size-4" aria-hidden="true" />}
          title="Role demand by week"
          detail="Large numbers are peak daily headcount. Project counts show how many estimates need the role that week."
        />
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs" style={{ minWidth: 350 + planning.weeks.length * 118 }}>
            <thead className="bg-[#fafafa] text-[9px] font-bold uppercase text-[#71717a] dark:bg-[#18181b]">
              <tr>
                <th className="sticky left-0 z-10 w-[190px] border-b border-r border-[#e4e4e7] bg-[#fafafa] px-3 py-2 dark:border-[#27272a] dark:bg-[#18181b]">Role</th>
                <th className="w-[64px] border-b border-[#e4e4e7] px-2 py-2 text-right dark:border-[#27272a]">Peak</th>
                {planning.weeks.map((week) => (
                  <th key={week.key} className="w-[118px] border-b border-l border-[#e4e4e7] px-2 py-2 text-center normal-case dark:border-[#27272a]">
                    <span className="text-[10px] font-extrabold text-[#3f3f46] dark:text-[#d4d4d8]">{week.label}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading && !sourceRows.length ? (
                <EmptyRow colSpan={2 + planning.weeks.length} label="Loading staffing demand..." />
              ) : planning.roles.length ? planning.roles.map((role) => (
                <tr key={role.roleGroup} className="hover:bg-[#fafafa] dark:hover:bg-[#18181b]">
                  <td className="sticky left-0 z-10 border-b border-r border-[#f0f0f2] bg-white px-3 py-2.5 dark:border-[#27272a] dark:bg-[#131316]">
                    <div className="font-extrabold text-[#18181b] dark:text-[#f4f4f5]">{role.roleGroup}</div>
                    <div className="mt-0.5 text-[10px] text-[#71717a]">{role.staffDays} staff-days · {projectCountLabel(role.projectCount)}</div>
                  </td>
                  <td className="border-b border-[#f0f0f2] px-2 py-2.5 text-right text-sm font-extrabold tabular-nums dark:border-[#27272a]">{role.peak}</td>
                  {role.weeks.map((cell) => (
                    <RoleWeekCell
                      key={cell.weekKey}
                      cell={cell}
                      selected={selectedCell?.roleGroup === role.roleGroup && selectedCell.weekKey === cell.weekKey}
                      onSelect={() => setSelectedCell((current) =>
                        current?.roleGroup === role.roleGroup && current.weekKey === cell.weekKey
                          ? null
                          : { roleGroup: role.roleGroup, weekKey: cell.weekKey }
                      )}
                    />
                  ))}
                </tr>
              )) : (
                <EmptyRow
                  colSpan={2 + planning.weeks.length}
                  label={sourceRows.length ? "No staffed roles match these filters and dates." : "No estimates found."}
                />
              )}
            </tbody>
          </table>
        </div>

        {selectedCell && detail && detailWeek ? (
          <div className="border-t border-[#d4d4d8] bg-[#fafafa] px-4 py-3 dark:border-[#27272a] dark:bg-[#18181b]">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <span className="text-xs font-extrabold text-[#18181b] dark:text-[#f4f4f5]">{selectedCell.roleGroup}</span>
                <span className="ml-2 text-[11px] text-[#71717a]">{detailWeek.label}</span>
              </div>
              <div className="text-[11px] font-bold text-[#52525b] dark:text-[#d4d4d8]">
                Peak {detail.peak} · {detail.projectCount} projects · {detail.staffDays} staff-days
              </div>
            </div>
            <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
              {detail.days.map((day) => (
                <div key={day.date} className="grid grid-cols-[90px_42px_1fr] items-start gap-2 border-t border-[#e4e4e7] py-2 text-[11px] dark:border-[#27272a]">
                  <div className="font-bold text-[#3f3f46] dark:text-[#d4d4d8]">{formatLongDate(day.date)}</div>
                  <div className="text-right text-sm font-extrabold tabular-nums">{day.total}</div>
                  <div className="text-[#71717a]">{day.projects.map((project) => project.label).join(" · ")}</div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      <section className="mb-4 overflow-hidden rounded-lg border border-[#d4d4d8] bg-white dark:border-[#27272a] dark:bg-[#131316]">
        <SectionHeader
          icon={<AlertTriangle className="size-4" aria-hidden="true" />}
          title="Role overlap"
          detail="Dates where two or more projects need the same role. Available headcount is not configured, so these are review points rather than confirmed shortages."
          action={(
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-[#71717a]">{planning.overlaps.length} role-date overlaps</span>
              {planning.overlaps.length > 12 ? (
                <Button size="sm" variant="outline" className="h-7 text-[10px]" onClick={() => setShowAllOverlaps((value) => !value)}>
                  {showAllOverlaps ? "Show first 12" : "Show all"}
                </Button>
              ) : null}
            </div>
          )}
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-xs">
            <thead className="bg-[#fafafa] text-[9px] font-bold uppercase text-[#71717a] dark:bg-[#18181b]">
              <tr>
                <th className="border-b border-[#e4e4e7] px-3 py-2 dark:border-[#27272a]">Date</th>
                <th className="border-b border-[#e4e4e7] px-3 py-2 dark:border-[#27272a]">Role</th>
                <th className="border-b border-[#e4e4e7] px-3 py-2 text-right dark:border-[#27272a]">Needed</th>
                <th className="border-b border-[#e4e4e7] px-3 py-2 text-right dark:border-[#27272a]">Projects</th>
                <th className="border-b border-[#e4e4e7] px-3 py-2 dark:border-[#27272a]">Contributing projects</th>
              </tr>
            </thead>
            <tbody>
              {visibleOverlaps.length ? visibleOverlaps.map((overlap) => (
                <tr key={`${overlap.date}-${overlap.roleGroup}`} className="hover:bg-[#fafafa] dark:hover:bg-[#18181b]">
                  <td className="border-b border-[#f0f0f2] px-3 py-2.5 font-bold dark:border-[#27272a]">{formatLongDate(overlap.date)}</td>
                  <td className="border-b border-[#f0f0f2] px-3 py-2.5 dark:border-[#27272a]">{overlap.roleGroup}</td>
                  <td className="border-b border-[#f0f0f2] px-3 py-2.5 text-right text-sm font-extrabold tabular-nums dark:border-[#27272a]">{overlap.total}</td>
                  <td className="border-b border-[#f0f0f2] px-3 py-2.5 text-right font-bold tabular-nums dark:border-[#27272a]">{overlap.projectCount}</td>
                  <td className="border-b border-[#f0f0f2] px-3 py-2.5 text-[#71717a] dark:border-[#27272a]">
                    {overlap.projects.map((project) => `${project.label} (${project.total})`).join(" · ")}
                  </td>
                </tr>
              )) : (
                <EmptyRow colSpan={5} label="No same-role project overlaps in this period." />
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="overflow-hidden rounded-lg border border-[#d4d4d8] bg-white dark:border-[#27272a] dark:bg-[#131316]">
        <SectionHeader
          icon={<CalendarRange className="size-4" aria-hidden="true" />}
          title="Project timeline"
          detail="Weekly project demand. Each cell is the project's peak daily headcount for that week."
        />
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs" style={{ minWidth: 420 + planning.weeks.length * 92 }}>
            <thead className="bg-[#fafafa] text-[9px] font-bold uppercase text-[#71717a] dark:bg-[#18181b]">
              <tr>
                <th className="sticky left-0 z-10 w-[290px] border-b border-r border-[#e4e4e7] bg-[#fafafa] px-3 py-2 dark:border-[#27272a] dark:bg-[#18181b]">Project</th>
                {planning.weeks.map((week) => (
                  <th key={week.key} className="w-[92px] border-b border-l border-[#e4e4e7] px-2 py-2 text-center normal-case dark:border-[#27272a]">
                    <span className="text-[10px] font-extrabold text-[#3f3f46] dark:text-[#d4d4d8]">{week.label}</span>
                  </th>
                ))}
                <th className="w-[64px] border-b border-[#e4e4e7] px-2 py-2 text-right dark:border-[#27272a]">Peak</th>
                <th className="w-[72px] border-b border-[#e4e4e7] px-2 py-2 text-right dark:border-[#27272a]">Staff-days</th>
              </tr>
            </thead>
            <tbody>
              {planning.projects.length ? planning.projects.map((project) => (
                <tr key={project.key} className="hover:bg-[#fafafa] dark:hover:bg-[#18181b]">
                  <td className="sticky left-0 z-10 border-b border-r border-[#f0f0f2] bg-white px-3 py-2.5 dark:border-[#27272a] dark:bg-[#131316]">
                    <div className="font-extrabold text-[#18181b] dark:text-[#f4f4f5]">{project.projectCode || "No project ID"}</div>
                    <div className="mt-0.5 text-[10px] font-semibold text-[#71717a]">
                      {project.customerName} · {project.projectName || project.optionName} · {formatDateRange(project.startDate, project.endDate)}
                    </div>
                  </td>
                  {project.weeks.map((cell) => (
                    <ProjectWeekCell key={cell.weekKey} cell={cell} />
                  ))}
                  <td className="border-b border-[#f0f0f2] px-2 py-2.5 text-right text-sm font-extrabold tabular-nums dark:border-[#27272a]">{project.peak}</td>
                  <td className="border-b border-[#f0f0f2] px-2 py-2.5 text-right font-bold tabular-nums dark:border-[#27272a]">{project.total}</td>
                </tr>
              )) : (
                <EmptyRow colSpan={3 + planning.weeks.length} label="No staffed projects in this period." />
              )}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  )
}

function RoleWeekCell({
  cell,
  selected,
  onSelect,
}: {
  cell: StaffingPlanningCell
  selected: boolean
  onSelect: () => void
}) {
  return (
    <td className="border-b border-l border-[#f0f0f2] p-1.5 text-center dark:border-[#27272a]">
      {cell.peak ? (
        <button
          type="button"
          onClick={onSelect}
          aria-pressed={selected}
          title={`Peak ${cell.peak}; ${cell.projectCount} projects; ${cell.staffDays} staff-days`}
          className={cn(
            "flex h-12 w-full min-w-[92px] flex-col items-center justify-center rounded border transition",
            pressureTone(cell.concurrentProjects),
            selected && "ring-2 ring-[#18181b] ring-offset-1 dark:ring-[#f4f4f5] dark:ring-offset-[#131316]"
          )}
        >
          <span className="text-base font-extrabold tabular-nums">{cell.peak}</span>
          <span className="text-[9px] font-bold">{cell.projectCount} {cell.projectCount === 1 ? "project" : "projects"}</span>
        </button>
      ) : (
        <span className="text-[#d4d4d8] dark:text-[#3f3f46]">-</span>
      )}
    </td>
  )
}

function ProjectWeekCell({ cell }: { cell: StaffingPlanningCell }) {
  return (
    <td className="border-b border-l border-[#f0f0f2] px-2 py-2.5 text-center dark:border-[#27272a]">
      {cell.peak ? (
        <span
          className={cn(
            "inline-flex h-7 min-w-8 items-center justify-center rounded px-2 text-[11px] font-extrabold tabular-nums",
            demandTone(cell.peak)
          )}
          title={`${cell.staffDays} staff-days`}
        >
          {cell.peak}
        </span>
      ) : (
        <span className="text-[#d4d4d8] dark:text-[#3f3f46]">-</span>
      )}
    </td>
  )
}

function FilterGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <span className="mb-1 block text-[9px] font-bold uppercase text-[#71717a]">{label}</span>
      {children}
    </div>
  )
}

function SegmentedButtons({
  items,
  value,
  onChange,
}: {
  items: Array<{ value: string | number; label: string }>
  value: string | number
  onChange: (value: string | number) => void
}) {
  return (
    <div className="flex h-8 items-center gap-0.5 rounded-md border border-[#e4e4e7] bg-[#fafafa] p-0.5 dark:border-[#27272a] dark:bg-[#111113]">
      {items.map((item) => (
        <button
          key={String(item.value)}
          type="button"
          aria-pressed={value === item.value}
          onClick={() => onChange(item.value)}
          className={cn(
            "h-6 whitespace-nowrap rounded px-2 text-[10px] font-bold transition",
            value === item.value
              ? "bg-[#18181b] text-white dark:bg-[#f4f4f5] dark:text-[#18181b]"
              : "text-[#71717a] hover:bg-white hover:text-[#27272a] dark:hover:bg-[#27272a] dark:hover:text-[#f4f4f5]"
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}

function FilterSelect({
  value,
  onChange,
  label,
  options,
}: {
  value: string
  onChange: (value: string) => void
  label: string
  options: Array<{ value: string; label: string }>
}) {
  return (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      aria-label={label}
      className="h-8 w-full rounded-md border border-[#e4e4e7] bg-white px-2 text-xs font-semibold text-[#3f3f46] outline-none focus:border-[#a1a1aa] dark:border-[#3f3f46] dark:bg-[#18181b] dark:text-[#e4e4e7]"
    >
      <option value="all">{label}</option>
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  )
}

function SectionHeader({
  icon,
  title,
  detail,
  action,
}: {
  icon: React.ReactNode
  title: string
  detail: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#e4e4e7] px-3 py-2.5 dark:border-[#27272a]">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 text-[#52525b] dark:text-[#d4d4d8]">{icon}</span>
        <div>
          <h2 className="text-xs font-extrabold text-[#18181b] dark:text-[#f4f4f5]">{title}</h2>
          <p className="mt-0.5 text-[10px] text-[#71717a]">{detail}</p>
        </div>
      </div>
      {action}
    </div>
  )
}

function StaffingMetric({ label, value, detail, strong = false }: { label: string; value: number; detail: string; strong?: boolean }) {
  return (
    <div className={cn(
      "rounded-lg border px-3 py-2.5",
      strong
        ? "border-[#18181b] bg-[#18181b] text-white dark:border-[#f4f4f5] dark:bg-[#f4f4f5] dark:text-[#18181b]"
        : "border-[#d4d4d8] bg-white dark:border-[#27272a] dark:bg-[#131316]"
    )}>
      <div className={cn("text-[9px] font-bold uppercase", strong ? "text-white/60 dark:text-[#52525b]" : "text-[#a1a1aa]")}>{label}</div>
      <div className="mt-1 text-lg font-extrabold tabular-nums">{value}</div>
      <div className={cn("mt-0.5 text-[10px] font-semibold", strong ? "text-white/60 dark:text-[#52525b]" : "text-[#71717a]")}>{detail}</div>
    </div>
  )
}

function EmptyRow({ colSpan, label }: { colSpan: number; label: string }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-4 py-10 text-center text-xs text-[#71717a]">{label}</td>
    </tr>
  )
}

function pressureTone(concurrentProjects: number) {
  if (concurrentProjects >= 3) return "border-[#fecaca] bg-[#fef2f2] text-[#991b1b] dark:border-[#7f1d1d] dark:bg-[#450a0a] dark:text-[#fecaca]"
  if (concurrentProjects >= 2) return "border-[#fed7aa] bg-[#fff7ed] text-[#9a3412] dark:border-[#7c2d12] dark:bg-[#431407] dark:text-[#fed7aa]"
  return "border-[#bfdbfe] bg-[#eff6ff] text-[#1d4ed8] dark:border-[#1e3a8a] dark:bg-[#172554] dark:text-[#bfdbfe]"
}

function demandTone(total: number) {
  if (total >= 12) return "bg-[#fee2e2] text-[#991b1b] dark:bg-[#7f1d1d] dark:text-[#fecaca]"
  if (total >= 6) return "bg-[#ffedd5] text-[#9a3412] dark:bg-[#7c2d12] dark:text-[#fed7aa]"
  if (total >= 3) return "bg-[#dcfce7] text-[#166534] dark:bg-[#14532d] dark:text-[#bbf7d0]"
  return "bg-[#dbeafe] text-[#1d4ed8] dark:bg-[#1e3a8a] dark:text-[#bfdbfe]"
}

function uniqueOptions(options: Array<{ value: string; label: string }>) {
  return [...new Map(options.map((option) => [option.value, option])).values()]
    .sort((left, right) => left.label.localeCompare(right.label))
}

function ownerKey(row: AdminEstimateOverview) {
  return row.ownerId || row.ownerEmail || row.ownerName || "unknown-owner"
}

function customerKey(row: AdminEstimateOverview) {
  return row.customerId || row.customerName || "unknown-customer"
}

function projectCountLabel(count: number) {
  return `${count} ${count === 1 ? "project" : "projects"}`
}

function currentWeekStart() {
  const date = new Date()
  const day = date.getDay()
  date.setDate(date.getDate() + (day === 0 ? -6 : 1 - day))
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-")
}

function formatLongDate(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(date)
}

function formatDateRange(startDate: string, endDate: string) {
  if (!startDate || !endDate) return "No dates"
  return `${formatLongDate(startDate)} - ${formatLongDate(endDate)}`
}

function errorMessage(error: unknown) {
  if (error instanceof Error && error.message.trim()) return error.message
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") return error.message
  return "Unknown error"
}
