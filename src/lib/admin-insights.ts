import type { AdminEstimateOverview } from "@/lib/admin-estimate-overview"

export type ForecastStatus = "draft" | "review" | "sent" | "closed" | "void" | string
export type FinancialForecastFilter = "review" | "draft" | "all"
const UNDATED_FORECAST_MONTH_KEY = "undated"

export type ForecastMonth = {
  key: string
  label: string
  total: number
  reviewLocked: number
  draft: number
  projectCount: number
  customers: Array<{ name: string; total: number }>
}

export type ForecastSummary = {
  total: number
  reviewLocked: number
  draft: number
  projectCount: number
  customerCount: number
  byMonth: ForecastMonth[]
  byCustomer: Array<{
    name: string
    total: number
    reviewLocked: number
    draft: number
    projects: number
  }>
}

export type StaffingDateDemand = {
  date: string
  label: string
  total: number
  roles: Array<{ roleGroup: string; total: number }>
  projects: Array<{ key: string; label: string; total: number }>
}

export type StaffingProjectDemand = {
  key: string
  customerName: string
  projectCode: string
  projectName: string
  optionName: string
  status: string
  startDate: string
  endDate: string
  total: number
  peak: number
  roles: Array<{ roleGroup: string; total: number }>
  byDate: StaffingDateDemand[]
}

export type StaffingRoleDemand = {
  roleGroup: string
  total: number
  peak: number
  projectCount: number
}

export type StaffingForecastSummary = {
  totalStaffDays: number
  peakStaff: number
  peakDate: string
  projectCount: number
  roleCount: number
  dates: StaffingDateDemand[]
  roles: StaffingRoleDemand[]
  projects: StaffingProjectDemand[]
}

export type StaffingPlanningWeek = {
  key: string
  startDate: string
  endDate: string
  label: string
}

export type StaffingPlanningDay = {
  date: string
  label: string
  total: number
  projectCount: number
  projects: Array<{ key: string; label: string; total: number }>
}

export type StaffingPlanningCell = {
  weekKey: string
  peak: number
  staffDays: number
  projectCount: number
  concurrentProjects: number
  days: StaffingPlanningDay[]
}

export type StaffingPlanningRole = {
  roleGroup: string
  peak: number
  staffDays: number
  projectCount: number
  weeks: StaffingPlanningCell[]
}

export type StaffingPlanningProject = Omit<StaffingProjectDemand, "byDate"> & {
  weeks: StaffingPlanningCell[]
}

export type StaffingOverlap = {
  date: string
  label: string
  roleGroup: string
  total: number
  projectCount: number
  projects: Array<{ key: string; label: string; total: number }>
}

export type StaffingPlanningView = {
  peakStaff: number
  peakDate: string
  concurrentProjects: number
  concurrentDate: string
  overlapDayCount: number
  projectCount: number
  weeks: StaffingPlanningWeek[]
  roles: StaffingPlanningRole[]
  projects: StaffingPlanningProject[]
  overlaps: StaffingOverlap[]
}

export type StaffingPlanningOptions = {
  startDate?: string
  weekCount?: number | "all"
  roleGroup?: string
}

export function buildFinancialForecast(
  rows: AdminEstimateOverview[],
  filter: FinancialForecastFilter = "all"
): ForecastSummary {
  const eligibleRows = rows.filter((row) => row.projectStatus !== "archived" && !isExcludedFinancialStatus(row.status))
  const optionsByProject = new Map<string, AdminEstimateOverview[]>()
  for (const row of eligibleRows) {
    const projectKey = financialProjectKey(row)
    const projectOptions = optionsByProject.get(projectKey) ?? []
    projectOptions.push(row)
    optionsByProject.set(projectKey, projectOptions)
  }

  const representativeProjects = [...optionsByProject.values()]
    .map((options) => ({
      representative: options.reduce((incumbent, candidate) =>
        isPreferredFinancialOption(candidate, incumbent) ? candidate : incumbent
      ),
    }))
    .filter(({ representative }) => matchesFinancialFilter(representative, filter))

  const customers = new Set<string>()
  const monthMap = new Map<string, ForecastMonth>()
  const customerMap = new Map<string, {
    name: string
    total: number
    reviewLocked: number
    draft: number
    projects: number
  }>()

  let total = 0
  let reviewLocked = 0
  let draft = 0

  for (const { representative: row } of representativeProjects) {
    const amount = finiteMoney(row.total)
    const customer = row.customerName || "Unknown customer"
    const draftAmount = isDraftFinancialStatus(row.status) ? amount : 0
    const reviewLockedAmount = draftAmount ? 0 : amount

    total += amount
    reviewLocked += reviewLockedAmount
    draft += draftAmount
    customers.add(customer)

    for (const allocation of financialMonthAllocations(row)) {
      const month = monthMap.get(allocation.monthKey) ?? emptyForecastMonth(allocation.monthKey)
      const allocationDraft = isDraftFinancialStatus(row.status) ? allocation.amount : 0
      const allocationActive = allocationDraft ? 0 : allocation.amount

      month.total += allocation.amount
      month.reviewLocked += allocationActive
      month.draft += allocationDraft
      month.projectCount += 1

      const monthCustomer = month.customers.find((entry) => entry.name === customer)
      if (monthCustomer) monthCustomer.total += allocation.amount
      else month.customers.push({ name: customer, total: allocation.amount })
      monthMap.set(allocation.monthKey, month)
    }

    const customerEntry = customerMap.get(customer) ?? {
      name: customer,
      total: 0,
      reviewLocked: 0,
      draft: 0,
      projects: 0,
    }
    customerEntry.total += amount
    customerEntry.reviewLocked += reviewLockedAmount
    customerEntry.draft += draftAmount
    customerEntry.projects += 1
    customerMap.set(customer, customerEntry)
  }

  const byMonth = [...monthMap.values()]
    .map((month) => ({
      ...month,
      total: roundMoney(month.total),
      reviewLocked: roundMoney(month.reviewLocked),
      draft: roundMoney(month.draft),
      customers: month.customers
        .map((entry) => ({ ...entry, total: roundMoney(entry.total) }))
        .sort((left, right) => right.total - left.total),
    }))
    .sort((left, right) => left.key.localeCompare(right.key))

  return {
    total: roundMoney(total),
    reviewLocked: roundMoney(reviewLocked),
    draft: roundMoney(draft),
    projectCount: representativeProjects.length,
    customerCount: customers.size,
    byMonth,
    byCustomer: [...customerMap.values()]
      .map((entry) => ({
        ...entry,
        total: roundMoney(entry.total),
        reviewLocked: roundMoney(entry.reviewLocked),
        draft: roundMoney(entry.draft),
      }))
      .sort((left, right) => right.total - left.total),
  }
}

export function forecastMonthKey(row: AdminEstimateOverview) {
  const date = validDate(row.endDate) ?? validDate(row.startDate) ?? validDate(row.updatedAt)
  if (!date) return UNDATED_FORECAST_MONTH_KEY
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`
}

export function forecastCalendarYearTotal(months: ForecastMonth[], year: number) {
  if (!Number.isInteger(year)) return 0
  const startMonth = `${year}-01`
  const endMonth = `${year}-12`
  return roundMoney(months.reduce(
    (sum, month) => month.key >= startMonth && month.key <= endMonth ? sum + month.total : sum,
    0
  ))
}

export function financialMonthAllocations(row: AdminEstimateOverview) {
  const fallbackMonth = forecastMonthKey(row)
  const grouped = new Map<string, number>()
  for (const allocation of row.monthlyValueAllocations ?? []) {
    if (!/^\d{4}-\d{2}$/.test(allocation.monthKey) && allocation.monthKey !== UNDATED_FORECAST_MONTH_KEY) continue
    if (!Number.isFinite(allocation.amount)) continue
    grouped.set(allocation.monthKey, roundMoney((grouped.get(allocation.monthKey) ?? 0) + allocation.amount))
  }

  if (!grouped.size) return [{ monthKey: fallbackMonth, amount: finiteMoney(row.total) }]

  const allocatedTotal = roundMoney([...grouped.values()].reduce((sum, value) => sum + value, 0))
  const residual = roundMoney(finiteMoney(row.total) - allocatedTotal)
  if (Math.abs(residual) >= 0.005) {
    grouped.set(fallbackMonth, roundMoney((grouped.get(fallbackMonth) ?? 0) + residual))
  }

  return [...grouped.entries()]
    .map(([monthKey, amount]) => ({ monthKey, amount: roundMoney(amount) }))
    .filter((allocation) => Math.abs(allocation.amount) >= 0.005)
    .sort((left, right) => left.monthKey.localeCompare(right.monthKey))
}

export function buildStaffingForecast(rows: AdminEstimateOverview[]): StaffingForecastSummary {
  const activeRows = rows.filter((row) => row.projectStatus !== "archived" && !isExcludedFinancialStatus(row.status))
  const dateMap = new Map<string, MutableDateDemand>()
  const roleMap = new Map<string, MutableRoleDemand>()
  const projectMap = new Map<string, MutableProjectDemand>()

  // A project's options are alternatives, not additive demand. Use the same
  // active-then-highest-value rule as Estimate Value; options without staffing
  // never displace one that has a grid.
  const representativeByProject = new Map<string, AdminEstimateOverview>()
  for (const row of activeRows) {
    if (!row.staffingAssignments.length) continue
    const projectKey = staffingProjectKey(row)
    const incumbent = representativeByProject.get(projectKey)
    if (!incumbent || isPreferredStaffingOption(row, incumbent)) representativeByProject.set(projectKey, row)
  }

  for (const row of representativeByProject.values()) {
    const projectKey = staffingProjectKey(row)
    const projectLabel = `${row.projectCode || "No project ID"}${row.optionName ? ` · ${row.optionName}` : ""}`
    const project = projectMap.get(projectKey) ?? {
      key: projectKey,
      customerName: row.customerName,
      projectCode: row.projectCode,
      projectName: row.projectName,
      optionName: row.optionName,
      status: row.status,
      startDate: row.startDate,
      endDate: row.endDate,
      total: 0,
      peak: 0,
      roles: new Map<string, number>(),
      byDate: new Map<string, MutableDateDemand>(),
    }

    for (const assignment of row.staffingAssignments) {
      const roleGroup = assignment.roleGroup
      const date = assignment.date
      const day = dateMap.get(date) ?? emptyMutableDateDemand(date)
      const projectDay = project.byDate.get(date) ?? emptyMutableDateDemand(date)
      const role = roleMap.get(roleGroup) ?? { roleGroup, total: 0, peak: 0, projectKeys: new Set<string>() }

      day.total += 1
      addMapValue(day.roles, roleGroup, 1)
      addMapValue(day.projects, projectLabel, 1)
      projectDay.total += 1
      addMapValue(projectDay.roles, roleGroup, 1)
      addMapValue(projectDay.projects, projectLabel, 1)
      project.total += 1
      project.peak = Math.max(project.peak, projectDay.total)
      addMapValue(project.roles, roleGroup, 1)
      role.total += 1
      role.projectKeys.add(projectKey)

      dateMap.set(date, day)
      project.byDate.set(date, projectDay)
      roleMap.set(roleGroup, role)
    }

    projectMap.set(projectKey, project)
  }

  for (const day of dateMap.values()) {
    for (const [roleGroup, total] of day.roles) {
      const role = roleMap.get(roleGroup)
      if (role) role.peak = Math.max(role.peak, total)
    }
  }

  const dates = [...dateMap.values()].map(freezeDateDemand).sort((left, right) => left.date.localeCompare(right.date))
  const projects = [...projectMap.values()]
    .map((project) => ({
      key: project.key,
      customerName: project.customerName,
      projectCode: project.projectCode,
      projectName: project.projectName,
      optionName: project.optionName,
      status: project.status,
      startDate: project.startDate,
      endDate: project.endDate,
      total: project.total,
      peak: project.peak,
      roles: sortedRoleEntries(project.roles),
      byDate: [...project.byDate.values()].map(freezeDateDemand).sort((left, right) => left.date.localeCompare(right.date)),
    }))
    .sort((left, right) => left.startDate.localeCompare(right.startDate) || right.total - left.total)
  const roles = [...roleMap.values()]
    .map((role) => ({
      roleGroup: role.roleGroup,
      total: role.total,
      peak: role.peak,
      projectCount: role.projectKeys.size,
    }))
    .sort((left, right) => roleSortIndex(left.roleGroup) - roleSortIndex(right.roleGroup) || right.total - left.total)
  const peakDate = dates.reduce<StaffingDateDemand | null>((peak, day) => (!peak || day.total > peak.total ? day : peak), null)

  return {
    totalStaffDays: dates.reduce((sum, day) => sum + day.total, 0),
    peakStaff: peakDate?.total ?? 0,
    peakDate: peakDate?.date ?? "",
    projectCount: projects.length,
    roleCount: roles.length,
    dates,
    roles,
    projects,
  }
}

export function buildStaffingPlanningView(
  forecast: StaffingForecastSummary,
  options: StaffingPlanningOptions = {}
): StaffingPlanningView {
  const selectedRole = options.roleGroup?.trim() ?? ""
  const weeks = planningWeeks(forecast.dates, options)
  const firstDate = weeks[0]?.startDate ?? ""
  const lastDate = weeks.at(-1)?.endDate ?? ""
  const weekByDate = new Map<string, StaffingPlanningWeek>()

  for (const week of weeks) {
    for (let offset = 0; offset < 7; offset += 1) {
      weekByDate.set(addUtcDays(week.startDate, offset), week)
    }
  }

  const roleWeekMaps = new Map<string, Map<string, MutablePlanningCell>>()
  const projectWeekMaps = new Map<string, Map<string, MutablePlanningCell>>()
  const dayTotals = new Map<string, number>()
  const dayProjects = new Map<string, Set<string>>()
  const overlapMap = new Map<string, MutableOverlap>()

  for (const project of forecast.projects) {
    for (const day of project.byDate) {
      const week = weekByDate.get(day.date)
      if (!week || day.date < firstDate || day.date > lastDate) continue

      for (const role of day.roles) {
        if (selectedRole && role.roleGroup !== selectedRole) continue

        const roleWeeks = roleWeekMaps.get(role.roleGroup) ?? new Map<string, MutablePlanningCell>()
        const roleCell = roleWeeks.get(week.key) ?? emptyMutablePlanningCell(week.key)
        addPlanningDemand(roleCell, day.date, project, role.total)
        roleWeeks.set(week.key, roleCell)
        roleWeekMaps.set(role.roleGroup, roleWeeks)

        const overlapKey = `${day.date}:${role.roleGroup}`
        const overlap = overlapMap.get(overlapKey) ?? {
          date: day.date,
          roleGroup: role.roleGroup,
          total: 0,
          projects: new Map<string, { label: string; total: number }>(),
        }
        overlap.total += role.total
        addProjectDemand(overlap.projects, project, role.total)
        overlapMap.set(overlapKey, overlap)
      }

      const projectTotal = selectedRole
        ? day.roles.find((role) => role.roleGroup === selectedRole)?.total ?? 0
        : day.total
      if (!projectTotal) continue

      const projectWeeks = projectWeekMaps.get(project.key) ?? new Map<string, MutablePlanningCell>()
      const projectCell = projectWeeks.get(week.key) ?? emptyMutablePlanningCell(week.key)
      addPlanningDemand(projectCell, day.date, project, projectTotal)
      projectWeeks.set(week.key, projectCell)
      projectWeekMaps.set(project.key, projectWeeks)

      dayTotals.set(day.date, (dayTotals.get(day.date) ?? 0) + projectTotal)
      const projectKeys = dayProjects.get(day.date) ?? new Set<string>()
      projectKeys.add(project.key)
      dayProjects.set(day.date, projectKeys)
    }
  }

  const roles = [...roleWeekMaps.entries()]
    .map(([roleGroup, cells]) => {
      const roleWeeks = weeks.map((week) => freezePlanningCell(cells.get(week.key), week.key))
      const projectKeys = new Set(roleWeeks.flatMap((cell) => cell.days.flatMap((day) => day.projects.map((project) => project.key))))
      return {
        roleGroup,
        peak: Math.max(0, ...roleWeeks.map((cell) => cell.peak)),
        staffDays: roleWeeks.reduce((sum, cell) => sum + cell.staffDays, 0),
        projectCount: projectKeys.size,
        weeks: roleWeeks,
      }
    })
    .sort((left, right) => roleSortIndex(left.roleGroup) - roleSortIndex(right.roleGroup) || right.staffDays - left.staffDays)

  const projects = forecast.projects
    .filter((project) => projectWeekMaps.has(project.key))
    .map((project) => {
      const projectWeeks = weeks.map((week) => freezePlanningCell(projectWeekMaps.get(project.key)?.get(week.key), week.key))
      return {
        ...project,
        total: projectWeeks.reduce((sum, cell) => sum + cell.staffDays, 0),
        peak: Math.max(0, ...projectWeeks.map((cell) => cell.peak)),
        weeks: projectWeeks,
      }
    })
    .sort((left, right) => left.startDate.localeCompare(right.startDate) || right.total - left.total)

  const overlaps = [...overlapMap.values()]
    .filter((overlap) => overlap.projects.size >= 2)
    .map((overlap): StaffingOverlap => ({
      date: overlap.date,
      label: dateLabel(overlap.date),
      roleGroup: overlap.roleGroup,
      total: overlap.total,
      projectCount: overlap.projects.size,
      projects: [...overlap.projects.entries()]
        .map(([key, project]) => ({ key, label: project.label, total: project.total }))
        .sort((left, right) => right.total - left.total || left.label.localeCompare(right.label)),
    }))
    .sort((left, right) => left.date.localeCompare(right.date) || roleSortIndex(left.roleGroup) - roleSortIndex(right.roleGroup))

  const peakEntry = [...dayTotals.entries()].reduce<[string, number] | null>(
    (peak, entry) => (!peak || entry[1] > peak[1] ? entry : peak),
    null
  )
  const concurrentEntry = [...dayProjects.entries()].reduce<[string, Set<string>] | null>(
    (peak, entry) => (!peak || entry[1].size > peak[1].size ? entry : peak),
    null
  )

  return {
    peakStaff: peakEntry?.[1] ?? 0,
    peakDate: peakEntry?.[0] ?? "",
    concurrentProjects: concurrentEntry?.[1].size ?? 0,
    concurrentDate: concurrentEntry?.[0] ?? "",
    overlapDayCount: new Set(overlaps.map((overlap) => overlap.date)).size,
    projectCount: projects.length,
    weeks,
    roles,
    projects,
    overlaps,
  }
}

function emptyForecastMonth(key: string): ForecastMonth {
  return {
    key,
    label: monthLabel(key),
    total: 0,
    reviewLocked: 0,
    draft: 0,
    projectCount: 0,
    customers: [],
  }
}

type MutableDateDemand = {
  date: string
  label: string
  total: number
  roles: Map<string, number>
  projects: Map<string, number>
}

type MutableRoleDemand = {
  roleGroup: string
  total: number
  peak: number
  projectKeys: Set<string>
}

type MutableProjectDemand = {
  key: string
  customerName: string
  projectCode: string
  projectName: string
  optionName: string
  status: string
  startDate: string
  endDate: string
  total: number
  peak: number
  roles: Map<string, number>
  byDate: Map<string, MutableDateDemand>
}

type MutablePlanningCell = {
  weekKey: string
  staffDays: number
  days: Map<string, MutablePlanningDay>
}

type MutablePlanningDay = {
  total: number
  projects: Map<string, { label: string; total: number }>
}

type MutableOverlap = {
  date: string
  roleGroup: string
  total: number
  projects: Map<string, { label: string; total: number }>
}

const roleOrder = ["PM", "Lead Tech", "Tech", "Network Lead", "Network Tech", "VIP Lead", "VIP Tech", "Inventory"]

function emptyMutableDateDemand(date: string): MutableDateDemand {
  return {
    date,
    label: dateLabel(date),
    total: 0,
    roles: new Map(),
    projects: new Map(),
  }
}

function emptyMutablePlanningCell(weekKey: string): MutablePlanningCell {
  return {
    weekKey,
    staffDays: 0,
    days: new Map(),
  }
}

function addPlanningDemand(
  cell: MutablePlanningCell,
  date: string,
  project: StaffingProjectDemand,
  total: number
) {
  const day = cell.days.get(date) ?? { total: 0, projects: new Map() }
  day.total += total
  cell.staffDays += total
  addProjectDemand(day.projects, project, total)
  cell.days.set(date, day)
}

function addProjectDemand(
  projects: Map<string, { label: string; total: number }>,
  project: StaffingProjectDemand,
  total: number
) {
  const current = projects.get(project.key)
  projects.set(project.key, {
    label: `${project.projectCode || "No project ID"}${project.projectName ? ` · ${project.projectName}` : ""}`,
    total: (current?.total ?? 0) + total,
  })
}

function freezePlanningCell(cell: MutablePlanningCell | undefined, weekKey: string): StaffingPlanningCell {
  const days = cell ? [...cell.days.entries()]
    .map(([date, day]): StaffingPlanningDay => ({
      date,
      label: dateLabel(date),
      total: day.total,
      projectCount: day.projects.size,
      projects: [...day.projects.entries()]
        .map(([key, project]) => ({ key, label: project.label, total: project.total }))
        .sort((left, right) => right.total - left.total || left.label.localeCompare(right.label)),
    }))
    .sort((left, right) => left.date.localeCompare(right.date)) : []

  return {
    weekKey,
    peak: Math.max(0, ...days.map((day) => day.total)),
    staffDays: cell?.staffDays ?? 0,
    projectCount: new Set(days.flatMap((day) => day.projects.map((project) => project.key))).size,
    concurrentProjects: Math.max(0, ...days.map((day) => day.projectCount)),
    days,
  }
}

function planningWeeks(dates: StaffingDateDemand[], options: StaffingPlanningOptions): StaffingPlanningWeek[] {
  const requestedCount = options.weekCount ?? 12
  const sortedDates = dates.map((day) => day.date).filter((date) => validDate(date)).sort()
  const requestedStart = validDate(options.startDate ?? "") ? options.startDate! : ""
  const startDate = startOfUtcWeek(
    requestedCount === "all"
      ? sortedDates[0] ?? requestedStart
      : requestedStart || sortedDates[0] || toISODate(new Date())
  )
  if (!startDate) return []

  const weekCount = requestedCount === "all"
    ? sortedDates.length
      ? Math.floor(daysBetween(startDate, sortedDates.at(-1)!) / 7) + 1
      : 0
    : Math.max(1, Math.floor(requestedCount))

  return Array.from({ length: weekCount }, (_, index) => {
    const weekStart = addUtcDays(startDate, index * 7)
    const weekEnd = addUtcDays(weekStart, 6)
    return {
      key: weekStart,
      startDate: weekStart,
      endDate: weekEnd,
      label: weekRangeLabel(weekStart, weekEnd),
    }
  })
}

function freezeDateDemand(day: MutableDateDemand): StaffingDateDemand {
  return {
    date: day.date,
    label: day.label,
    total: day.total,
    roles: sortedRoleEntries(day.roles),
    projects: [...day.projects.entries()]
      .map(([key, total]) => ({ key, label: key, total }))
      .sort((left, right) => right.total - left.total || left.label.localeCompare(right.label)),
  }
}

function sortedRoleEntries(map: Map<string, number>) {
  return [...map.entries()]
    .map(([roleGroup, total]) => ({ roleGroup, total }))
    .sort((left, right) => roleSortIndex(left.roleGroup) - roleSortIndex(right.roleGroup) || right.total - left.total)
}

function roleSortIndex(roleGroup: string) {
  const index = roleOrder.indexOf(roleGroup)
  return index === -1 ? roleOrder.length : index
}

function addMapValue(map: Map<string, number>, key: string, value: number) {
  map.set(key, (map.get(key) ?? 0) + value)
}

function monthLabel(key: string) {
  if (key === UNDATED_FORECAST_MONTH_KEY) return "Undated"
  const [year, month] = key.split("-").map(Number)
  if (!year || !month) return key
  return new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(year, month - 1, 1)))
}

function dateLabel(value: string) {
  const date = validDate(value)
  if (!date) return value
  return new Intl.DateTimeFormat("en-US", { month: "numeric", day: "numeric", timeZone: "UTC" }).format(date)
}

function weekRangeLabel(startDate: string, endDate: string) {
  const start = validDate(startDate)
  const end = validDate(endDate)
  if (!start || !end) return startDate
  const startLabel = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(start)
  const endLabel = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(end)
  return `${startLabel}–${endLabel}`
}

function startOfUtcWeek(value: string) {
  const date = validDate(value)
  if (!date) return ""
  const day = date.getUTCDay()
  const mondayOffset = day === 0 ? -6 : 1 - day
  date.setUTCDate(date.getUTCDate() + mondayOffset)
  return toISODate(date)
}

function addUtcDays(value: string, days: number) {
  const date = validDate(value)
  if (!date) return value
  date.setUTCDate(date.getUTCDate() + days)
  return toISODate(date)
}

function daysBetween(startDate: string, endDate: string) {
  const start = validDate(startDate)
  const end = validDate(endDate)
  if (!start || !end) return 0
  return Math.floor((end.getTime() - start.getTime()) / 86_400_000)
}

function toISODate(value: Date) {
  return value.toISOString().slice(0, 10)
}

function validDate(value: string) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function finiteMoney(value: number) {
  return Number.isFinite(value) ? value : 0
}

function isExcludedFinancialStatus(status: ForecastStatus) {
  const value = String(status).toLowerCase()
  return value === "void" || value === "closed"
}

function isDraftFinancialStatus(status: ForecastStatus) {
  return String(status).toLowerCase() === "draft"
}

function matchesFinancialFilter(row: AdminEstimateOverview, filter: FinancialForecastFilter) {
  if (filter === "draft") return isDraftFinancialStatus(row.status)
  if (filter === "review") return !isDraftFinancialStatus(row.status)
  return true
}

function financialProjectKey(row: AdminEstimateOverview) {
  return row.projectRecordId || row.clientDraftId || row.id
}

function isPreferredFinancialOption(candidate: AdminEstimateOverview, incumbent: AdminEstimateOverview) {
  const candidateRank = isDraftFinancialStatus(candidate.status) ? 1 : 2
  const incumbentRank = isDraftFinancialStatus(incumbent.status) ? 1 : 2
  if (candidateRank !== incumbentRank) return candidateRank > incumbentRank
  const candidateTotal = finiteMoney(candidate.total)
  const incumbentTotal = finiteMoney(incumbent.total)
  if (candidateTotal !== incumbentTotal) return candidateTotal > incumbentTotal
  const candidateUpdated = validDate(candidate.updatedAt)?.getTime() ?? 0
  const incumbentUpdated = validDate(incumbent.updatedAt)?.getTime() ?? 0
  return candidateUpdated > incumbentUpdated
}

function staffingProjectKey(row: AdminEstimateOverview) {
  return row.projectRecordId || row.clientDraftId || row.id
}

function isPreferredStaffingOption(candidate: AdminEstimateOverview, incumbent: AdminEstimateOverview) {
  return isPreferredFinancialOption(candidate, incumbent)
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100
}
