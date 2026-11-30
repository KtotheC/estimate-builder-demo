"use client"

import * as React from "react"

import { ADMIN_CATALOG_STORAGE_KEY } from "@/lib/admin-catalog-storage"
import { buildStaffingAssignmentsFromDraft, type AdminEstimateOverview } from "@/lib/admin-estimate-overview"
import { isValidISODate, normalizeDateRange } from "@/lib/dates"
import { DEFAULT_EQUIPMENT_RATES, equipmentGroupForName, type EquipmentAssetOwner, type EquipmentRateOption } from "@/lib/equipment-catalog"
import {
  B_AND_O_EXPENSE_TAX_RATE,
  DEFAULT_EXPENSE_RATES,
  DEFAULT_MISCELLANEOUS_AMOUNTS,
  DEFAULT_TAX_RATES,
  buildEstimateTotals,
  codeKey,
  normalizeExpenseOverridesByArea,
  normalizeDraftTaxModel,
  normalizeExpenseRates,
  normalizeIspCircuits,
  normalizeMiscellaneousAmounts,
  roleRateForCode,
  roundCurrency,
  type Area,
  type Currency,
  type EquipmentLine,
  type ExpenseRateOverrides,
  type ExpenseRates,
  type PlanningCode,
  type PriceBook,
  type Role,
  type TaxModelVersion,
  type TaxRates,
  type WorkCode,
} from "@/lib/estimate-totals"
import { normalizeEstimateNote } from "@/lib/estimate-note"
import { estimateTaxesEnabled, normalizeUkQuoteNumber } from "@/lib/estimate-company-details"
import { jsonValuesEqual } from "@/lib/estimate-save-state"
import { normalizeInvoiceRecords, type InvoiceRecord } from "@/lib/invoice-lines"
import { isUuid } from "@/lib/estimate-sync-mapping"
import { parseMoneyInput } from "@/lib/money-input"
import {
  applyProjectFieldsToDraft,
  isDemoClientCustomer,
  optionLabelForIndex,
  projectFieldsEqual,
  projectFieldsFromDraft,
  projectRecordIdForDraft,
  type ProjectStatus,
} from "@/lib/project-options"
import { preserveCapturedRole, reRateRoleToLibrary } from "@/lib/role-rates"
import { getBrowserSupabaseClient } from "@/lib/supabase/browser"
import {
  listActivePriceBooks,
  loadPricingSnapshot,
  snapshotToDefaultTaxRates,
  snapshotToEnginePriceBook,
  snapshotToEquipmentRateOptions,
  snapshotToExpenseRates,
  snapshotToMarketEquipmentCatalogs,
  snapshotToMarketRoleLibraries,
  snapshotToRoleLibrary,
} from "@/lib/supabase/pricing"
import { cn } from "@/lib/utils"

export type ViewMode = "staff" | "planning" | "expenses" | "equipment" | "miscellaneous" | "breakdown" | "review" | "invoicing"

// Keep invoicing out of Estimate Builder while it moves to a standalone app.
// Stored invoice data remains intact for that future migration.
export const INVOICING_ENABLED = false
export type AppView = "builder" | "estimates" | "compare" | "library-preview" | "invoice-preview" | "admin" | "overview" | "invoices" | "financial" | "staffing" | "users" | "deletion"

/** Display names per app view, matching the left-nav labels where one exists. */
export const APP_VIEW_TITLES: Record<AppView, string> = {
  builder: "Builder",
  estimates: "Projects",
  compare: "Compare estimates",
  "library-preview": "Estimate preview",
  "invoice-preview": "Invoice preview",
  admin: "Customers & pricing",
  overview: "All estimates",
  invoices: "All invoicing",
  financial: "Estimate value",
  staffing: "Staffing demand",
  users: "Users & roles",
  deletion: "Project deletion",
}
export type ReadOnlyEstimateTab = "staff" | "planning" | "expenses" | "equipment" | "miscellaneous" | "breakdown" | "estimate" | "revisions"
export type ExpenseMode = "all" | "area"
export type EstimateStatus = "draft" | "review" | "sent"
export type RateCardMarket = "US" | "UK"
export type ThemeMode = "light" | "dark"
export type ProjectDisplayStatus = "upcoming" | "active" | "archived"
export type CustomerOption = { id: string; name: string }
export type PricingOptions = { customers: CustomerOption[]; priceBooks: PriceBook[] }
export type RuntimePricingAssets = {
  roleLibrary: Role[]
  equipmentCatalog: EquipmentRateOption[]
  expenseRates: ExpenseRates
  taxRates: TaxRates
  /** Rates for non-US markets the admin actually saved on this card. A missing market
   *  means "no trustworthy rates for it" — callers keep captured rates rather than guess. */
  marketRoleLibraries: Partial<Record<RateCardMarket, Role[]>>
  marketEquipmentCatalogs: Partial<Record<RateCardMarket, EquipmentRateOption[]>>
}
export type SelectionCell = {
  areaId: string
  row: number
  day: number
}

export type SelectionState = {
  selecting: boolean
  anchor: SelectionCell | null
  focus: SelectionCell | null
  chooser: { x: number; y: number } | null
}

export type CodeDragState = {
  source: (SelectionCell & { code: WorkCode }) | null
  over: SelectionCell | null
  origin: { x: number; y: number } | null
  active: boolean
}
export type AreaDropPlacement = "before" | "after"

export type PositionPickerTarget = {
  areaId: string
  rowIndex?: number
}

export type EquipmentPickerTarget = {
  areaId: string
  itemId?: string
  assetOwner: EquipmentAssetOwner
}

export type RevisionCompareTarget = {
  recordId: string
  versionId: string
}

export type WorkspaceDraft = {
  projectName: string
  projectId: string
  estimateProvidedFor: string
  projectLocation: string
  estimateNote: string
  quotedBy: string
  quoteCreated: string
  ukQuoteNumber: string
  clientVendorId: string
  clientPoNumber: string
  status: EstimateStatus
  startDate: string
  endDate: string
  customerId: string
  priceBookId: string
  priceBookSnapshot: PriceBook
  market: RateCardMarket
  areas: Area[]
  codes: Record<string, Record<string, WorkCode>>
  expenseMode: ExpenseMode
  expRatesAll: ExpenseRates
  expRatesArea: Record<string, ExpenseRateOverrides>
  taxRatesArea: Record<string, TaxRates>
  taxModelVersion: TaxModelVersion
  laborTaxRate: number
  equipmentTaxRate: number
  shippingTaxRate: number
  overallProjectTaxRate: number
  snapshotLocked: boolean
}

export type EstimateVersion = {
  id: string
  version: number
  createdAt: string
  status: EstimateStatus
  snapshotLocked: boolean
  eventTotal: number
  draft: WorkspaceDraft
}

export type EstimateRecord = {
  id: string
  projectRecordId: string
  ownerId: string | null
  optionName: string
  projectStatus: ProjectStatus
  owner: string
  createdAt: string
  updatedAt: string
  draft: WorkspaceDraft
  versions: EstimateVersion[]
  invoices: InvoiceRecord[]
}

export type ProjectSummary = {
  id: string
  ownerId: string | null
  status: ProjectStatus
  owner: string
  createdAt: string
  updatedAt: string
  draft: WorkspaceDraft
  options: EstimateRecord[]
}

export const STORAGE_KEY = "estimate-demo-workspace-v1"
export const ESTIMATES_STORAGE_KEY = "estimate-demo-estimates-v1"
export const RECOVERY_KEY_PREFIX = "estimate-demo-recovery-"
export const MAX_RECOVERY_SNAPSHOTS = 4

export type CloudSyncState =
  /** Not signed in, or Supabase not configured: local storage only. */
  | { status: "off" }
  | { status: "syncing" }
  | { status: "synced"; at: string; skipped: number }
  /** Signed in, but nothing here can be stored yet (offline rate card). */
  | { status: "local-only"; at: string; skipped: number }
  | { status: "error"; message: string }

export function cloudSyncStatusLabel(state: CloudSyncState) {
  switch (state.status) {
    case "off":
      return null
    case "syncing":
      return { text: "Saving to server...", tone: "text-[#a16207]", title: "" }
    case "synced":
      return {
        text: state.skipped ? `Saved to server · ${state.skipped} local-only` : "Saved to server",
        tone: "text-[#15803d]",
        title: state.skipped ? "Estimates on a local rate card cannot be stored on the server yet." : "",
      }
    case "local-only":
      return {
        text: "Saved in this browser only",
        tone: "text-[#a16207]",
        title: "Pick a Supabase rate card to store this estimate on the server.",
      }
    case "error":
      return { text: "Not saved to server", tone: "text-[#b91c1c]", title: state.message }
  }
}

export function errorText(error: unknown) {
  if (error instanceof Error) return error.message
  if (error && typeof error === "object" && "message" in error) return String((error as { message: unknown }).message)
  return "Unknown error"
}

export function pushFailuresText(failures: Array<{ id: string; error: unknown }>) {
  if (failures.length === 1) return errorText(failures[0].error)
  const examples = failures
    .slice(0, 3)
    .map((failure) => `${failure.id}: ${errorText(failure.error)}`)
    .join("; ")
  const suffix = failures.length > 3 ? `; ${failures.length - 3} more` : ""
  return `${failures.length} estimates failed to save - ${examples}${suffix}`
}

export const ACTIVE_ESTIMATE_ID_STORAGE_KEY = "estimate-demo-active-estimate-id"
export const THEME_STORAGE_KEY = "estimate-demo-theme"
export const THEME_CHANGE_EVENT = "estimate-demo-theme-change"
export const DEFAULT_ESTIMATE_OWNER = "Jordan Lee"
export const DEFAULT_PROJECT_NAME = "Acme Spring Summit"
export const DEFAULT_PROJECT_ID = "26-AE-0001"
export const DEFAULT_ESTIMATE_PROVIDED_FOR = "Sam Patel"
export const DEFAULT_PROJECT_LOCATION = "Springfield, WA"
export const DEFAULT_QUOTED_BY = ""
export const DEFAULT_QUOTE_CREATED = "2026-06-25"
export const DEFAULT_CLIENT_VENDOR_ID = "1234567"
export const DEFAULT_CLIENT_PO_NUMBER = "TBD"
export const DEFAULT_START_DATE = "2026-07-06"
export const DEFAULT_END_DATE = "2026-07-17"
export const DEFAULT_PRICE_BOOK_ID = "acme-fy27-us-active"
export const DEMO_CLIENT_CUSTOMER_ID = "acme-events"
export const DEFAULT_CUSTOMER_ID = "default"

export const customers = [
  { id: DEFAULT_CUSTOMER_ID, name: "Default customer" },
  { id: DEMO_CLIENT_CUSTOMER_ID, name: "Acme Events" },
]

export const rateCardMarkets: Array<{ value: RateCardMarket; label: string; currency: Currency }> = [
  { value: "US", label: "US", currency: "USD" },
  { value: "UK", label: "UK", currency: "GBP" },
]

export const fy27MarketRates: Record<
  RateCardMarket,
  {
    currency: Currency
    planningRates: PriceBook["planningRates"]
    expenseTaxRate: number
    eventDiscountRate: number
    roleRates: Record<string, number>
  }
> = {
  US: {
    currency: "USD",
    planningRates: { pre: 1000, pm: 900, inv: 850, recon: 850 },
    expenseTaxRate: B_AND_O_EXPENSE_TAX_RATE,
    eventDiscountRate: 0,
    roleRates: {
      technician: 800,
      networktechnician: 900,
      vipsupporttechnician: 900,
      leadtechnician: 950,
      networklead: 1000,
      vipsupportlead: 1000,
      projectmanager: 1100,
    },
  },
  UK: {
    currency: "GBP",
    planningRates: { pre: 750, pm: 680, inv: 640, recon: 640 },
    expenseTaxRate: 0,
    eventDiscountRate: 0,
    roleRates: {
      technician: 600,
      networktechnician: 650,
      vipsupporttechnician: 650,
      leadtechnician: 700,
      networklead: 750,
      vipsupportlead: 750,
      projectmanager: 800,
    },
  },
}

export const priceBooks: PriceBook[] = [
  {
    id: "default-fy27-us-active",
    customerId: DEFAULT_CUSTOMER_ID,
    label: "Default FY27 US",
    status: "active",
    currency: "USD",
    planningRates: { pre: 1000, pm: 900, inv: 850, recon: 850 },
    expenseTaxRate: B_AND_O_EXPENSE_TAX_RATE,
    eventDiscountRate: 0,
    customerOwnedEquipmentEnabled: false,
  },
  {
    id: "default-fy28-draft",
    customerId: DEFAULT_CUSTOMER_ID,
    label: "Default FY28 Draft",
    status: "draft",
    currency: "USD",
    planningRates: { pre: 1030, pm: 927, inv: 876, recon: 876 },
    expenseTaxRate: B_AND_O_EXPENSE_TAX_RATE,
    eventDiscountRate: 0,
    customerOwnedEquipmentEnabled: false,
  },
  {
    id: "default-fy29-draft",
    customerId: DEFAULT_CUSTOMER_ID,
    label: "Default FY29 Draft",
    status: "draft",
    currency: "USD",
    planningRates: { pre: 1061, pm: 955, inv: 902, recon: 902 },
    expenseTaxRate: B_AND_O_EXPENSE_TAX_RATE,
    eventDiscountRate: 0,
    customerOwnedEquipmentEnabled: false,
  },
  {
    id: "acme-fy27-us-active",
    customerId: DEMO_CLIENT_CUSTOMER_ID,
    label: "ACME FY27 US",
    status: "active",
    currency: "USD",
    planningRates: { pre: 1000, pm: 900, inv: 850, recon: 850 },
    expenseTaxRate: B_AND_O_EXPENSE_TAX_RATE,
    eventDiscountRate: 0.03,
    customerOwnedEquipmentEnabled: true,
  },
  {
    id: "acme-fy28-draft",
    customerId: DEMO_CLIENT_CUSTOMER_ID,
    label: "ACME FY28 Draft",
    status: "draft",
    currency: "USD",
    planningRates: { pre: 1030, pm: 927, inv: 876, recon: 876 },
    expenseTaxRate: B_AND_O_EXPENSE_TAX_RATE,
    eventDiscountRate: 0.03,
    customerOwnedEquipmentEnabled: true,
  },
  {
    id: "acme-fy29-draft",
    customerId: DEMO_CLIENT_CUSTOMER_ID,
    label: "ACME FY29 Draft",
    status: "draft",
    currency: "USD",
    planningRates: { pre: 1061, pm: 955, inv: 902, recon: 902 },
    expenseTaxRate: B_AND_O_EXPENSE_TAX_RATE,
    eventDiscountRate: 0.03,
    customerOwnedEquipmentEnabled: true,
  },
]

export const seedAreas: Area[] = [
  {
    id: "keynote",
    name: "Keynote",
    code: "KEY",
    open: true,
    positions: [
      { id: "vip-support-lead", name: "VIP Support Lead", category: "Onsite Day Rates", rate: 1000 },
      { id: "vip-support-technician", name: "VIP Support Technician", category: "Onsite Day Rates", rate: 900 },
      { id: "lead-technician", name: "Lead Technician", category: "Onsite Day Rates", rate: 950 },
    ],
    planning: { pre: 2, pm: 3, inv: 1, recon: 0 },
    equipment: [{ id: "eq-keynote-sdwan", name: "SD-WAN Appliance Pair", detail: "4 kits @ $2,800", value: 11200 }],
    customerEquipment: [],
    miscellaneous: { ...DEFAULT_MISCELLANEOUS_AMOUNTS },
    ispCircuits: [],
  },
  {
    id: "breakouts",
    name: "Breakouts",
    code: "BO",
    open: true,
    positions: [
      { id: "lead-technician-breakouts", name: "Lead Technician", category: "Onsite Day Rates", rate: 950 },
      { id: "technician-breakouts-a", name: "Technician", category: "Onsite Day Rates", rate: 800 },
      { id: "technician-breakouts-b", name: "Technician", category: "Onsite Day Rates", rate: 800 },
    ],
    planning: { pre: 1, pm: 2, inv: 0, recon: 0 },
    equipment: [{ id: "eq-breakouts-ap", name: "Wi-Fi Access Point", detail: "12 @ $400", value: 4800 }],
    customerEquipment: [],
    miscellaneous: { ...DEFAULT_MISCELLANEOUS_AMOUNTS },
    ispCircuits: [],
  },
  {
    id: "registration",
    name: "Registration",
    code: "REG",
    open: true,
    positions: [
      { id: "lead-technician-registration", name: "Lead Technician", category: "Onsite Day Rates", rate: 950 },
      { id: "technician-registration", name: "Technician", category: "Onsite Day Rates", rate: 800 },
    ],
    planning: { pre: 0, pm: 1, inv: 1, recon: 0 },
    equipment: [{ id: "eq-registration-printer", name: "Color Printer (11x17)", detail: "1 @ $650", value: 650 }],
    customerEquipment: [],
    miscellaneous: { ...DEFAULT_MISCELLANEOUS_AMOUNTS },
    ispCircuits: [],
  },
  {
    id: "expo",
    name: "Expo",
    code: "EXPO",
    open: true,
    positions: [
      { id: "network-lead", name: "Network Lead", category: "Onsite Day Rates", rate: 1000 },
      { id: "network-technician", name: "Network Technician", category: "Onsite Day Rates", rate: 900 },
      { id: "technician-expo", name: "Technician", category: "Onsite Day Rates", rate: 800 },
    ],
    planning: { pre: 2, pm: 2, inv: 1, recon: 0 },
    equipment: [{ id: "eq-expo-encoder", name: "Streaming Encoder Kit", detail: "1 @ $6,500", value: 6500 }],
    customerEquipment: [],
    miscellaneous: { ...DEFAULT_MISCELLANEOUS_AMOUNTS },
    ispCircuits: [],
  },
]

// the reviewer's order, 2026-07-28. Presentation only — this feeds the preset button row and the
// parameter type of createPresetArea. An area created from a preset stores its own name and code,
// so reordering, renaming or adding entries never touches an existing estimate.
export const areaPresets = [
  { name: "Management", code: "MGMT" },
  { name: "Breakouts", code: "BO" },
  { name: "Offices", code: "OFF" },
  { name: "Expo", code: "EXPO" },
  { name: "Showcase", code: "SHOW" },
  { name: "Keynote", code: "KEY" },
  { name: "Inventory", code: "INV" },
  { name: "Network", code: "NET" },
] as const

export const demoClientRoleLibrary: Role[] = [
  { id: "technician", name: "Technician", category: "Onsite Day Rates", rate: 800 },
  { id: "network-technician", name: "Network Technician", category: "Onsite Day Rates", rate: 900 },
  { id: "vip-support-technician", name: "VIP Support Technician", category: "Onsite Day Rates", rate: 900 },
  { id: "lead-technician", name: "Lead Technician", category: "Onsite Day Rates", rate: 950 },
  { id: "network-lead", name: "Network Lead", category: "Onsite Day Rates", rate: 1000 },
  { id: "vip-support-lead", name: "VIP Support Lead", category: "Onsite Day Rates", rate: 1000 },
  { id: "project-manager", name: "Project Manager", category: "Onsite Day Rates", rate: 1100 },
]

export const demoClientPositionGroups = [
  {
    id: "project-management",
    label: "Project management",
    description: "PM day-rate coverage.",
    roleIds: ["project-manager"],
  },
  {
    id: "technical-support",
    label: "Technical support",
    description: "General lead tech and tech staffing.",
    roleIds: ["lead-technician", "technician"],
  },
  {
    id: "network",
    label: "Network",
    description: "Network lead and technician coverage.",
    roleIds: ["network-lead", "network-technician"],
  },
  {
    id: "vip-support",
    label: "VIP",
    description: "VIP lead and tech roles.",
    roleIds: ["vip-support-lead", "vip-support-technician"],
  },
] as const

export const legacyRoleMap: Record<string, string> = {
  "AV Lead": "Lead Technician",
  "AV Tech": "Technician",
  "Demo Technician": "Technician",
  "VIP Executive Lead": "VIP Support Lead",
  "VIP Producer": "VIP Support Lead",
  "VIP Technician": "VIP Support Technician",
  "Event Reconciliation": "Project Manager",
  "Floor Manager": "Project Manager",
  "Inventory Manager": "Project Manager",
  "Keynote Lead": "VIP Support Lead",
  "Keynote Technician": "VIP Support Technician",
  "Lead Tech": "Lead Technician",
  "Network Engineer": "Network Technician",
  "Project Engineer": "Project Manager",
  "Reg Lead": "Lead Technician",
  "Reg Tech": "Technician",
  "Registration Lead": "Lead Technician",
  "Registration Tech": "Technician",
  "Speaker Ready Tech": "Technician",
  "Stage Manager": "Lead Technician",
  Stagehand: "Technician",
}

export function roleRateKey(value: string) {
  const key = value.toLowerCase().replace(/[^a-z0-9]+/g, "")
  if (key === "etlead") return "vipsupportlead"
  if (key === "ettech" || key === "ettechnician") return "vipsupporttechnician"
  return key
}

export function roleLibraryForMarket(market: RateCardMarket) {
  const rates = fy27MarketRates[market].roleRates
  return demoClientRoleLibrary.map((role) => ({
    ...role,
    rate: rates[roleRateKey(role.name)] ?? role.rate,
    trRate: rates[roleRateKey(role.name)] ?? role.rate,
    osRate: rates[roleRateKey(role.name)] ?? role.rate,
  }))
}

export function roleRateSummary(role: Role, currency: Currency) {
  const trRate = roleRateForCode(role, "TR")
  const osRate = roleRateForCode(role, "OS")
  if (trRate === osRate) return `${money(osRate, currency)}/day`
  return `TR ${money(trRate, currency)} / OS ${money(osRate, currency)}`
}

export const seedCodes: Record<string, Record<string, WorkCode>> = {
  keynote: {
    "0_2": "TR",
    "0_3": "OS",
    "0_4": "OS",
    "0_5": "TR",
    "1_2": "TR",
    "1_3": "OS",
    "1_4": "OS",
    "1_5": "TR",
    "2_2": "TR",
    "2_3": "OS",
    "2_4": "OS",
  },
  breakouts: {
    "0_6": "TR",
    "0_7": "OS",
    "0_8": "OS",
    "0_9": "TR",
    "1_7": "OS",
    "1_8": "OS",
    "2_6": "TR",
    "2_7": "OS",
    "2_8": "OS",
    "2_9": "TR",
  },
  registration: {
    "0_5": "OS",
    "0_6": "OS",
    "0_7": "OS",
    "1_5": "OS",
    "1_6": "OS",
  },
  expo: {
    "0_3": "TR",
    "0_4": "OS",
    "0_5": "OS",
    "0_6": "OS",
    "0_7": "OS",
    "0_8": "TR",
    "1_4": "OS",
    "1_5": "OS",
    "1_6": "OS",
    "2_5": "OS",
    "2_6": "OS",
  },
}

export const workCodes: WorkCode[] = ["TR", "OS"]

export const codeStyle: Record<WorkCode, { bg: string; text: string; label: string }> = {
  TR: { bg: "#dbeafe", text: "#1d4ed8", label: "Travel" },
  OS: { bg: "#dcfce7", text: "#15803d", label: "On-site" },
}

export const planningLabels: Record<PlanningCode, string> = {
  pre: "Pre-event",
  pm: "Project mgmt",
  inv: "Inventory",
  recon: "Reconciliation",
}

export const emptySelection: SelectionState = {
  selecting: false,
  anchor: null,
  focus: null,
  chooser: null,
}
export const emptyCodeDrag: CodeDragState = { source: null, over: null, origin: null, active: false }

export function money(value: number, currency: Currency = "USD") {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    currencySign: "accounting",
    maximumFractionDigits: 0,
  }).format(value)
}

export function moneyPrecise(value: number, currency: Currency = "USD") {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    currencySign: "accounting",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
}

export function breakdownMoney(value: number, currency: Currency) {
  if (Math.abs(value) < 0.005) return "—"
  return moneyPrecise(value, currency)
}

export function parseMoney(value: string) {
  return parseMoneyInput(value)
}

export function parsePercent(value: string) {
  const parsed = Number.parseFloat(value.replace(/[^0-9.]/g, ""))
  if (!Number.isFinite(parsed)) return 0
  return Math.max(0, Math.min(parsed, 100))
}

export function dayLabel(dayCount: number) {
  return `${dayCount} day${dayCount === 1 ? "" : "s"}`
}

export function makeId(prefix: string) {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return `${prefix}-${crypto.randomUUID()}`
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export type PersistedArea = Omit<Area, "code" | "ispCircuits" | "customerEquipment"> & {
  code?: unknown
  ispCircuits?: unknown
  customerEquipment?: unknown
  demoClientEquipment?: unknown
}

export function normalizeAreaCodeInput(value: string) {
  return value.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 16)
}

export function normalizePersistedAreaCode(area: PersistedArea) {
  const code = typeof area.code === "string" ? normalizeAreaCodeInput(area.code) : ""
  if (area.name.trim().toLowerCase() === "breakouts" && code === "BRK") return "BO"
  return code
}

export function areaCodeFromName(name: string) {
  const words = name.trim().split(/[^a-zA-Z0-9]+/).filter(Boolean)
  if (!words.length) return ""
  if (words.length === 1) return normalizeAreaCodeInput(words[0])
  return normalizeAreaCodeInput(words.map((word) => word[0]).join(""))
}

export function uniqueAreaCode(rawCode: string, areas: Area[], excludeAreaId?: string) {
  const base = normalizeAreaCodeInput(rawCode) || "AREA"
  const existingCodes = new Set(
    areas
      .filter((area) => area.id !== excludeAreaId)
      .map((area) => normalizeAreaCodeInput(area.code))
      .filter(Boolean)
  )
  if (!existingCodes.has(base)) return base

  for (let next = 2; next < 100; next += 1) {
    const suffix = `-${next}`
    const candidate = `${base.slice(0, Math.max(1, 16 - suffix.length))}${suffix}`
    if (!existingCodes.has(candidate)) return candidate
  }

  return `${base.slice(0, 12)}-${Date.now().toString().slice(-3)}`
}

export function suggestedAreaCode(name: string, areas: Area[]) {
  return uniqueAreaCode(areaCodeFromName(name), areas)
}

export function cloneAreas(areas: PersistedArea[]) {
  return areas.map((area) => {
    const miscellaneous = normalizeMiscellaneousAmounts(area.miscellaneous)
    const ispCircuits = normalizeIspCircuits(area.ispCircuits, miscellaneous.isp)
    const customerEquipment = area.customerEquipment ?? area.demoClientEquipment
    return {
      ...area,
      code: normalizePersistedAreaCode(area),
      expenseMiscFlat: Math.max(0, numberField(area.expenseMiscFlat) ?? 0),
      positions: area.positions.map((position) => ({ ...position })),
      planning: { ...area.planning },
      equipment: area.equipment.map((item) => ({ ...item })),
      customerEquipment: Array.isArray(customerEquipment)
        ? customerEquipment.flatMap((item) => item && typeof item === "object" ? [{ ...(item as EquipmentLine) }] : [])
        : [],
      miscellaneous: {
        ...miscellaneous,
        isp: roundCurrency(ispCircuits.reduce((sum, circuit) => sum + circuit.amount, 0)),
      },
      ispCircuits,
    }
  })
}

export function builtinPricingOptions(): PricingOptions {
  return { customers, priceBooks }
}

export function activePriceBookForCustomer(options: PricingOptions, customerId: string, preferredPriceBookId?: string) {
  const activeBooks = options.priceBooks.filter((priceBook) => priceBook.status === "active")
  const customerActiveBooks = activeBooks.filter((priceBook) => priceBook.customerId === customerId)
  return customerActiveBooks.find((priceBook) => priceBook.id === preferredPriceBookId)
    ?? customerActiveBooks[0]
    ?? activeBooks[0]
    ?? null
}

export type BrowserSupabaseClient = NonNullable<ReturnType<typeof getBrowserSupabaseClient>>

export async function loadSupabaseRuntimePricing(client: BrowserSupabaseClient) {
  const activeBooks = await listActivePriceBooks(client)
  if (!activeBooks.length) return null

  const snapshots = await Promise.all(activeBooks.map((book) => loadPricingSnapshot(client, book.versionId)))
  const customerOptions = uniqueCustomers(snapshots.map((snapshot) => ({
    id: snapshot.customer.id,
    name: snapshot.customer.name,
  })))
  const priceBookOptions = snapshots.map(snapshotToEnginePriceBook)
  const assetsByPriceBookId: Record<string, RuntimePricingAssets> = Object.fromEntries(
    snapshots.map((snapshot) => [
      snapshot.version.id,
      {
        roleLibrary: snapshotToRoleLibrary(snapshot),
        equipmentCatalog: snapshotToEquipmentRateOptions(snapshot),
        expenseRates: snapshotToExpenseRates(snapshot),
        taxRates: snapshotToDefaultTaxRates(snapshot),
        marketRoleLibraries: snapshotToMarketRoleLibraries(snapshot),
        marketEquipmentCatalogs: snapshotToMarketEquipmentCatalogs(snapshot),
      },
    ])
  )

  return {
    options: { customers: customerOptions, priceBooks: priceBookOptions },
    assetsByPriceBookId,
  }
}

export function pricingOptionsFromAdminCatalog(): PricingOptions | null {
  const catalog = readAdminCatalogRecords()
  if (!catalog) return null

  const customerOptions: CustomerOption[] = []
  const priceBookOptions: PriceBook[] = []

  for (const customerRecord of catalog) {
    const customerId = textField(customerRecord.id)
    const customerNameValue = textField(customerRecord.name)
    if (!customerId || !customerNameValue) continue

    customerOptions.push({ id: customerId, name: customerNameValue })

    const priceBooks = Array.isArray(customerRecord.priceBooks) ? customerRecord.priceBooks : []
    for (const priceBookRecord of priceBooks) {
      if (!isRecord(priceBookRecord)) continue
      const priceBookName = textField(priceBookRecord.name)
      const versions = Array.isArray(priceBookRecord.versions) ? priceBookRecord.versions : []
      for (const versionRecord of versions) {
        if (!isRecord(versionRecord)) continue
        const option = priceBookFromAdminVersion(customerId, customerNameValue, priceBookName, versionRecord)
        if (option) priceBookOptions.push(option)
      }
    }
  }

  return customerOptions.length && priceBookOptions.length
    ? { customers: uniqueCustomers(customerOptions), priceBooks: priceBookOptions }
    : null
}

export function readAdminCatalogRecords(): Array<Record<string, unknown>> | null {
  if (typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(ADMIN_CATALOG_STORAGE_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return null
    const records = parsed.filter(isRecord)
    return records.length ? records : null
  } catch {
    return null
  }
}

export function priceBookFromAdminVersion(
  customerId: string,
  customerNameValue: string,
  priceBookName: string,
  versionRecord: Record<string, unknown>
): PriceBook | null {
  const id = textField(versionRecord.id)
  const status = priceBookStatus(versionRecord.status)
  const versionNumber = numberField(versionRecord.versionNumber) ?? extractVersionNumber(priceBookName) ?? 27
  const rules = isRecord(versionRecord.rules) ? versionRecord.rules : null
  if (!id || !status || !rules) return null

  const planningRates = planningRatesFromRecord(rules.planningRates)
  const currency = currencyFromValue(rules.currency)
  const expenseTaxRate = numberField(rules.expenseTaxRate) ?? B_AND_O_EXPENSE_TAX_RATE
  const eventDiscountRate = Math.max(0, numberField(rules.eventDiscountRate) ?? 0)
  const customerOwnedEquipmentEnabled = rules.customerOwnedEquipmentEnabled === true
    || customerNameValue.trim().toLowerCase() === "acme events"
    || storedCustomerEquipmentExists(versionRecord.equipmentRates)
  const marketPricing = marketPricingFromAdminVersion(
    versionRecord,
    currency,
    planningRates,
    expenseTaxRate,
    eventDiscountRate,
    customerOwnedEquipmentEnabled
  )

  return {
    id,
    customerId,
    label: adminPriceBookLabel(customerNameValue, versionNumber, "US"),
    status,
    currency,
    planningRates,
    expenseTaxRate,
    eventDiscountRate,
    customerOwnedEquipmentEnabled,
    marketPricing,
  }
}

export function marketPricingFromAdminVersion(
  versionRecord: Record<string, unknown>,
  currency: Currency,
  planningRates: PriceBook["planningRates"],
  expenseTaxRate: number,
  eventDiscountRate: number,
  customerOwnedEquipmentEnabled: boolean
): PriceBook["marketPricing"] {
  const marketPricing: PriceBook["marketPricing"] = {
    US: { currency, planningRates, expenseTaxRate, eventDiscountRate, customerOwnedEquipmentEnabled },
  }
  const rawMarketPricing = isRecord(versionRecord.marketPricing) ? versionRecord.marketPricing : null
  const uk = rawMarketPricing && isRecord(rawMarketPricing.UK) ? rawMarketPricing.UK : null
  const ukRules = uk && isRecord(uk.rules) ? uk.rules : null
  if (ukRules) {
    marketPricing.UK = {
      currency: currencyFromValue(ukRules.currency, "GBP"),
      planningRates: planningRatesFromRecord(ukRules.planningRates),
      expenseTaxRate: 0,
      eventDiscountRate: Math.max(0, numberField(ukRules.eventDiscountRate) ?? eventDiscountRate),
      customerOwnedEquipmentEnabled: ukRules.customerOwnedEquipmentEnabled === true
        || storedCustomerEquipmentExists(uk?.equipmentRates)
        || customerOwnedEquipmentEnabled,
    }
  }
  return marketPricing
}

function storedCustomerEquipmentExists(value: unknown) {
  return Array.isArray(value) && value.some((item) => isRecord(item) && (
    item.assetOwner === "customer" || item.assetOwner === "acme-events"
  ))
}

export function uniqueCustomers(values: CustomerOption[]) {
  const seen = new Set<string>()
  return values.filter((customer) => {
    if (seen.has(customer.id)) return false
    seen.add(customer.id)
    return true
  })
}

export function adminPriceBookLabel(customerNameValue: string, versionNumber: number, market: RateCardMarket) {
  const prefix = customerNameValue.trim().toLowerCase() === "acme events"
    ? "ACME"
    : customerNameValue.trim().toLowerCase() === "default customer"
      ? "Default"
      : customerNameValue.trim()
  const versionLabel = versionNumber >= 20 ? `FY${versionNumber}` : `v${versionNumber}`
  return `${prefix} ${versionLabel} ${market}`
}

export function estimateRecipientLabel(value: string) {
  return value.trim() || "No recipient set"
}

export function useStableEvent<Args extends unknown[], Return>(handler: (...args: Args) => Return) {
  const handlerRef = React.useRef(handler)

  React.useEffect(() => {
    handlerRef.current = handler
  }, [handler])

  return React.useCallback((...args: Args) => handlerRef.current(...args), [])
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object")
}

export function textField(value: unknown) {
  return typeof value === "string" ? value.trim() : ""
}

export function numberField(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

export function currencyFromValue(value: unknown, fallback: Currency = "USD"): Currency {
  return value === "GBP" ? "GBP" : value === "USD" ? "USD" : fallback
}

export function extractVersionNumber(label: string) {
  const match = label.match(/FY(\d{2})|v(\d+)/i)
  if (!match) return null
  return Number.parseInt(match[1] ?? match[2], 10)
}

export function priceBookStatus(value: unknown): PriceBook["status"] | null {
  return value === "active" || value === "draft" || value === "archived" ? value : null
}

export function estimateStatus(value: unknown): EstimateStatus {
  return value === "sent" || value === "review" || value === "draft" ? value : "draft"
}

export function planningRatesFromRecord(value: unknown): PriceBook["planningRates"] {
  const record = isRecord(value) ? value : {}
  const inv = moneyNumber(record.inv, fy27MarketRates.US.planningRates.inv)
  return {
    pre: moneyNumber(record.pre, fy27MarketRates.US.planningRates.pre),
    pm: moneyNumber(record.pm, fy27MarketRates.US.planningRates.pm),
    inv,
    recon: moneyNumber(record.recon, inv),
  }
}

export function moneyNumber(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback
}

export function adminCustomerName(customerId: string) {
  return (pricingOptionsFromAdminCatalog() ?? builtinPricingOptions()).customers.find((customer) => customer.id === customerId)?.name
}

export function findAdminVersionRecord(customerId: string, priceBookId: string): Record<string, unknown> | null {
  const catalog = readAdminCatalogRecords()
  if (!catalog) return null

  const customer = catalog.find((item) => {
    const id = textField(item.id)
    const name = textField(item.name)
    return id === customerId || name.toLowerCase() === (adminCustomerName(customerId) ?? customerId).toLowerCase()
  })
  if (!customer) return null

  const priceBooks = Array.isArray(customer.priceBooks) ? customer.priceBooks : []
  const versions = priceBooks.flatMap((priceBook) => {
    if (!isRecord(priceBook) || !Array.isArray(priceBook.versions)) return []
    return priceBook.versions.filter(isRecord)
  })

  return versions.find((version) => textField(version.id) === priceBookId)
    ?? versions.find((version) => version.status === "active")
    ?? versions[0]
    ?? null
}

export function roleLibraryForRateCard(customerId: string, priceBookId: string, market: RateCardMarket): Role[] | null {
  const version = findAdminVersionRecord(customerId, priceBookId)
  if (!version) return null
  const marketPricing = isRecord(version.marketPricing) ? version.marketPricing : null
  let marketVersion = version
  if (market !== "US") {
    const selectedMarket = marketPricing?.[market]
    if (!isRecord(selectedMarket)) return null
    marketVersion = selectedMarket
  }
  const roleRates = Array.isArray(marketVersion.roleRates) ? marketVersion.roleRates : []
  const roles = roleRates
    .filter(isRecord)
    .map(roleFromAdminRate)
    .filter((role): role is Role => Boolean(role))
  return roles.length ? roles : null
}

export function roleFromAdminRate(role: Record<string, unknown>): Role | null {
  const title = textField(role.title)
  if (!title) return null
  const category = textField(role.category) || "Onsite Day Rates"
  const trRate = moneyNumber(role.trRate, moneyNumber(role.tr_rate, 0))
  const osRate = moneyNumber(role.osRate, moneyNumber(role.os_rate, trRate))
  return {
    id: textField(role.id) || makeId("role"),
    name: title,
    category,
    rate: osRate,
    trRate,
    osRate,
  }
}

export function equipmentCatalogForRateCard(customerId: string, priceBookId: string, market: RateCardMarket): EquipmentRateOption[] {
  return readAdminEquipmentCatalog(customerId, priceBookId, market)
    ?? (isUuid(priceBookId) && market !== "US" ? [] : DEFAULT_EQUIPMENT_RATES)
}

export function readAdminEquipmentCatalog(customerId: string, priceBookId: string, market: RateCardMarket): EquipmentRateOption[] | null {
  try {
    const version = findAdminVersionRecord(customerId, priceBookId)
    if (!version) return null
    const marketPricing = isRecord(version.marketPricing) ? version.marketPricing : null
    let marketVersion = version
    if (market !== "US") {
      const selectedMarket = marketPricing?.[market]
      if (!isRecord(selectedMarket)) return null
      marketVersion = selectedMarket
    }
    const equipmentRates = marketVersion.equipmentRates
    if (!Array.isArray(equipmentRates)) return null

    const catalog = equipmentRates
      .map(normalizeEquipmentRateOption)
      .filter((item): item is EquipmentRateOption => Boolean(item))
      .toSorted((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))

    return catalog.length ? catalog : null
  } catch {
    return null
  }
}

export function normalizeEquipmentRateOption(value: unknown, index: number): EquipmentRateOption | null {
  if (!value || typeof value !== "object") return null
  const record = value as Record<string, unknown>
  const name = typeof record.name === "string" ? record.name.trim() : ""
  const unitPrice = typeof record.unitPrice === "number" && Number.isFinite(record.unitPrice)
    ? record.unitPrice
    : typeof record.unit_price === "number" && Number.isFinite(record.unit_price)
      ? record.unit_price
      : null

  if (!name || unitPrice === null) return null

  return {
    id: typeof record.id === "string" ? record.id : equipmentRateIdFromName(name),
    name,
    category: typeof record.category === "string" && record.category.trim()
      ? record.category.trim()
      : equipmentGroupForName(name).label,
    unitPrice,
    sortOrder: typeof record.sortOrder === "number" && Number.isFinite(record.sortOrder)
      ? record.sortOrder
      : typeof record.sort_order === "number" && Number.isFinite(record.sort_order)
        ? record.sort_order
        : (index + 1) * 10,
    assetOwner: record.assetOwner === "customer" || record.asset_owner === "customer"
      || record.assetOwner === "acme-events" || record.asset_owner === "acme-events"
      ? "customer"
      : "vendor",
  }
}

export function equipmentRateIdFromName(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")
}

export function equipmentCatalogItemForLine(item: EquipmentLine, catalog: EquipmentRateOption[]) {
  return catalog.find((rate) => rate.id === item.catalogItemId)
    ?? catalog.find((rate) => rate.name.toLowerCase() === item.name.toLowerCase())
    ?? null
}

export function equipmentLineUnitPrice(item: EquipmentLine, catalog: EquipmentRateOption[]) {
  if (typeof item.unitPrice === "number" && Number.isFinite(item.unitPrice)) return item.unitPrice
  const catalogItem = equipmentCatalogItemForLine(item, catalog)
  if (catalogItem) return catalogItem.unitPrice
  return item.value
}

export function equipmentLineQuantity(item: EquipmentLine, catalog: EquipmentRateOption[]) {
  if (typeof item.quantity === "number" && Number.isFinite(item.quantity)) return item.quantity
  const unitPrice = equipmentLineUnitPrice(item, catalog)
  if (unitPrice > 0 && item.value > 0) return roundCurrency(item.value / unitPrice)
  return item.value > 0 ? 1 : 0
}

export function equipmentLineDetail(quantity: number, unitPrice: number, currency: Currency) {
  return `${formatQuantity(quantity)} @ ${money(unitPrice, currency)}`
}

export function equipmentLineFromRate(rate: EquipmentRateOption, currency: Currency, quantity: number, id = makeId("equipment")): EquipmentLine {
  return {
    id,
    catalogItemId: rate.id,
    name: rate.name,
    quantity,
    unitPrice: rate.unitPrice,
    detail: equipmentLineDetail(quantity, rate.unitPrice, currency),
    value: roundCurrency(quantity * rate.unitPrice),
  }
}

/**
 * Re-price every staff row and catalog equipment line against a rate card. Rows the card
 * doesn't carry keep their captured rate and are counted so the PM can be told. Pure —
 * computed outside setState so the unmatched counts are exact (state updaters run twice
 * under StrictMode).
 */
export function reRateAreasToPriceBook(
  sourceAreas: Area[],
  priceBook: PriceBook,
  roleLibrary: Role[],
  equipmentCatalog: EquipmentRateOption[]
) {
  let unmatchedRoles = 0
  let unmatchedEquipment = 0
  const vendorEquipmentCatalog = equipmentCatalog.filter((rate) => rate.assetOwner === "vendor")
  const customerEquipmentCatalog = equipmentCatalog.filter((rate) => rate.assetOwner === "customer")

  const nextAreas = sourceAreas.map((area) => ({
    ...area,
    positions: area.positions.map((position) => {
      const refreshedRole = rateCardRoleForLibrary(position, roleLibrary)
      if (!refreshedRole) {
        unmatchedRoles += 1
        return position
      }
      return { ...refreshedRole, id: position.id }
    }),
    equipment: area.equipment.map((item) => {
      const catalogItem = equipmentCatalogItemForLine(item, vendorEquipmentCatalog)
      if (!catalogItem) {
        unmatchedEquipment += 1
        return item
      }
      const quantity = item.quantity
        ?? (item.unitPrice ? roundCurrency(item.value / item.unitPrice) : equipmentLineQuantity(item, vendorEquipmentCatalog))
      return equipmentLineFromRate(catalogItem, priceBook.currency, quantity, item.id)
    }),
    customerEquipment: area.customerEquipment.map((item) => {
      const catalogItem = equipmentCatalogItemForLine(item, customerEquipmentCatalog)
      if (!catalogItem) {
        unmatchedEquipment += 1
        return item
      }
      const quantity = item.quantity
        ?? (item.unitPrice ? roundCurrency(item.value / item.unitPrice) : equipmentLineQuantity(item, customerEquipmentCatalog))
      return equipmentLineFromRate(catalogItem, priceBook.currency, quantity, item.id)
    }),
  }))

  return { areas: nextAreas, unmatchedRoles, unmatchedEquipment }
}

export function rateChangeNotice(label: string, verb: string, unmatchedRoles: number, unmatchedEquipment: number) {
  const warnings = [
    unmatchedRoles ? `${unmatchedRoles} role${unmatchedRoles === 1 ? "" : "s"} kept their previous rate` : null,
    unmatchedEquipment ? `${unmatchedEquipment} equipment line${unmatchedEquipment === 1 ? "" : "s"} kept their previous price` : null,
  ].filter(Boolean)
  return warnings.length ? `${verb} ${label}. ${warnings.join("; ")}.` : `${verb} ${label}.`
}

export function parseEquipmentQuantity(value: string) {
  const parsed = Number.parseFloat(value.replace(/[^0-9.]/g, ""))
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0
}

export function formatQuantity(value: number) {
  if (!Number.isFinite(value)) return "0"
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, "")
}

export function rateCardRoleForLibrary(role: Role, roleLibrary: Role[]) {
  const targetName = roleLibrary.some((candidate) => candidate.name === role.name)
    ? role.name
    : legacyRoleMap[role.name] ?? role.name
  const rateCardRole = roleLibrary.find((candidate) => candidate.name === targetName)
  return rateCardRole ? reRateRoleToLibrary(role, roleLibrary, legacyRoleMap) : null
}

/**
 * Load path: repair the shape of stored areas without touching the rates they captured.
 * Re-pricing here would silently rewrite the totals of every saved estimate whenever the
 * rate card changed.
 */
export function normalizeAreaShapes(areas: Area[], market: RateCardMarket = "US") {
  const roleLibrary = roleLibraryForMarket(market)
  const normalizedAreas: Area[] = []
  for (const area of cloneAreas(areas)) {
    const code = area.code || suggestedAreaCode(area.name, normalizedAreas)
    normalizedAreas.push({
      ...area,
      code,
      positions: area.positions.map((position) => preserveCapturedRole(position, roleLibrary, legacyRoleMap)),
    })
  }
  return normalizedAreas
}

export function cloneCodes(codes: Record<string, Record<string, WorkCode>>) {
  return Object.fromEntries(Object.entries(codes).map(([areaId, areaCodes]) => [areaId, { ...areaCodes }]))
}

export function normalizeWorkCode(value: unknown): WorkCode | null {
  if (value === "TR" || value === "FLYK") return "TR"
  if (value === "OS" || value === "OSK") return "OS"
  return null
}

export function normalizeCodes(value: unknown): Record<string, Record<string, WorkCode>> {
  if (!value || typeof value !== "object") return {}

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).flatMap(([areaId, rawAreaCodes]) => {
      if (!rawAreaCodes || typeof rawAreaCodes !== "object") return []
      const areaCodes = Object.fromEntries(
        Object.entries(rawAreaCodes as Record<string, unknown>).flatMap(([key, rawCode]) => {
          const code = normalizeWorkCode(rawCode)
          return code ? [[key, code]] : []
        })
      )
      return [[areaId, areaCodes]]
    })
  )
}

export function trimCodesToDayCount(codes: Record<string, Record<string, WorkCode>>, dayCount: number) {
  return Object.fromEntries(
    Object.entries(codes).map(([areaId, areaCodes]) => [
      areaId,
      Object.fromEntries(
        Object.entries(areaCodes).filter(([key]) => {
          const day = Number.parseInt(key.split("_")[1] ?? "", 10)
          return Number.isFinite(day) && day < dayCount
        })
      ),
    ])
  )
}

export function roleAllowsWorkCode(role: Role | undefined, code: WorkCode) {
  if (!role) return false
  return workCodes.includes(code)
}

export function sanitizeCodesForAreas(areas: Area[], codes: Record<string, Record<string, WorkCode>>) {
  const areaById = new Map(areas.map((area) => [area.id, area]))
  return Object.fromEntries(
    Object.entries(codes).flatMap(([areaId, areaCodes]) => {
      const area = areaById.get(areaId)
      if (!area) return []
      const nextAreaCodes = Object.fromEntries(
        Object.entries(areaCodes).filter(([key, code]) => {
          const row = Number.parseInt(key.split("_")[0] ?? "", 10)
          return Number.isFinite(row) && roleAllowsWorkCode(area.positions[row], code)
        })
      )
      return [[areaId, nextAreaCodes]]
    })
  )
}

export function removeRowCodes(areaCodes: Record<string, WorkCode>, rowIndex: number) {
  return Object.fromEntries(
    Object.entries(areaCodes).filter(([key]) => {
      const row = Number.parseInt(key.split("_")[0] ?? "", 10)
      return Number.isFinite(row) && row !== rowIndex
    })
  )
}

export function shiftCodesAfterRowRemoval(areaCodes: Record<string, WorkCode>, rowIndex: number) {
  const nextCodes: Record<string, WorkCode> = {}
  for (const [key, code] of Object.entries(areaCodes)) {
    const [rowPart, dayPart] = key.split("_")
    const row = Number.parseInt(rowPart ?? "", 10)
    const day = Number.parseInt(dayPart ?? "", 10)
    if (!Number.isFinite(row) || !Number.isFinite(day) || row === rowIndex) continue
    nextCodes[codeKey(row > rowIndex ? row - 1 : row, day)] = code
  }
  return nextCodes
}

export function initialAreaName(areas: Area[]) {
  let next = areas.length + 1
  while (areas.some((area) => area.name.toLowerCase() === `area ${next}`)) next += 1
  return `Area ${next}`
}

export function areaCodeIssuesById(areas: Area[]) {
  const counts = new Map<string, number>()
  for (const area of areas) {
    const code = normalizeAreaCodeInput(area.code)
    if (code) counts.set(code, (counts.get(code) ?? 0) + 1)
  }

  return Object.fromEntries(
    areas.flatMap((area) => {
      const code = normalizeAreaCodeInput(area.code)
      if (!code) return [[area.id, "Required"]]
      if ((counts.get(code) ?? 0) > 1) return [[area.id, "Duplicate"]]
      return []
    })
  ) as Record<string, string>
}

export function areaCodeWarningLines(areas: Area[]) {
  const issues = areaCodeIssuesById(areas)
  const missingAreas = areas.filter((area) => issues[area.id] === "Required")
  const duplicateCodes = Array.from(
    new Set(areas.filter((area) => issues[area.id] === "Duplicate").map((area) => normalizeAreaCodeInput(area.code)))
  )
  return [
    missingAreas.length ? `${missingAreas.length} area ${missingAreas.length === 1 ? "is" : "are"} missing a required area code.` : null,
    duplicateCodes.length ? `Duplicate area codes: ${duplicateCodes.join(", ")}.` : null,
  ].filter((line): line is string => Boolean(line))
}

export function AreaIdentity({ area, compact = false }: { area: Area; compact?: boolean }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <span className="shrink-0 rounded border border-[#d4d4d8] bg-white px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-[0.25px] text-[#52525b]">
        {area.code || "NO CODE"}
      </span>
      <span className={cn("truncate", compact ? "text-[11px]" : "")}>{area.name}</span>
    </span>
  )
}

export function safeTaxRates(value: unknown): TaxRates {
  if (!value || typeof value !== "object") return DEFAULT_TAX_RATES
  const maybeRates = value as Partial<TaxRates>
  return {
    labor: typeof maybeRates.labor === "number" && Number.isFinite(maybeRates.labor) ? maybeRates.labor : DEFAULT_TAX_RATES.labor,
    equipment:
      typeof maybeRates.equipment === "number" && Number.isFinite(maybeRates.equipment)
        ? maybeRates.equipment
        : DEFAULT_TAX_RATES.equipment,
    shipping:
      typeof maybeRates.shipping === "number" && Number.isFinite(maybeRates.shipping)
        ? maybeRates.shipping
        : DEFAULT_TAX_RATES.shipping,
  }
}

export function safeTaxRatesByArea(value: unknown) {
  if (!value || typeof value !== "object") return {}
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([areaId, rates]) => [areaId, safeTaxRates(rates)]))
}

export function safeText(value: unknown, fallback: string) {
  return typeof value === "string" && value.trim() ? value : fallback
}

export function safeEditableText(value: unknown, fallback: string) {
  return typeof value === "string" ? value : fallback
}

export function customerName(customerId: string, options: PricingOptions = pricingOptionsFromAdminCatalog() ?? builtinPricingOptions()) {
  return options.customers.find((customer) => customer.id === customerId)?.name ?? customerId
}

export function safeMarket(value: unknown): RateCardMarket {
  return value === "UK" ? "UK" : "US"
}

export function marketConfigFor(value: unknown) {
  const market = safeMarket(value)
  return rateCardMarkets.find((item) => item.value === market) ?? rateCardMarkets[0]
}

export function priceBookForId(priceBookId: string, options: PricingOptions = pricingOptionsFromAdminCatalog() ?? builtinPricingOptions()) {
  return options.priceBooks.find((priceBook) => priceBook.id === priceBookId)
    ?? options.priceBooks.find((priceBook) => priceBook.id === DEFAULT_PRICE_BOOK_ID)
    ?? options.priceBooks.find((priceBook) => priceBook.status === "active")
    ?? priceBooks[0]
}

export function priceBookForMarket(priceBook: PriceBook, market: RateCardMarket) {
  const marketPricing = priceBook.marketPricing?.[market]
  if (marketPricing) {
    return {
      ...priceBook,
      label: priceBookLabelForMarket(priceBook.label, market),
      currency: marketPricing.currency,
      planningRates: { ...marketPricing.planningRates },
      expenseTaxRate: market === "UK" ? 0 : marketPricing.expenseTaxRate,
      eventDiscountRate: marketPricing.eventDiscountRate,
      customerOwnedEquipmentEnabled: marketPricing.customerOwnedEquipmentEnabled,
    }
  }
  // Supabase cards only have a market when an admin saved it. Missing UK pricing must
  // keep the card's captured base values; hardcoded FY27 conversion would silently
  // change planning totals and currency.
  if (isUuid(priceBook.id)) return market === "UK" ? { ...priceBook, expenseTaxRate: 0 } : priceBook
  if (!/\bFY27\b/.test(priceBook.label)) return market === "UK" ? { ...priceBook, expenseTaxRate: 0 } : priceBook
  const rates = fy27MarketRates[market]
  return {
    ...priceBook,
    label: priceBookLabelForMarket(priceBook.label, market),
    currency: rates.currency,
    planningRates: { ...rates.planningRates },
    expenseTaxRate: market === "UK" ? 0 : rates.expenseTaxRate,
    eventDiscountRate: market === "US" ? priceBook.eventDiscountRate : rates.eventDiscountRate,
  }
}

export function priceBookLabelForMarket(label: string, market: RateCardMarket) {
  return label.replace(/\b(?:US|UK)\b(?=\s*$)/i, market)
}

export function clonePriceBookSnapshot(priceBook: PriceBook): PriceBook {
  const marketPricing = priceBook.marketPricing
    ? Object.fromEntries(
        Object.entries(priceBook.marketPricing).map(([market, pricing]) => [
          market,
          pricing
            ? {
                currency: pricing.currency,
                planningRates: { ...pricing.planningRates },
                expenseTaxRate: pricing.expenseTaxRate,
                eventDiscountRate: pricing.eventDiscountRate,
                customerOwnedEquipmentEnabled: pricing.customerOwnedEquipmentEnabled,
              }
            : pricing,
        ])
      ) as PriceBook["marketPricing"]
    : undefined

  return {
    ...priceBook,
    planningRates: { ...priceBook.planningRates },
    marketPricing,
  }
}

export function safePriceBookSnapshot(value: unknown, priceBookId: string, market: RateCardMarket): PriceBook {
  if (isRecord(value)) {
    const id = textField(value.id)
    const customerId = textField(value.customerId)
    const label = textField(value.label)
    const status = priceBookStatus(value.status)
    if (id && customerId && label && status) {
      return clonePriceBookSnapshot({
        id,
        customerId,
        label,
        status,
        currency: currencyFromValue(value.currency),
        planningRates: planningRatesFromRecord(value.planningRates),
        expenseTaxRate: numberField(value.expenseTaxRate) ?? B_AND_O_EXPENSE_TAX_RATE,
        eventDiscountRate: Math.max(0, numberField(value.eventDiscountRate) ?? 0),
        customerOwnedEquipmentEnabled: value.customerOwnedEquipmentEnabled === true,
        marketPricing: safeMarketPricingSnapshot(value.marketPricing),
      })
    }
  }

  return clonePriceBookSnapshot(priceBookForMarket(priceBookForId(priceBookId), market))
}

export function safeMarketPricingSnapshot(value: unknown): PriceBook["marketPricing"] {
  if (!isRecord(value)) return undefined
  const entries = (["US", "UK"] as const).flatMap((market) => {
    const pricing = value[market]
    if (!isRecord(pricing)) return []
    return [
      [
        market,
        {
          currency: currencyFromValue(pricing.currency, market === "UK" ? "GBP" : "USD"),
          planningRates: planningRatesFromRecord(pricing.planningRates),
          expenseTaxRate: numberField(pricing.expenseTaxRate) ?? B_AND_O_EXPENSE_TAX_RATE,
          eventDiscountRate: Math.max(0, numberField(pricing.eventDiscountRate) ?? 0),
          customerOwnedEquipmentEnabled: pricing.customerOwnedEquipmentEnabled === true,
        },
      ],
    ] as const
  })
  return entries.length ? Object.fromEntries(entries) : undefined
}

export function dateToLocalISO(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

export function todayISO() {
  return dateToLocalISO(new Date())
}

export function isoDateDaysFromToday(days: number) {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return dateToLocalISO(date)
}

export function dateValueToLocalISO(value: string) {
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10)
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? "" : dateToLocalISO(date)
}

export function defaultCustomerIdForOptions(options: PricingOptions) {
  return options.customers.some((customer) => customer.id === DEFAULT_CUSTOMER_ID)
    ? DEFAULT_CUSTOMER_ID
    : options.customers[0]?.id ?? DEFAULT_CUSTOMER_ID
}

export function defaultPriceBookForCustomer(options: PricingOptions, customerId: string) {
  const customerBooks = options.priceBooks.filter((priceBook) => priceBook.customerId === customerId)
  return customerBooks.find((priceBook) => priceBook.status === "active")
    ?? customerBooks[0]
    ?? options.priceBooks.find((priceBook) => priceBook.status === "active")
    ?? options.priceBooks[0]
    ?? priceBooks[0]
}

export function customerForId(customerId: string, options: PricingOptions = pricingOptionsFromAdminCatalog() ?? builtinPricingOptions()) {
  return options.customers.find((customer) => customer.id === customerId) ?? null
}

export function isDemoClientCustomerId(customerId: string, options: PricingOptions = pricingOptionsFromAdminCatalog() ?? builtinPricingOptions()) {
  return isDemoClientCustomer(customerForId(customerId, options), DEMO_CLIENT_CUSTOMER_ID)
}

export function blankWorkspaceDraft(options: PricingOptions = pricingOptionsFromAdminCatalog() ?? builtinPricingOptions()): WorkspaceDraft {
  const customerId = defaultCustomerIdForOptions(options)
  const priceBook = defaultPriceBookForCustomer(options, customerId)
  const market: RateCardMarket = "US"
  const priceBookSnapshot = clonePriceBookSnapshot(priceBookForMarket(priceBook ?? priceBookForId(DEFAULT_PRICE_BOOK_ID, options), market))
  const today = todayISO()
  return {
    projectName: "",
    projectId: "",
    estimateProvidedFor: "",
    projectLocation: "",
    estimateNote: "",
    quotedBy: DEFAULT_QUOTED_BY,
    quoteCreated: today,
    ukQuoteNumber: "",
    clientVendorId: isDemoClientCustomerId(priceBook?.customerId ?? customerId, options) ? DEFAULT_CLIENT_VENDOR_ID : "",
    clientPoNumber: isDemoClientCustomerId(priceBook?.customerId ?? customerId, options) ? DEFAULT_CLIENT_PO_NUMBER : "",
    status: "draft",
    // A few weeks out, not today: applyStartDateAutoLocks review-locks any estimate with
    // value whose start date has arrived, so seeding "today" would lock on the next load.
    startDate: isoDateDaysFromToday(21),
    endDate: isoDateDaysFromToday(25),
    customerId: priceBook?.customerId ?? customerId,
    priceBookId: priceBook?.id ?? DEFAULT_PRICE_BOOK_ID,
    priceBookSnapshot,
    market,
    areas: [],
    codes: {},
    expenseMode: "all",
    expRatesAll: { ...DEFAULT_EXPENSE_RATES },
    expRatesArea: {},
    taxRatesArea: {},
    taxModelVersion: 4,
    laborTaxRate: 0,
    equipmentTaxRate: 0,
    shippingTaxRate: 0,
    overallProjectTaxRate: 0,
    snapshotLocked: false,
  }
}

export function safeDraft(value: unknown): WorkspaceDraft | null {
  if (!value || typeof value !== "object") return null
  const draft = value as Partial<WorkspaceDraft>
  if (!Array.isArray(draft.areas) || !draft.codes || typeof draft.codes !== "object") return null
  const dateRange = normalizeDateRange(
    typeof draft.startDate === "string" ? draft.startDate : DEFAULT_START_DATE,
    typeof draft.endDate === "string" ? draft.endDate : DEFAULT_END_DATE
  )
  const expRatesAll = normalizeExpenseRates(draft.expRatesAll, DEFAULT_EXPENSE_RATES)
  const market = safeMarket(draft.market)
  const priceBookId = typeof draft.priceBookId === "string" && draft.priceBookId.trim() ? draft.priceBookId : DEFAULT_PRICE_BOOK_ID
  const areas = normalizeAreaShapes(draft.areas, market)
  const storedPriceBookSnapshot = safePriceBookSnapshot(draft.priceBookSnapshot, priceBookId, market)
  const priceBookSnapshot = areas.some((area) => area.customerEquipment.length)
    ? enableCustomerOwnedEquipment(storedPriceBookSnapshot, market)
    : storedPriceBookSnapshot
  const taxRatesArea = safeTaxRatesByArea(draft.taxRatesArea)
  const taxModel = normalizeDraftTaxModel({
    areas,
    taxRatesByArea: taxRatesArea,
    taxModelVersion: draft.taxModelVersion,
    snapshotLocked: Boolean(draft.snapshotLocked),
    laborTaxRate: draft.laborTaxRate,
    equipmentTaxRate: draft.equipmentTaxRate,
    shippingTaxRate: draft.shippingTaxRate,
    overallProjectTaxRate: draft.overallProjectTaxRate,
  })
  return {
    projectName: safeEditableText(draft.projectName, DEFAULT_PROJECT_NAME),
    projectId: safeEditableText(draft.projectId, DEFAULT_PROJECT_ID),
    estimateProvidedFor: safeEditableText(draft.estimateProvidedFor, DEFAULT_ESTIMATE_PROVIDED_FOR),
    projectLocation: safeEditableText(draft.projectLocation, DEFAULT_PROJECT_LOCATION),
    estimateNote: normalizeEstimateNote(draft.estimateNote),
    quotedBy: safeEditableText(draft.quotedBy, DEFAULT_QUOTED_BY),
    quoteCreated: isValidISODate(draft.quoteCreated ?? "") ? draft.quoteCreated ?? DEFAULT_QUOTE_CREATED : DEFAULT_QUOTE_CREATED,
    ukQuoteNumber: normalizeUkQuoteNumber(draft.ukQuoteNumber),
    clientVendorId: safeText(draft.clientVendorId, DEFAULT_CLIENT_VENDOR_ID),
    clientPoNumber: safeText(draft.clientPoNumber, DEFAULT_CLIENT_PO_NUMBER),
    status: estimateStatus(draft.status),
    startDate: dateRange.startDate,
    endDate: dateRange.endDate,
    customerId: typeof draft.customerId === "string" && draft.customerId.trim()
      ? draft.customerId
      : DEMO_CLIENT_CUSTOMER_ID,
    priceBookId,
    priceBookSnapshot,
    market,
    areas,
    codes: sanitizeCodesForAreas(
      areas,
      trimCodesToDayCount(normalizeCodes(draft.codes), dateRange.numDays)
    ),
    expenseMode: draft.expenseMode === "area" ? "area" : "all",
    expRatesAll,
    expRatesArea: normalizeExpenseOverridesByArea(draft.expRatesArea, expRatesAll),
    ...taxModel,
    snapshotLocked: Boolean(draft.snapshotLocked),
  }
}

function enableCustomerOwnedEquipment(priceBook: PriceBook, market: RateCardMarket): PriceBook {
  const marketPricing = priceBook.marketPricing?.[market]
    ? {
        ...priceBook.marketPricing,
        [market]: {
          ...priceBook.marketPricing[market],
          customerOwnedEquipmentEnabled: true,
        },
      }
    : priceBook.marketPricing

  return {
    ...priceBook,
    customerOwnedEquipmentEnabled: true,
    marketPricing,
  }
}

export function estimateTotalsForDraft(draft: WorkspaceDraft, options: PricingOptions = pricingOptionsFromAdminCatalog() ?? builtinPricingOptions()) {
  const dateRange = normalizeDateRange(draft.startDate, draft.endDate)
  const market = safeMarket(draft.market)
  const priceBook = priceBookForMarket(draft.priceBookSnapshot ?? priceBookForId(draft.priceBookId, options), market)
  return buildEstimateTotals({
    areas: draft.areas,
    codes: trimCodesToDayCount(draft.codes, dateRange.numDays),
    dayCount: dateRange.numDays,
    priceBook,
    expenseBaseRates: normalizeExpenseRates(draft.expRatesAll, DEFAULT_EXPENSE_RATES),
    expenseOverridesByArea: normalizeExpenseOverridesByArea(draft.expRatesArea, draft.expRatesAll),
    taxRatesByArea: draft.taxRatesArea,
    taxModelVersion: draft.taxModelVersion,
    laborTaxRate: draft.laborTaxRate,
    equipmentTaxRate: draft.equipmentTaxRate,
    shippingTaxRate: draft.shippingTaxRate,
    overallProjectTaxRate: draft.overallProjectTaxRate,
    taxesEnabled: estimateTaxesEnabled(market, priceBook.currency),
  })
}

export function safeEstimateVersions(value: unknown): EstimateVersion[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((version) => {
    if (!version || typeof version !== "object") return []
    const maybeVersion = version as Partial<EstimateVersion>
    const draft = safeDraft(maybeVersion.draft)
    if (!draft || typeof maybeVersion.id !== "string" || typeof maybeVersion.version !== "number") return []
    return [
      {
        id: maybeVersion.id,
        version: maybeVersion.version,
        createdAt: typeof maybeVersion.createdAt === "string" ? maybeVersion.createdAt : new Date().toISOString(),
        status: estimateStatus(maybeVersion.status),
        snapshotLocked: Boolean(maybeVersion.snapshotLocked),
        eventTotal: typeof maybeVersion.eventTotal === "number" && Number.isFinite(maybeVersion.eventTotal)
          ? maybeVersion.eventTotal
          : estimateTotalsForDraft(draft).eventTotal,
        draft,
      },
    ]
  })
}

export function safeProjectStatus(value: unknown): ProjectStatus {
  return value === "archived" ? "archived" : "active"
}

export function projectDisplayStatus(status: ProjectStatus, draft: Pick<WorkspaceDraft, "startDate" | "endDate">, today = todayISO()): ProjectDisplayStatus {
  if (status === "archived") return "archived"
  const range = normalizeDateRange(draft.startDate, draft.endDate)
  return range.startDate > today ? "upcoming" : "active"
}

/**
 * Move unreadable storage aside instead of deleting it. Keeps the most recent few
 * snapshots so a bad load can be diagnosed — or handed back — rather than silently
 * costing a PM every estimate they have.
 */
export function quarantineLocalEstimates() {
  try {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-")
    for (const key of [STORAGE_KEY, ESTIMATES_STORAGE_KEY]) {
      const raw = window.localStorage.getItem(key)
      if (raw) window.localStorage.setItem(`${RECOVERY_KEY_PREFIX}${key}-${stamp}`, raw)
      window.localStorage.removeItem(key)
    }
    // Prune per source key: the keys embed the source name, so a plain sort would order
    // by name before stamp and delete the newest estimates snapshot while keeping stale
    // workspace ones. Within one source the stamp is the suffix, so sorting works.
    for (const source of [STORAGE_KEY, ESTIMATES_STORAGE_KEY]) {
      const familyPrefix = `${RECOVERY_KEY_PREFIX}${source}-`
      const familyKeys = Object.keys(window.localStorage)
        .filter((key) => key.startsWith(familyPrefix))
        .sort()
      for (const key of familyKeys.slice(0, Math.max(0, familyKeys.length - MAX_RECOVERY_SNAPSHOTS))) {
        window.localStorage.removeItem(key)
      }
    }
  } catch (error) {
    console.error("Could not quarantine saved estimates", error)
  }
}

export function safeEstimateRecords(value: unknown): EstimateRecord[] {
  if (!Array.isArray(value)) return []
  const records = value.flatMap((record) => {
    if (!record || typeof record !== "object") return []
    const maybeRecord = record as Partial<EstimateRecord>
    // One unreadable estimate must never take the others down with it: parsing a record
    // can throw on malformed areas, and this effect's caller would otherwise treat that
    // as "storage is corrupt" and discard every project the PM has.
    try {
      const draft = safeDraft(maybeRecord.draft)
      if (!draft || typeof maybeRecord.id !== "string") return []
      return [
        {
          id: maybeRecord.id,
          projectRecordId: typeof maybeRecord.projectRecordId === "string" && maybeRecord.projectRecordId.trim()
            ? maybeRecord.projectRecordId
            : projectRecordIdForDraft(draft),
          ownerId: typeof maybeRecord.ownerId === "string" && maybeRecord.ownerId ? maybeRecord.ownerId : null,
          optionName: safeEditableText(maybeRecord.optionName, ""),
          projectStatus: safeProjectStatus(maybeRecord.projectStatus),
          owner: safeText(maybeRecord.owner, DEFAULT_ESTIMATE_OWNER),
          createdAt: typeof maybeRecord.createdAt === "string" ? maybeRecord.createdAt : new Date().toISOString(),
          updatedAt: typeof maybeRecord.updatedAt === "string" ? maybeRecord.updatedAt : new Date().toISOString(),
          draft,
          versions: safeEstimateVersions(maybeRecord.versions),
          invoices: normalizeInvoiceRecords(maybeRecord.invoices),
        },
      ]
    } catch (error) {
      console.error("Skipped an unreadable estimate record", maybeRecord.id, error)
      return []
    }
  })
  return normalizeEstimateRecordOptions(records)
}

export function normalizeEstimateRecordOptions(records: EstimateRecord[]) {
  const optionCounts = new Map<string, number>()
  return records.map((record) => {
    const index = optionCounts.get(record.projectRecordId) ?? 0
    optionCounts.set(record.projectRecordId, index + 1)
    return {
      ...record,
      optionName: record.optionName.trim() || optionLabelForIndex(index),
    }
  })
}

export function sameEstimateRecords(left: EstimateRecord[], right: EstimateRecord[]) {
  return JSON.stringify(left) === JSON.stringify(right)
}

export function projectSummariesFromRecords(records: EstimateRecord[]): ProjectSummary[] {
  const projects = new Map<string, ProjectSummary>()
  for (const record of records) {
    const existing = projects.get(record.projectRecordId)
    if (!existing) {
      projects.set(record.projectRecordId, {
        id: record.projectRecordId,
        ownerId: record.ownerId,
        status: record.projectStatus,
        owner: record.owner,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
        draft: record.draft,
        options: [record],
      })
      continue
    }

    existing.options.push(record)
    if (!existing.ownerId && record.ownerId) existing.ownerId = record.ownerId
    if (new Date(record.updatedAt).getTime() > new Date(existing.updatedAt).getTime()) {
      existing.updatedAt = record.updatedAt
      existing.draft = record.draft
    }
    if (record.projectStatus === "archived") existing.status = "archived"
  }

  return [...projects.values()].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
}

export function localAdminOverviewRows(records: EstimateRecord[], options: PricingOptions): AdminEstimateOverview[] {
  return records
    .map((record): AdminEstimateOverview => {
      const draft = record.draft
      const market = safeMarket(draft.market)
      const priceBook = priceBookForMarket(draft.priceBookSnapshot ?? priceBookForId(draft.priceBookId, options), market)
      const totals = estimateTotalsForDraft(draft, options)

      return {
        id: record.id,
        clientDraftId: record.id,
        ownerId: record.ownerId ?? "",
        ownerName: record.owner,
        ownerEmail: "",
        customerId: draft.customerId,
        customerName: customerName(draft.customerId, options),
        projectRecordId: record.projectRecordId,
        projectCode: draft.projectId || "No project ID",
        projectName: draft.projectName || "Untitled project",
        projectStatus: record.projectStatus,
        startDate: draft.startDate,
        endDate: draft.endDate,
        market,
        optionName: record.optionName,
        status: draft.status,
        currency: priceBook.currency,
        total: totals.eventTotal,
        revisionCount: record.versions.length,
        estimateDocument: record,
        staffingAssignments: buildStaffingAssignmentsFromDraft(draft, draft.startDate, draft.endDate),
        updatedAt: record.updatedAt,
      }
    })
    .sort((left, right) => new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime())
}

export function makeEstimateRecord(
  draft: WorkspaceDraft,
  id = makeId("estimate"),
  options: Partial<Pick<EstimateRecord, "projectRecordId" | "ownerId" | "optionName" | "projectStatus" | "owner">> = {}
): EstimateRecord {
  const now = new Date().toISOString()
  return {
    id,
    projectRecordId: options.projectRecordId ?? projectRecordIdForDraft(draft),
    ownerId: options.ownerId ?? null,
    optionName: options.optionName ?? optionLabelForIndex(0),
    projectStatus: options.projectStatus ?? "active",
    owner: options.owner ?? DEFAULT_ESTIMATE_OWNER,
    createdAt: now,
    updatedAt: now,
    draft,
    versions: [],
    invoices: [],
  }
}

export function upsertEstimateRecord(records: EstimateRecord[], estimateId: string, draft: WorkspaceDraft) {
  const now = new Date().toISOString()
  const existing = records.find((record) => record.id === estimateId)
  // Opening an estimate re-applies the same draft. A record only gets a new updatedAt
  // when its content actually changed — otherwise merely viewing an estimate on a stale
  // device would win the sync merge ("last viewed" instead of "last edited") and push
  // old content over newer server work.
  if (existing && jsonValuesEqual(existing.draft, draft)) {
    return records
  }
  const projectRecordId = existing?.projectRecordId ?? projectRecordIdForDraft(draft)
  const projectFields = projectFieldsFromDraft(draft)
  const nextRecord: EstimateRecord = {
    id: estimateId,
    projectRecordId,
    ownerId: existing?.ownerId ?? null,
    optionName: existing?.optionName ?? optionLabelForIndex(0),
    projectStatus: existing?.projectStatus ?? "active",
    owner: existing?.owner ?? DEFAULT_ESTIMATE_OWNER,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    draft,
    versions: existing?.versions ?? [],
    invoices: existing?.invoices ?? [],
  }
  const nextRecords = records
    .filter((record) => record.id !== estimateId)
    .map((record) => {
      if (record.projectRecordId !== projectRecordId) return record
      // A locked option keeps its own dates, customer and market: inheriting them would
      // re-price — and permanently trim the coded days of — an estimate already in review.
      const nextDraft = applyProjectFieldsToDraft(record.draft, projectFields, {
        preservePricingFields: record.draft.snapshotLocked,
      })
      if (projectFieldsEqual(record.draft, nextDraft)) return record
      return { ...record, draft: nextDraft, updatedAt: now }
    })
  return normalizeEstimateRecordOptions([nextRecord, ...nextRecords])
}

export function makeEstimateVersion(draft: WorkspaceDraft, version: number): EstimateVersion {
  return {
    id: makeId("version"),
    version,
    createdAt: new Date().toISOString(),
    status: draft.status,
    snapshotLocked: draft.snapshotLocked,
    eventTotal: estimateTotalsForDraft(draft).eventTotal,
    draft,
  }
}

export function sameRevisionDraft(left: WorkspaceDraft, right: WorkspaceDraft) {
  return jsonValuesEqual(left, right)
}

export function latestEstimateVersion(record: EstimateRecord) {
  return record.versions.reduce<EstimateVersion | null>(
    (latest, version) => (!latest || version.version > latest.version ? version : latest),
    null
  )
}

export function nextVersionNumber(record: EstimateRecord) {
  return record.versions.reduce((max, version) => Math.max(max, version.version), 0) + 1
}

export function shouldCheckpointBeforeRestore(record: EstimateRecord, restoringVersion: EstimateVersion) {
  if (sameRevisionDraft(record.draft, restoringVersion.draft)) return false
  const latestVersion = latestEstimateVersion(record)
  if (latestVersion && sameRevisionDraft(record.draft, latestVersion.draft)) return false
  return true
}

export function recordHasEstimateValue(record: EstimateRecord) {
  return estimateTotalsForDraft(record.draft).eventTotal > 0 || record.versions.length > 0
}

export function hasPostStartLockedVersion(record: EstimateRecord, startDate: string) {
  return record.versions.some((version) =>
    version.snapshotLocked && dateValueToLocalISO(version.createdAt) >= startDate
  )
}

export function applyStartDateAutoLocks(records: EstimateRecord[], today = todayISO()) {
  let changed = false
  const nextRecords = records.map((record) => {
    if (record.projectStatus === "archived") return record
    if (record.draft.snapshotLocked) return record
    if (!recordHasEstimateValue(record)) return record

    const range = normalizeDateRange(record.draft.startDate, record.draft.endDate)
    if (range.startDate > today) return record
    if (hasPostStartLockedVersion(record, range.startDate)) return record

    const checkpointDraft: WorkspaceDraft = {
      ...record.draft,
      status: "review",
      snapshotLocked: true,
    }
    changed = true
    return {
      ...record,
      draft: checkpointDraft,
      updatedAt: new Date().toISOString(),
      versions: [...record.versions, makeEstimateVersion(checkpointDraft, nextVersionNumber(record))],
    }
  })

  return {
    changed,
    records: changed ? normalizeEstimateRecordOptions(nextRecords) : records,
  }
}

export function formatShortDateTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(date)
}

export function formatShortTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "locally"
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(date)
}

export function selectionBounds(selection: SelectionState) {
  if (!selection.anchor || !selection.focus) return null
  if (selection.anchor.areaId !== selection.focus.areaId) return null
  return {
    areaId: selection.anchor.areaId,
    rowStart: Math.min(selection.anchor.row, selection.focus.row),
    rowEnd: Math.max(selection.anchor.row, selection.focus.row),
    dayStart: Math.min(selection.anchor.day, selection.focus.day),
    dayEnd: Math.max(selection.anchor.day, selection.focus.day),
  }
}

export function staffGridRoleName(name: string) {
  if (name === "VIP Support Lead") return "VIP Lead"
  if (name === "VIP Support Technician") return "VIP Tech"
  return name.replace(/\bTechnician\b/g, "Tech")
}

export function readStoredTheme(): ThemeMode {
  if (typeof window === "undefined") return "light"
  return window.localStorage.getItem(THEME_STORAGE_KEY) === "dark" ? "dark" : "light"
}

export function subscribeTheme(callback: () => void) {
  if (typeof window === "undefined") return () => {}
  const handleChange = () => callback()
  window.addEventListener("storage", handleChange)
  window.addEventListener(THEME_CHANGE_EVENT, handleChange)
  return () => {
    window.removeEventListener("storage", handleChange)
    window.removeEventListener(THEME_CHANGE_EVENT, handleChange)
  }
}

export function readServerTheme(): ThemeMode {
  return "light"
}
