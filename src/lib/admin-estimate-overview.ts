export type AdminEstimateOverview = {
  id: string
  clientDraftId: string
  ownerId: string
  ownerName: string
  ownerEmail: string
  customerId: string
  customerName: string
  projectRecordId: string
  projectCode: string
  projectName: string
  projectStatus: "active" | "archived"
  startDate: string
  endDate: string
  market: string
  optionName: string
  status: string
  currency: "USD" | "GBP"
  total: number
  revisionCount: number
  estimateDocument: unknown
  staffingAssignments: AdminStaffingAssignment[]
  monthlyValueAllocations?: AdminMonthlyValueAllocation[]
  updatedAt: string
}

export type AdminMonthlyValueAllocation = {
  monthKey: string
  amount: number
}

export type AdminStaffingAssignment = {
  date: string
  areaId: string
  areaName: string
  areaCode: string
  roleId: string
  roleName: string
  roleGroup: string
  workCode: "TR" | "OS"
}

export type AdminEstimateRow = {
  id: string
  client_draft_id: string | null
  project_record_id: string | null
  customer_id: string
  created_by: string | null
  option_name: string | null
  project_id: string | null
  project_name: string | null
  start_date: string | null
  end_date: string | null
  status: string
  totals_snapshot: unknown
  estimate?: unknown
  created_at: string
  updated_at: string
}

const ADMIN_ESTIMATE_SUMMARY_COLUMNS = [
  "id",
  "client_draft_id",
  "project_record_id",
  "customer_id",
  "created_by",
  "option_name",
  "project_id",
  "project_name",
  "start_date",
  "end_date",
  "status",
  "totals_snapshot",
  "created_at",
  "updated_at",
]

export function adminEstimateSelect(includeDocuments: boolean) {
  return [...ADMIN_ESTIMATE_SUMMARY_COLUMNS, ...(includeDocuments ? ["estimate"] : [])].join(",")
}

export type AdminProjectRow = {
  id: string
  customer_id: string
  project_code: string | null
  name: string
  status: string
  market: string
  start_date: string | null
  end_date: string | null
}

export type AdminProfileRow = {
  id: string
  email: string
  full_name: string | null
}

export type AdminCustomerRow = {
  id: string
  name: string
}

export function buildAdminEstimateOverview(
  estimates: AdminEstimateRow[],
  projects: AdminProjectRow[],
  profiles: AdminProfileRow[],
  customers: AdminCustomerRow[]
): AdminEstimateOverview[] {
  const projectsById = new Map(projects.map((project) => [project.id, project]))
  const profilesById = new Map(profiles.map((profile) => [profile.id, profile]))
  const customersById = new Map(customers.map((customer) => [customer.id, customer]))

  return estimates
    .map((estimate): AdminEstimateOverview => {
      const project = estimate.project_record_id ? projectsById.get(estimate.project_record_id) : undefined
      const profile = estimate.created_by ? profilesById.get(estimate.created_by) : undefined
      const document = recordValue(estimate.estimate)
      const draft = recordValue(document.draft)
      const priceBookSnapshot = recordValue(draft.priceBookSnapshot)
      const revisions = Array.isArray(document.versions) ? document.versions.length : 0
      const totals = recordValue(estimate.totals_snapshot)
      const customerId = project?.customer_id ?? estimate.customer_id
      const ownerEmail = textValue(profile?.email)
      const market = textValue(project?.market, textValue(draft.market, "US"))
      const startDate = textValue(project?.start_date, textValue(estimate.start_date, textValue(draft.startDate)))
      const endDate = textValue(project?.end_date, textValue(estimate.end_date, textValue(draft.endDate)))
      const staffingAssignments = buildStaffingAssignmentsFromDraft(
        draft,
        textValue(draft.startDate, startDate),
        textValue(draft.endDate, endDate)
      )

      return {
        id: estimate.id,
        clientDraftId: textValue(estimate.client_draft_id, estimate.id),
        ownerId: textValue(estimate.created_by),
        ownerName: textValue(profile?.full_name, ownerEmail || "Unknown owner"),
        ownerEmail,
        customerId,
        customerName: textValue(customersById.get(customerId)?.name, "Unknown customer"),
        projectRecordId: textValue(project?.id),
        projectCode: textValue(project?.project_code, textValue(estimate.project_id, textValue(draft.projectId, "No project ID"))),
        projectName: textValue(project?.name, textValue(estimate.project_name, textValue(draft.projectName, "Untitled project"))),
        projectStatus: project?.status === "archived" ? "archived" : "active",
        startDate,
        endDate,
        market,
        optionName: textValue(estimate.option_name, "Option"),
        status: textValue(estimate.status, "draft"),
        currency: priceBookSnapshot.currency === "GBP" || (priceBookSnapshot.currency !== "USD" && market === "UK") ? "GBP" : "USD",
        total: numberValue(totals.eventTotal),
        revisionCount: revisions,
        estimateDocument: estimate.estimate ?? null,
        staffingAssignments,
        updatedAt: estimate.updated_at,
      }
    })
    .sort((left, right) => timestamp(right.updatedAt) - timestamp(left.updatedAt))
}

export function buildStaffingAssignmentsFromDraft(draftValue: unknown, startDate: string, endDate: string): AdminStaffingAssignment[] {
  const draft = recordValue(draftValue)
  if (!isISODate(startDate) || !isISODate(endDate)) return []
  // Keep the forecast aligned with the estimator's one-year event window.
  const dayCount = Math.min(daysBetweenInclusive(startDate, endDate), 365)
  if (dayCount <= 0) return []

  const areas = Array.isArray(draft.areas) ? draft.areas : []
  const codesByArea = recordValue(draft.codes)
  const assignments: AdminStaffingAssignment[] = []

  areas.forEach((rawArea, areaIndex) => {
    const area = recordValue(rawArea)
    const areaId = textValue(area.id, `area-${areaIndex}`)
    const areaName = textValue(area.name, "Area")
    const areaCode = textValue(area.code, areaName)
    const areaCodes = recordValue(codesByArea[areaId])
    const positions = Array.isArray(area.positions) ? area.positions : []

    positions.forEach((rawRole, rowIndex) => {
      const role = recordValue(rawRole)
      const roleName = textValue(role.name, "Staff")
      const roleId = textValue(role.id, `${areaId}-${rowIndex}`)

      for (let day = 0; day < dayCount; day += 1) {
        const workCode = normalizeWorkCode(areaCodes[`${rowIndex}_${day}`])
        if (!workCode) continue

        assignments.push({
          date: addDaysISO(startDate, day),
          areaId,
          areaName,
          areaCode,
          roleId,
          roleName,
          roleGroup: staffingRoleGroup(roleName),
          workCode,
        })
      }
    })
  })

  return assignments
}

export function staffingRoleGroup(roleName: string) {
  const value = roleName.toLowerCase()
  // "vip" must match as its own word so unrelated titles are not swept into VIP roles.
  const execTier = /\bvip\b/.test(value)
  if (value.includes("project manager")) return "PM"
  if (value.includes("network") && value.includes("lead")) return "Network Lead"
  if (value.includes("network")) return "Network Tech"
  if (execTier && value.includes("lead")) return "VIP Lead"
  if (execTier) return "VIP Tech"
  if (value.includes("lead technician") || value.includes("lead tech")) return "Lead Tech"
  if (value.includes("technician") || value.includes("tech")) return "Tech"
  if (value.includes("inventory")) return "Inventory"
  return roleName
}

function normalizeWorkCode(value: unknown): "TR" | "OS" | null {
  if (value === "TR" || value === "FLYK") return "TR"
  if (value === "OS" || value === "OSK") return "OS"
  return null
}

function isISODate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`))
}

function addDaysISO(startDate: string, days: number) {
  const date = new Date(`${startDate}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function daysBetweenInclusive(startDate: string, endDate: string) {
  const start = Date.parse(`${startDate}T00:00:00.000Z`)
  const end = Date.parse(`${endDate}T00:00:00.000Z`)
  const diff = Math.round((end - start) / 86_400_000)
  return diff < 0 ? 0 : diff + 1
}

function recordValue(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function textValue(value: unknown, fallback = "") {
  return typeof value === "string" && value.trim() ? value.trim() : fallback
}

function numberValue(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0
}

function timestamp(value: string) {
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : 0
}
