"use client"

import * as React from "react"
import {
  LockKeyhole,
  RefreshCw,
  X,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { AdminCustomerPricingPage } from "@/components/admin-customer-pricing"
import { AdminEstimateOverviewPage } from "@/components/admin-estimate-overview"
import { AdminInvoiceOverviewPage } from "@/components/admin-invoice-overview"
import { AdminFinancialForecastPage } from "@/components/admin-financial-forecast"
import { AdminStaffingForecastPage } from "@/components/admin-staffing-forecast"
import { AdminUserRolesPage } from "@/components/admin-user-roles"
import { AdminProjectDeletionPage } from "@/components/admin-project-deletion"
import { AdminOnly, ReviewerAdminOnly, useAuth } from "@/components/auth"
import { EstimateBreakdownView } from "@/components/workspace/breakdown-view"
import { ClientEstimatePrintDocument } from "@/components/workspace/client-print-document"
import { EquipmentPickerSheet, EquipmentView } from "@/components/workspace/equipment-view"
import { ExpensesView } from "@/components/workspace/expenses-view"
import { InvoicingView } from "@/components/workspace/invoicing-view"
import { LeftNav } from "@/components/workspace/left-nav"
import { MiscellaneousView } from "@/components/workspace/miscellaneous-view"
import { PlanningView } from "@/components/workspace/planning-view"
import { ProjectsIndexView } from "@/components/workspace/projects-index-view"
import { ReadOnlyEstimateView } from "@/components/workspace/read-only-estimate-view"
import { ReadOnlyInvoiceView } from "@/components/workspace/read-only-invoice-view"
import { RevisionComparePage } from "@/components/workspace/revision-history-view"
import { ReviewView, SummaryRail } from "@/components/workspace/review-view"
import { PositionPickerSheet, StaffGrid } from "@/components/workspace/staff-grid"
import {
  STORAGE_KEY,
  ESTIMATES_STORAGE_KEY,
  cloudSyncStatusLabel,
  errorText,
  pushFailuresText,
  ACTIVE_ESTIMATE_ID_STORAGE_KEY,
  THEME_STORAGE_KEY,
  THEME_CHANGE_EVENT,
  DEFAULT_PROJECT_NAME,
  DEFAULT_PROJECT_ID,
  DEFAULT_ESTIMATE_PROVIDED_FOR,
  DEFAULT_PROJECT_LOCATION,
  DEFAULT_QUOTED_BY,
  DEFAULT_QUOTE_CREATED,
  DEFAULT_CLIENT_VENDOR_ID,
  DEFAULT_CLIENT_PO_NUMBER,
  DEFAULT_START_DATE,
  DEFAULT_END_DATE,
  DEFAULT_PRICE_BOOK_ID,
  DEMO_CLIENT_CUSTOMER_ID,
  customers,
  rateCardMarkets,
  priceBooks,
  seedAreas,
  areaPresets,
  demoClientRoleLibrary,
  roleLibraryForMarket,
  seedCodes,
  workCodes,
  emptySelection,
  emptyCodeDrag,
  parseMoney,
  parsePercent,
  dayLabel,
  makeId,
  normalizeAreaCodeInput,
  uniqueAreaCode,
  suggestedAreaCode,
  cloneAreas,
  builtinPricingOptions,
  activePriceBookForCustomer,
  loadSupabaseRuntimePricing,
  pricingOptionsFromAdminCatalog,
  isRecord,
  roleLibraryForRateCard,
  equipmentCatalogForRateCard,
  readAdminEquipmentCatalog,
  equipmentCatalogItemForLine,
  equipmentLineUnitPrice,
  equipmentLineQuantity,
  equipmentLineDetail,
  equipmentLineFromRate,
  reRateAreasToPriceBook,
  rateChangeNotice,
  parseEquipmentQuantity,
  cloneCodes,
  roleAllowsWorkCode,
  removeRowCodes,
  shiftCodesAfterRowRemoval,
  initialAreaName,
  areaCodeIssuesById,
  areaCodeWarningLines,
  safeMarket,
  marketConfigFor,
  priceBookForId,
  priceBookForMarket,
  clonePriceBookSnapshot,
  todayISO,
  defaultPriceBookForCustomer,
  blankWorkspaceDraft,
  safeDraft,
  estimateTotalsForDraft,
  quarantineLocalEstimates,
  safeEstimateRecords,
  normalizeEstimateRecordOptions,
  projectSummariesFromRecords,
  localAdminOverviewRows,
  makeEstimateRecord,
  sampleEstimateRecords,
  upsertEstimateRecord,
  makeEstimateVersion,
  sameRevisionDraft,
  nextVersionNumber,
  shouldCheckpointBeforeRestore,
  applyStartDateAutoLocks,
  formatShortTime,
  selectionBounds,
  readStoredTheme,
  subscribeTheme,
  readServerTheme,
  type ViewMode,
  type AppView,
  type ExpenseMode,
  type EstimateStatus,
  type RateCardMarket,
  type ThemeMode,
  type PricingOptions,
  type RuntimePricingAssets,
  type SelectionCell,
  type SelectionState,
  type CodeDragState,
  type AreaDropPlacement,
  type PositionPickerTarget,
  type EquipmentPickerTarget,
  type RevisionCompareTarget,
  type WorkspaceDraft,
  type EstimateVersion,
  type EstimateRecord,
  type CloudSyncState,
  type BrowserSupabaseClient,
  INVOICING_ENABLED,
} from "@/components/workspace/workspace-foundation"
import type { AdminEstimateOverview } from "@/lib/admin-estimate-overview"
import { createActionGuard } from "@/lib/action-guard"
import { hasReviewerAdminAccess, isReviewerOnlyAdminView } from "@/lib/reviewer-admin-access"
import {
  MAX_EVENT_DAYS,
  addDaysISO,
  buildDateColumns,
  formatDateRange,
  isPlausibleEventDate,
  normalizeDateRange,
} from "@/lib/dates"
import {
  buildEstimateBreakdownPdf,
  estimateBreakdownPdfFilename,
  type BreakdownPdfInput,
} from "@/lib/estimate-breakdown-pdf"
import { estimateTaxesEnabled } from "@/lib/estimate-company-details"
import { DEFAULT_EQUIPMENT_RATES, type EquipmentAssetOwner, type EquipmentRateOption } from "@/lib/equipment-catalog"
import { displayRateCardLabel } from "@/lib/rate-card-label"
import { deleteOutcomeAllowsLocalRemoval } from "@/lib/delete-outcome"
import { currencyForPricingMarket, itemsForPricingMarket } from "@/lib/market-pricing-assets"
import { downloadPdfBlob } from "@/lib/pdf-download"
import {
  invoiceLinesFromEstimate,
  nextInvoiceNumber,
  nextInvoiceSequence,
  remainingInvoiceLines,
  type InvoiceRecord,
  type InvoiceRecordUpdate,
} from "@/lib/invoice-lines"
import {
  DEFAULT_EXPENSE_RATES,
  DEFAULT_MISCELLANEOUS_AMOUNTS,
  DEFAULT_TAX_RATES,
  applyTaxRateToAreas,
  auditEstimateTotals,
  buildEstimateTotals,
  codeKey,
  normalizeIspCircuits,
  normalizeMiscellaneousAmounts,
  roundCurrency,
  type Area,
  type ExpenseRateOverrides,
  type ExpenseRates,
  type IspCircuitLine,
  type MiscellaneousKey,
  type PlanningCode,
  type PriceBook,
  type Role,
  type TaxModelVersion,
  type TaxRates,
  type WorkCode,
} from "@/lib/estimate-totals"
import {
  PROJECT_DELETE_OWNER_ERROR,
  PROJECT_STATUS_OWNER_ERROR,
  applyDeletedEstimateTombstones,
  canManageProjectStatus,
  canSyncRecord,
  estimateTombstonesStorageKey,
  isUuid,
  mergeEstimateTombstones,
  mergeRecordsWithTombstones,
  normalizeEstimateTombstones,
  type EstimateTombstone,
  type SyncableRecord,
} from "@/lib/estimate-sync-mapping"
import { planEstimateRecordSave, planExternalRecordMerge } from "@/lib/estimate-save-state"
import { normalizeStaffingLabel } from "@/lib/role-rates"
import { getBrowserSupabaseClient } from "@/lib/supabase/browser"
import { loadCustomerInvoiceBillTo } from "@/lib/supabase/customer-billing"
import { deleteEstimateRecord, pullEstimateRecords, pushEstimateRecords } from "@/lib/supabase/estimates"
import {
  createProjectDeletionApi,
  pendingRequestByProject,
  projectDeletionUnavailableMessage,
  type ProjectDeletionRequest,
} from "@/lib/project-deletion-ui"
import {
  applyProjectFieldsToDraft,
  isDemoClientCustomer,
  optionLabelForIndex,
  projectFieldsFromDraft,
  remapStaffingCodesForDateRange,
  type ProjectFields,
  type ProjectStatus,
} from "@/lib/project-options"
import {
  reorderedRowIndexes,
  reorderRowCodes,
  reorderRows,
  type RowDropPlacement,
} from "@/lib/staff-row-order"
import { staffGridChooserPosition } from "@/lib/staff-grid-selection"
import { cn } from "@/lib/utils"
import type { AdminInvoiceOverview } from "@/lib/admin-invoice-overview"

export function EstimateWorkspace() {
  const { state: authState, role: authRole } = useAuth()
  const cloudUserId = authState.status === "signed-in" ? authState.session.user.id : null
  const demoSeedEnabled = authState.status === "unconfigured"
  const authEmail = authState.status === "signed-in" ? authState.session.user.email : null
  const canViewReviewerAdminInsights = hasReviewerAdminAccess(authRole, authEmail)
  const browserSupabaseClient = React.useMemo(() => getBrowserSupabaseClient(), [])
  const gridRef = React.useRef<HTMLDivElement>(null)
  const dragClickGuardRef = React.useRef(false)
  const codeDragRef = React.useRef<CodeDragState>(emptyCodeDrag)
  const theme = React.useSyncExternalStore(subscribeTheme, readStoredTheme, readServerTheme)
  const [appView, setAppView] = React.useState<AppView>("estimates")
  const visibleAppView = isReviewerOnlyAdminView(appView) && !canViewReviewerAdminInsights
    ? "estimates"
    : appView
  const [pricingOptions, setPricingOptions] = React.useState<PricingOptions>(() => builtinPricingOptions())
  const [runtimePricingAssets, setRuntimePricingAssets] = React.useState<Record<string, RuntimePricingAssets>>({})
  const [adminCatalogReady, setAdminCatalogReady] = React.useState(false)
  const [view, setView] = React.useState<ViewMode>("staff")
  const [estimateScopeAreaId, setEstimateScopeAreaId] = React.useState<string | null>(null)
  const [selectedInvoiceId, setSelectedInvoiceId] = React.useState<string | null>(null)
  const [invoiceBillToState, setInvoiceBillToState] = React.useState<{
    customerId: string
    value: string | null
    error: string | null
  }>({ customerId: "", value: null, error: null })
  const [estimateId, setEstimateId] = React.useState<string | null>(null)
  const estimateIdRef = React.useRef<string | null>(null)
  React.useEffect(() => {
    estimateIdRef.current = estimateId
  }, [estimateId])
  const [estimateRecords, setEstimateRecords] = React.useState<EstimateRecord[]>([])
  const estimateRecordsRef = React.useRef<EstimateRecord[]>([])
  const [compareTarget, setCompareTarget] = React.useState<RevisionCompareTarget | null>(null)
  const [libraryPreview, setLibraryPreview] = React.useState<AdminEstimateOverview | null>(null)
  const [invoicePreview, setInvoicePreview] = React.useState<AdminInvoiceOverview | null>(null)
  const [lastSavedAt, setLastSavedAt] = React.useState<string | null>(null)
  const [localSavePending, setLocalSavePending] = React.useState(false)
  const [cloudSync, setCloudSync] = React.useState<CloudSyncState>({ status: "off" })
  const projectDeletionApi = React.useMemo(
    () => browserSupabaseClient ? createProjectDeletionApi(browserSupabaseClient) : null,
    [browserSupabaseClient]
  )
  const [projectDeletionRequests, setProjectDeletionRequests] = React.useState<ProjectDeletionRequest[]>([])
  /** Hydration attempt in flight or done — dedupes the effect. */
  const hydrateStartedRef = React.useRef(false)
  /** Hydration (pull + merge) COMPLETED — pushes are unsafe before this. */
  const cloudHydratedRef = React.useRef(false)
  /** Mirrors cloudUserId so the debounced flush can read it without re-identifying. */
  const cloudUserIdRef = React.useRef<string | null>(null)
  const pushedAtRef = React.useRef<Record<string, string>>({})
  const estimateTombstonesRef = React.useRef<EstimateTombstone[]>([])
  const pendingRecordsWriteRef = React.useRef<EstimateRecord[] | null>(null)
  const pendingRecordsWriteTimerRef = React.useRef<number | null>(null)
  const lastSerializedRecordsRef = React.useRef<string | null>(null)
  const actionGuard = React.useMemo(() => createActionGuard(), [])
  const actionReleaseTimersRef = React.useRef<Set<number>>(new Set())
  const runGuardedAction = React.useCallback(async (key: string, action: () => void | Promise<void>) => {
    if (!actionGuard.begin(key)) return
    try {
      await action()
    } finally {
      const timer = window.setTimeout(() => {
        actionGuard.release(key)
        actionReleaseTimersRef.current.delete(timer)
      }, 600)
      actionReleaseTimersRef.current.add(timer)
    }
  }, [actionGuard])
  React.useEffect(() => () => {
    for (const timer of actionReleaseTimersRef.current) window.clearTimeout(timer)
    actionReleaseTimersRef.current.clear()
    actionGuard.clear()
  }, [actionGuard])
  /** Id of the blank estimate the loader invents when storage is empty. It carries a
   *  fresh timestamp, so it must never win the merge against the server's real work. */
  const placeholderRecordIdRef = React.useRef<string | null>(null)
  const [projectName, setProjectName] = React.useState(DEFAULT_PROJECT_NAME)
  const [projectId, setProjectId] = React.useState(DEFAULT_PROJECT_ID)
  const [estimateProvidedFor, setEstimateProvidedFor] = React.useState(DEFAULT_ESTIMATE_PROVIDED_FOR)
  const [projectLocation, setProjectLocation] = React.useState(DEFAULT_PROJECT_LOCATION)
  const [estimateNote, setEstimateNote] = React.useState("")
  const [quotedBy, setQuotedBy] = React.useState(DEFAULT_QUOTED_BY)
  const [quoteCreated, setQuoteCreated] = React.useState(DEFAULT_QUOTE_CREATED)
  const [ukQuoteNumber, setUkQuoteNumber] = React.useState("")
  const [clientVendorId, setClientVendorId] = React.useState(DEFAULT_CLIENT_VENDOR_ID)
  const [clientPoNumber, setClientPoNumber] = React.useState(DEFAULT_CLIENT_PO_NUMBER)
  const [status, setStatus] = React.useState<EstimateStatus>("draft")
  const [startDate, setStartDate] = React.useState(DEFAULT_START_DATE)
  const [endDate, setEndDate] = React.useState(DEFAULT_END_DATE)
  const [dateRangeWarning, setDateRangeWarning] = React.useState<string | null>(null)
  const [customerId, setCustomerId] = React.useState(DEMO_CLIENT_CUSTOMER_ID)
  const [priceBookId, setPriceBookId] = React.useState(DEFAULT_PRICE_BOOK_ID)
  const [priceBookSnapshot, setPriceBookSnapshot] = React.useState<PriceBook>(() =>
    clonePriceBookSnapshot(priceBookForMarket(priceBookForId(DEFAULT_PRICE_BOOK_ID, builtinPricingOptions()), "US"))
  )
  const [market, setMarket] = React.useState<RateCardMarket>("US")
  const [areas, setAreas] = React.useState<Area[]>(() => cloneAreas(seedAreas))
  const [codes, setCodes] = React.useState(() => cloneCodes(seedCodes))
  const [selection, setSelection] = React.useState<SelectionState>(emptySelection)
  const [codeDrag, setCodeDrag] = React.useState<CodeDragState>(emptyCodeDrag)
  const [expenseMode, setExpenseMode] = React.useState<ExpenseMode>("all")
  const [expRatesAll, setExpRatesAll] = React.useState<ExpenseRates>(() => ({ ...DEFAULT_EXPENSE_RATES }))
  const [expRatesArea, setExpRatesArea] = React.useState<Record<string, ExpenseRateOverrides>>({})
  const [expenseBaseNotice, setExpenseBaseNotice] = React.useState<string | null>(null)
  const [pricingRefreshNotice, setPricingRefreshNotice] = React.useState<string | null>(null)
  const [pricingRefreshLoading, setPricingRefreshLoading] = React.useState(false)
  const [taxRatesArea, setTaxRatesArea] = React.useState<Record<string, TaxRates>>({
    keynote: DEFAULT_TAX_RATES,
    breakouts: DEFAULT_TAX_RATES,
    registration: DEFAULT_TAX_RATES,
    expo: DEFAULT_TAX_RATES,
  })
  const [taxModelVersion, setTaxModelVersion] = React.useState<TaxModelVersion>(4)
  const [laborTaxRate, setLaborTaxRate] = React.useState(0)
  const [equipmentTaxRate, setEquipmentTaxRate] = React.useState(0)
  const [shippingTaxRate, setShippingTaxRate] = React.useState(0)
  const [overallProjectTaxRate, setOverallProjectTaxRate] = React.useState(0)
  const [snapshotLocked, setSnapshotLocked] = React.useState(false)
  const [draftReady, setDraftReady] = React.useState(false)
  const [pdfExporting, setPdfExporting] = React.useState(false)
  const [breakdownPdf, setBreakdownPdf] = React.useState<{
    blob: Blob
    filename: string
    fingerprint: string
  } | null>(null)
  const [areaDraftName, setAreaDraftName] = React.useState(() => initialAreaName(seedAreas))
  const [areaDraftCode, setAreaDraftCode] = React.useState(() => suggestedAreaCode(initialAreaName(seedAreas), seedAreas))
  const [areaDraftCodeEdited, setAreaDraftCodeEdited] = React.useState(false)
  const [positionPickerTarget, setPositionPickerTarget] = React.useState<PositionPickerTarget | null>(null)
  const [positionQuery, setPositionQuery] = React.useState("")
  const [equipmentPickerTarget, setEquipmentPickerTarget] = React.useState<EquipmentPickerTarget | null>(null)
  const [equipmentQuery, setEquipmentQuery] = React.useState("")

  const appCustomers = pricingOptions.customers
  const appPriceBooks = pricingOptions.priceBooks
  const activeCustomer = appCustomers.find((customer) => customer.id === customerId) ?? appCustomers[0] ?? customers[0]
  const showDemoClientEstimateFields = isDemoClientCustomer(activeCustomer, DEMO_CLIENT_CUSTOMER_ID)
  const invoiceBillToMatchesCustomer = invoiceBillToState.customerId === customerId
  const invoiceBillTo = invoiceBillToMatchesCustomer ? invoiceBillToState.value : null
  const invoiceBillToError = invoiceBillToMatchesCustomer ? invoiceBillToState.error : null
  const invoiceBillToLoaded = !browserSupabaseClient || invoiceBillToMatchesCustomer
  const activeMarket = safeMarket(market)
  const activeMarketConfig = marketConfigFor(activeMarket)
  const customerPriceBooks = appPriceBooks.filter((priceBook) => priceBook.customerId === customerId)
  const activePriceBooks = customerPriceBooks.filter((priceBook) => priceBook.status === "active")
  const selectablePriceBooks = activePriceBooks.length ? activePriceBooks : customerPriceBooks
  // With several fiscal-year cards active at once, "Refresh rates" targets the card this
  // estimate is on when it is still active; only a retired card falls back to the newest.
  const currentActivePriceBook = activePriceBookForCustomer(pricingOptions, customerId, priceBookId)
  const capturedMarketPriceBook = priceBookForMarket(priceBookSnapshot, activeMarket)
  const activeRuntimePricing = runtimePricingAssets[capturedMarketPriceBook.id]
  // Legacy estimate snapshots may predate the UK overlay. Runtime assets prove that
  // UK pricing exists, so every working-estimate surface must render those rates as GBP.
  // When UK pricing is absent, retain the captured currency and rates unchanged.
  const activePriceBook = activeRuntimePricing
    ? {
        ...capturedMarketPriceBook,
        currency: currencyForPricingMarket(
          capturedMarketPriceBook.currency,
          activeRuntimePricing.marketRoleLibraries,
          activeMarket
        ),
      }
    : capturedMarketPriceBook
  const showCustomerOwnedEquipment = activePriceBook.customerOwnedEquipmentEnabled
  const activeRoleLibrary = activeRuntimePricing
    ? itemsForPricingMarket(activeRuntimePricing.roleLibrary, activeRuntimePricing.marketRoleLibraries, activeMarket)
    : adminCatalogReady
      ? roleLibraryForRateCard(customerId, activePriceBook.id, activeMarket)
        ?? (isUuid(activePriceBook.id) ? [] : roleLibraryForMarket(activeMarket))
      : roleLibraryForMarket(activeMarket)
  const hiddenVersions = customerPriceBooks.filter((priceBook) => priceBook.status !== "active")
  const equipmentCatalog = activeRuntimePricing
    ? itemsForPricingMarket(activeRuntimePricing.equipmentCatalog, activeRuntimePricing.marketEquipmentCatalogs, activeMarket)
    : adminCatalogReady
      ? readAdminEquipmentCatalog(customerId, activePriceBook.id, activeMarket)
        ?? (isUuid(activePriceBook.id) ? [] : DEFAULT_EQUIPMENT_RATES)
      : DEFAULT_EQUIPMENT_RATES
  const bounds = selectionBounds(selection)
  const pickerArea = areas.find((area) => area.id === positionPickerTarget?.areaId) ?? null
  const pickerPosition = typeof positionPickerTarget?.rowIndex === "number"
    ? pickerArea?.positions[positionPickerTarget.rowIndex] ?? null
    : null
  const equipmentPickerArea = areas.find((area) => area.id === equipmentPickerTarget?.areaId) ?? null
  const dateRange = normalizeDateRange(startDate, endDate)
  const dates = buildDateColumns(dateRange.startDate, dateRange.endDate)
  const dateWarning = dateRangeWarning
  const areaCodeIssues = areaCodeIssuesById(areas)
  const projectSummaries = React.useMemo(() => projectSummariesFromRecords(estimateRecords), [estimateRecords])
  const refreshProjectDeletionRequests = React.useCallback(async () => {
    if (!projectDeletionApi || !cloudUserId) {
      setProjectDeletionRequests([])
      return
    }
    try {
      setProjectDeletionRequests(await projectDeletionApi.listRequests("mine"))
    } catch (cause) {
      console.error("Could not load project deletion requests", cause)
    }
  }, [cloudUserId, projectDeletionApi])
  React.useEffect(() => {
    if (visibleAppView === "estimates") queueMicrotask(() => { void refreshProjectDeletionRequests() })
  }, [visibleAppView, refreshProjectDeletionRequests])
  const pendingDeletionByProject = React.useMemo(
    () => pendingRequestByProject(projectDeletionRequests),
    [projectDeletionRequests]
  )
  const localAdminForecastRows = React.useMemo(
    () => localAdminOverviewRows(estimateRecords, pricingOptions),
    [estimateRecords, pricingOptions]
  )
  const activeEstimateRecord = estimateRecords.find((record) => record.id === estimateId) ?? null
  const activeProjectSummary = activeEstimateRecord
    ? projectSummaries.find((project) => project.id === activeEstimateRecord.projectRecordId) ?? null
    : null
  const activeOptionName = activeEstimateRecord?.optionName ?? "Option A"
  const activeRevisionCount = activeEstimateRecord?.versions.length ?? 0
  const activeInvoices = activeEstimateRecord?.invoices ?? []
  const effectiveSelectedInvoiceId = activeInvoices.some((invoice) => invoice.id === selectedInvoiceId)
    ? selectedInvoiceId
    : activeInvoices[0]?.id ?? null
  const compareRecord = compareTarget
    ? estimateRecords.find((record) => record.id === compareTarget.recordId) ?? null
    : null
  const compareVersion = compareRecord && compareTarget
    ? compareRecord.versions.find((version) => version.id === compareTarget.versionId) ?? null
    : null
  const draftSaveStatusLabel = draftReady
    ? localSavePending
      ? "Saving locally..."
      : lastSavedAt
      ? `Autosaved ${formatShortTime(lastSavedAt)}`
      : "Working draft"
    : "Loading draft"
  const latestRevisionLabel = activeRevisionCount ? `Latest revision v${activeRevisionCount}` : "No saved revisions"
  const cloudSyncLabel = cloudSyncStatusLabel(cloudSync)
  const canRefreshCurrentRates = Boolean(currentActivePriceBook && (!snapshotLocked || dateRange.startDate > todayISO()))

  const updateCodeDrag = React.useCallback((next: CodeDragState | ((current: CodeDragState) => CodeDragState)) => {
    const resolved = typeof next === "function" ? next(codeDragRef.current) : next
    codeDragRef.current = resolved
    setCodeDrag(resolved)
  }, [])

  const setTheme = React.useCallback((nextTheme: ThemeMode | ((current: ThemeMode) => ThemeMode)) => {
    const resolvedTheme = typeof nextTheme === "function" ? nextTheme(readStoredTheme()) : nextTheme
    window.localStorage.setItem(THEME_STORAGE_KEY, resolvedTheme)
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT))
  }, [])

  React.useEffect(() => {
    const isDark = theme === "dark"
    document.documentElement.classList.toggle("dark", isDark)
  }, [theme])

  React.useEffect(() => {
    if (!INVOICING_ENABLED || view !== "invoicing") return
    const client = browserSupabaseClient
    if (!client) return

    let cancelled = false
    void loadCustomerInvoiceBillTo(client, customerId)
      .then((value) => {
        if (cancelled) return
        setInvoiceBillToState({ customerId, value, error: null })
      })
      .catch((error: unknown) => {
        if (cancelled) return
        console.error("Unable to load customer invoice bill-to details.", error)
        setInvoiceBillToState({
          customerId,
          value: null,
          error: "The current customer bill-to block could not be loaded. Refresh the page and try again.",
        })
      })

    return () => {
      cancelled = true
    }
  }, [browserSupabaseClient, customerId, view])

  const staffCellFromPoint = React.useCallback((clientX: number, clientY: number): SelectionCell | null => {
    const element = document.elementFromPoint(clientX, clientY)
    const cell = element?.closest<HTMLElement>("[data-staff-cell='true']")
    if (!cell?.dataset.areaId || !cell.dataset.row || !cell.dataset.day) return null
    return {
      areaId: cell.dataset.areaId,
      row: Number(cell.dataset.row),
      day: Number(cell.dataset.day),
    }
  }, [])

  const refreshSupabasePricingOptions = React.useCallback(async () => {
    const client = getBrowserSupabaseClient()
    if (!client) return null

    const runtimePricing = await loadSupabaseRuntimePricing(client)
    if (!runtimePricing) return null

    setPricingOptions(runtimePricing.options)
    setRuntimePricingAssets(runtimePricing.assetsByPriceBookId)
    return runtimePricing
  }, [])

  const refreshPricingOptions = React.useCallback(() => {
    const fallbackOptions = pricingOptionsFromAdminCatalog() ?? builtinPricingOptions()
    setPricingOptions(fallbackOptions)
    setRuntimePricingAssets({})
    setAdminCatalogReady(true)

    void refreshSupabasePricingOptions().catch((error: unknown) => {
      console.warn("Unable to load Supabase pricing; using local pricing fallback.", error)
      setRuntimePricingAssets({})
    })
  }, [refreshSupabasePricingOptions])

  function buildCurrentDraft(): WorkspaceDraft {
    return {
      projectName,
      projectId,
      estimateProvidedFor,
      projectLocation,
      estimateNote,
      quotedBy,
      quoteCreated,
      ukQuoteNumber,
      clientVendorId,
      clientPoNumber,
      status,
      startDate: dateRange.startDate,
      endDate: dateRange.endDate,
      customerId,
      priceBookId,
      priceBookSnapshot: clonePriceBookSnapshot(priceBookSnapshot),
      market: activeMarket,
      areas,
      codes,
      expenseMode,
      expRatesAll,
      expRatesArea,
      taxRatesArea,
      taxModelVersion,
      laborTaxRate,
      equipmentTaxRate,
      shippingTaxRate,
      overallProjectTaxRate,
      snapshotLocked,
    }
  }

  const applyWorkspaceDraft = React.useCallback((draft: WorkspaceDraft) => {
    setProjectName(draft.projectName)
    setProjectId(draft.projectId)
    setEstimateProvidedFor(draft.estimateProvidedFor)
    setProjectLocation(draft.projectLocation)
    setEstimateNote(draft.estimateNote)
    setQuotedBy(draft.quotedBy)
    setQuoteCreated(draft.quoteCreated)
    setUkQuoteNumber(draft.ukQuoteNumber)
    setClientVendorId(draft.clientVendorId)
    setClientPoNumber(draft.clientPoNumber)
    setStatus(draft.status)
    setStartDate(draft.startDate)
    setEndDate(draft.endDate)
    setDateRangeWarning(null)
    setCustomerId(draft.customerId)
    setPriceBookId(draft.priceBookId)
    setPriceBookSnapshot(clonePriceBookSnapshot(draft.priceBookSnapshot))
    setMarket(draft.market)
    setAreas(draft.areas)
    setCodes(draft.codes)
    setExpenseMode(draft.expenseMode)
    setExpRatesAll(draft.expRatesAll)
    setExpRatesArea(draft.expRatesArea)
    setExpenseBaseNotice(null)
    setTaxRatesArea(draft.taxRatesArea)
    setTaxModelVersion(draft.taxModelVersion)
    setLaborTaxRate(draft.laborTaxRate)
    setEquipmentTaxRate(draft.equipmentTaxRate)
    setShippingTaxRate(draft.shippingTaxRate)
    setOverallProjectTaxRate(draft.overallProjectTaxRate)
    setSnapshotLocked(draft.snapshotLocked)
    setEstimateScopeAreaId(null)
    const nextAreaDraftName = initialAreaName(draft.areas)
    setAreaDraftName(nextAreaDraftName)
    setAreaDraftCode(suggestedAreaCode(nextAreaDraftName, draft.areas))
    setAreaDraftCodeEdited(false)
    setSelection(emptySelection)
    updateCodeDrag(emptyCodeDrag)
  }, [updateCodeDrag])

  async function refreshCurrentRates() {
    if (pricingRefreshLoading) return

    if (!currentActivePriceBook) {
      window.alert("This customer does not have an active rate card yet.")
      return
    }

    if (!canRefreshCurrentRates) {
      window.alert("This option has already started or is locked. Restore or duplicate it before refreshing rates.")
      return
    }

    setPricingRefreshLoading(true)
    setPricingRefreshNotice("Fetching latest rate card...")

    let latestPricingOptions = pricingOptions
    let latestRuntimePricingAssets = runtimePricingAssets

    try {
      const runtimePricing = await refreshSupabasePricingOptions()
      if (runtimePricing) {
        latestPricingOptions = runtimePricing.options
        latestRuntimePricingAssets = runtimePricing.assetsByPriceBookId
      }
    } catch (error) {
      setPricingRefreshNotice(`Could not fetch the latest Supabase rates. Showing the last loaded rates. ${errorText(error)}`)
    } finally {
      setPricingRefreshLoading(false)
    }

    const latestActivePriceBook = activePriceBookForCustomer(latestPricingOptions, customerId, priceBookId)
    if (!latestActivePriceBook) {
      window.alert("This customer does not have an active rate card yet.")
      setPricingRefreshNotice(null)
      return
    }

    const nextPriceBook = priceBookForMarket(latestActivePriceBook, activeMarket)
    const source = rateSourceForBook(latestActivePriceBook.id, activeMarket, customerId, latestRuntimePricingAssets)
    if (!source) {
      setPricingRefreshNotice(
        `${nextPriceBook.label} rates were not changed because this card's ${activeMarket} rates are not available yet or have not been saved for this market.`
      )
      return
    }

    const rerated = reRateAreasToPriceBook(areas, nextPriceBook, source.roleLibrary, source.equipmentCatalog)

    setPriceBookId(latestActivePriceBook.id)
    setPriceBookSnapshot(clonePriceBookSnapshot(latestActivePriceBook))
    setAreas(rerated.areas)

    // Ticket 66: a rate refresh re-rates labor and equipment ONLY. Expense amounts, per-area
    // expense overrides, and tax rates are per-estimate decisions the estimator makes and must
    // survive a refresh — re-seeding them from the card silently discarded that work (an
    // un-edited card carries the hard-coded defaults, so overrides reverted to 700/65/180 and
    // taxes to 0%). New estimates are seeded separately, by draftWithRuntimePricingDefaults.

    if (snapshotLocked) {
      setStatus("draft")
      setTaxModelVersion(4)
      setSnapshotLocked(false)
    }

    setPricingRefreshNotice(
      rateChangeNotice(nextPriceBook.label, "Rates refreshed from", rerated.unmatchedRoles, rerated.unmatchedEquipment)
    )
  }

  function draftWithRuntimePricingDefaults(draft: WorkspaceDraft): WorkspaceDraft {
    const assets = runtimePricingAssets[draft.priceBookId]
    if (!assets) return draft
    return {
      ...draft,
      expRatesAll: { ...assets.expenseRates },
      expRatesArea: {},
      taxRatesArea: Object.fromEntries(draft.areas.map((area) => [area.id, { ...assets.taxRates }])),
      taxModelVersion: 4,
      laborTaxRate: assets.taxRates.labor,
      equipmentTaxRate: assets.taxRates.equipment,
      shippingTaxRate: assets.taxRates.shipping,
    }
  }

  const flushEstimateRecordWrites = React.useCallback(() => {
    if (pendingRecordsWriteTimerRef.current !== null) {
      window.clearTimeout(pendingRecordsWriteTimerRef.current)
      pendingRecordsWriteTimerRef.current = null
    }

    const records = pendingRecordsWriteRef.current
    if (!records) return

    pendingRecordsWriteRef.current = null
    const plan = planEstimateRecordSave(
      records,
      lastSerializedRecordsRef.current,
      pushedAtRef.current,
      (record) => canSyncRecord(record as unknown as SyncableRecord)
    )
    setLocalSavePending(false)
    if (!plan.shouldWrite) return
    window.localStorage.setItem(ESTIMATES_STORAGE_KEY, plan.serialized)
    lastSerializedRecordsRef.current = plan.serialized

    // Announce the server sync HERE rather than on every write. Reaching this line means bytes
    // really changed, so the lastSavedAt stamp below fires the cloud-push effect that resolves
    // the status. Announcing earlier could latch "Saving to server…" on for a no-op write that
    // never stamped, and so never triggered the push that would clear it.
    //
    // Records that cannot sync are excluded. They are skipped on every push and never enter
    // pushedAtRef, so on a pushedAtRef test alone they look unpushed forever — one nameless
    // draft was enough to keep the indicator lit permanently.
    if (cloudUserIdRef.current && cloudHydratedRef.current && plan.shouldAnnounceCloudSync) {
      setCloudSync({ status: "syncing" })
    }

    // Only stamp a save that actually wrote. Stamping every flush re-ran the cloud-push effect
    // (it watches lastSavedAt), whose re-render re-entered this path — the loop behind
    // "Autosaved" ticking forever while nothing had changed.
    setLastSavedAt(new Date().toISOString())
  }, [])

  React.useEffect(() => {
    cloudUserIdRef.current = cloudUserId
  }, [cloudUserId])

  const writeEstimateRecords = React.useCallback((records: EstimateRecord[]) => {
    if (JSON.stringify(records) === lastSerializedRecordsRef.current) return
    setLocalSavePending(true)
    pendingRecordsWriteRef.current = records
    if (pendingRecordsWriteTimerRef.current !== null) return

    pendingRecordsWriteTimerRef.current = window.setTimeout(flushEstimateRecordWrites, 250)
  }, [flushEstimateRecordWrites])

  React.useEffect(() => {
    window.addEventListener("pagehide", flushEstimateRecordWrites)
    window.addEventListener("beforeunload", flushEstimateRecordWrites)
    return () => {
      window.removeEventListener("pagehide", flushEstimateRecordWrites)
      window.removeEventListener("beforeunload", flushEstimateRecordWrites)
      flushEstimateRecordWrites()
    }
  }, [flushEstimateRecordWrites])

  const readStoredEstimateTombstones = React.useCallback(() => {
    if (!cloudUserId) return []
    try {
      const raw = window.localStorage.getItem(estimateTombstonesStorageKey(cloudUserId))
      return raw ? normalizeEstimateTombstones(JSON.parse(raw)) : []
    } catch (error) {
      console.warn("Ignored unreadable deleted-estimate markers", error)
      return []
    }
  }, [cloudUserId])

  const storeEstimateTombstones = React.useCallback((incoming: EstimateTombstone[]) => {
    const merged = mergeEstimateTombstones(estimateTombstonesRef.current, incoming)
    estimateTombstonesRef.current = merged
    if (!cloudUserId) return merged

    const key = estimateTombstonesStorageKey(cloudUserId)
    const serialized = JSON.stringify(merged)
    if (window.localStorage.getItem(key) !== serialized) {
      window.localStorage.setItem(key, serialized)
    }
    return merged
  }, [cloudUserId])

  const recordDeletedEstimateIds = React.useCallback((recordIds: Iterable<string>) => {
    const deletedAt = new Date().toISOString()
    return storeEstimateTombstones(
      [...recordIds].filter(Boolean).map((clientDraftId) => ({ clientDraftId, deletedAt }))
    )
  }, [storeEstimateTombstones])

  const commitEstimateRecords = React.useCallback((records: EstimateRecord[]) => {
    estimateRecordsRef.current = records
    setEstimateRecords(records)
    writeEstimateRecords(records)
  }, [writeEstimateRecords])

  /**
   * Push every estimate whose local copy is newer than what we last sent. Estimates built
   * on the offline catalog have no Supabase customer/rate card and are skipped — they stay
   * in this browser until the PM picks a real rate card, and the UI says so.
   */
  const pushRecords = React.useCallback(async (client: BrowserSupabaseClient, records: EstimateRecord[]) => {
    if (!cloudUserId) return

    const liveRecords = applyDeletedEstimateTombstones(records, estimateTombstonesRef.current)
    if (liveRecords !== records) commitEstimateRecords(liveRecords)

    const pending = liveRecords.filter((record) => pushedAtRef.current[record.id] !== record.updatedAt)
    if (!pending.length) {
      // Nothing outstanding: whatever the last outcome was, it still stands.
      return
    }

    setCloudSync((current) => (current.status === "syncing" ? current : { status: "syncing" }))

    const result = await pushEstimateRecords(
      client,
      pending as unknown as SyncableRecord[],
      cloudUserId,
      (record) => estimateTotalsForDraft((record as unknown as EstimateRecord).draft)
    )

    const pushedIds = new Set(result.pushedIds)
    for (const record of pending) {
      if (pushedIds.has(record.id)) pushedAtRef.current[record.id] = record.updatedAt
    }

    if (result.tombstonedIds.length) {
      const tombstonedIds = new Set(result.tombstonedIds)
      const tombstones = recordDeletedEstimateIds(tombstonedIds)
      for (const recordId of tombstonedIds) delete pushedAtRef.current[recordId]

      let nextRecords = applyDeletedEstimateTombstones(estimateRecordsRef.current, tombstones)
      if (!nextRecords.length) {
        nextRecords = [makeEstimateRecord(blankWorkspaceDraft(pricingOptions), makeId("estimate"), {
          projectRecordId: makeId("project"),
          ownerId: cloudUserId,
        })]
      }
      commitEstimateRecords(nextRecords)

      if (estimateIdRef.current && tombstonedIds.has(estimateIdRef.current)) {
        const nextRecord = nextRecords[0]
        setEstimateId(nextRecord.id)
        window.localStorage.setItem(ACTIVE_ESTIMATE_ID_STORAGE_KEY, nextRecord.id)
        applyWorkspaceDraft(nextRecord.draft)
      }
    }

    if (result.failures.length) {
      setCloudSync({ status: "error", message: pushFailuresText(result.failures) })
      return
    }
    setCloudSync({
      status: result.pushed ? "synced" : "local-only",
      at: new Date().toISOString(),
      skipped: result.skipped,
    })
  }, [
    applyWorkspaceDraft,
    cloudUserId,
    commitEstimateRecords,
    pricingOptions,
    recordDeletedEstimateIds,
  ])

  const cellAllowsWorkCode = React.useCallback(
    (cell: SelectionCell, code: WorkCode) => {
      const targetArea = areas.find((area) => area.id === cell.areaId)
      return roleAllowsWorkCode(targetArea?.positions[cell.row], code)
    },
    [areas]
  )

  const moveCodeToCell = React.useCallback(
    (areaId: string, row: number, day: number, source: SelectionCell & { code: WorkCode }) => {
      if (snapshotLocked) return
      if (!cellAllowsWorkCode({ areaId, row, day }, source.code)) return
      setCodes((current) => {
        const sourceKey = codeKey(source.row, source.day)
        const targetKey = codeKey(row, day)
        if (source.areaId === areaId && sourceKey === targetKey) return current

        const next = { ...current }
        const sourceAreaCodes = { ...(next[source.areaId] ?? {}) }
        const targetAreaCodes = source.areaId === areaId ? sourceAreaCodes : { ...(next[areaId] ?? {}) }

        targetAreaCodes[targetKey] = source.code
        delete sourceAreaCodes[sourceKey]

        next[source.areaId] = sourceAreaCodes
        next[areaId] = targetAreaCodes
        return next
      })
      setSelection(emptySelection)
    },
    [cellAllowsWorkCode, snapshotLocked]
  )

  const finishCodeDrag = React.useCallback(
    (suppressNextClick: boolean) => {
      updateCodeDrag(emptyCodeDrag)
      if (!suppressNextClick) {
        dragClickGuardRef.current = false
        return
      }
      window.setTimeout(() => {
        dragClickGuardRef.current = false
      }, 0)
    },
    [updateCodeDrag]
  )

  React.useEffect(() => {
    const timeout = window.setTimeout(refreshPricingOptions, 0)
    return () => window.clearTimeout(timeout)
  }, [refreshPricingOptions])

  React.useEffect(() => {
    const timeout = window.setTimeout(() => {
      try {
        const recordsRaw = window.localStorage.getItem(ESTIMATES_STORAGE_KEY)
        let records = recordsRaw ? safeEstimateRecords(JSON.parse(recordsRaw)) : []
        const storedTombstones = readStoredEstimateTombstones()
        estimateTombstonesRef.current = storedTombstones
        records = applyDeletedEstimateTombstones(records, storedTombstones)
        const activeEstimateId = window.localStorage.getItem(ACTIVE_ESTIMATE_ID_STORAGE_KEY)
        let activeRecord = activeEstimateId ? records.find((record) => record.id === activeEstimateId) : null

        if (!activeRecord) {
          const legacyRaw = window.localStorage.getItem(STORAGE_KEY)
          const legacyDraft = legacyRaw ? safeDraft(JSON.parse(legacyRaw)) : null
          if (!legacyDraft && !records.length && demoSeedEnabled) {
            // First visit in demo mode: open the populated sample, not an empty project.
            records = sampleEstimateRecords(builtinPricingOptions(), cloudUserId)
            activeRecord = records[0]
          } else {
            activeRecord = makeEstimateRecord(legacyDraft ?? blankWorkspaceDraft(), "estimate-default", { ownerId: cloudUserId })
            // Only a placeholder when there was nothing to restore it from.
            if (!legacyDraft && !records.length) placeholderRecordIdRef.current = activeRecord.id
            records = [activeRecord, ...records.filter((record) => record.id !== activeRecord?.id)]
          }
        }

        records = applyStartDateAutoLocks(records).records
        activeRecord = records.find((record) => record.id === activeRecord?.id) ?? records[0]

        estimateRecordsRef.current = records
        setEstimateRecords(records)
        setEstimateId(activeRecord.id)
        applyWorkspaceDraft(activeRecord.draft)
        writeEstimateRecords(records)
        window.localStorage.setItem(ACTIVE_ESTIMATE_ID_STORAGE_KEY, activeRecord.id)
      } catch (error) {
        // Never destroy the PM's only copy of their work. Set it aside under a recovery
        // key so it can be inspected or restored, rather than deleting it outright.
        console.error("Could not load saved estimates; quarantining them", error)
        quarantineLocalEstimates()
        const fallbackRecord = makeEstimateRecord(blankWorkspaceDraft(), "estimate-default", { ownerId: cloudUserId })
        estimateRecordsRef.current = [fallbackRecord]
        setEstimateRecords([fallbackRecord])
        setEstimateId(fallbackRecord.id)
        applyWorkspaceDraft(fallbackRecord.draft)
        writeEstimateRecords([fallbackRecord])
        window.localStorage.setItem(ACTIVE_ESTIMATE_ID_STORAGE_KEY, fallbackRecord.id)
      } finally {
        setDraftReady(true)
      }
    }, 0)

    return () => window.clearTimeout(timeout)
  }, [applyWorkspaceDraft, cloudUserId, demoSeedEnabled, readStoredEstimateTombstones, writeEstimateRecords])

  // --- Supabase sync -------------------------------------------------------
  // localStorage is a cache, not the record of truth. On first load we merge whatever the
  // server has with whatever this browser has (newest copy of each estimate wins), then
  // push anything the server is missing. After that, every local save is pushed.

  React.useEffect(() => {
    if (!draftReady || !cloudUserId || hydrateStartedRef.current) return
    const client = getBrowserSupabaseClient()
    if (!client) return

    // Started and completed are separate: pushes are gated on COMPLETED, so nothing is
    // pushed over the server before the merge has run. Deliberately not cancelled on
    // re-render (the user clicking around must not abandon the only hydration attempt);
    // stale state is avoided by reading through refs.
    hydrateStartedRef.current = true

    void (async () => {
      setCloudSync({ status: "syncing" })
      try {
        // Validate remote records to the full local shape BEFORE the merge: a malformed
        // remote row must be dropped here, not allowed to win the merge and then be
        // discarded post-merge — that would delete the good local copy that lost.
        const pulled = await pullEstimateRecords(client, cloudUserId)
        const remote = safeEstimateRecords(pulled.records)
        const tombstones = storeEstimateTombstones(pulled.tombstones)
        const tombstonedLocal = applyDeletedEstimateTombstones(estimateRecordsRef.current, tombstones)
        const tombstonedRemote = applyDeletedEstimateTombstones(remote, tombstones)

        for (const tombstone of tombstones) delete pushedAtRef.current[tombstone.clientDraftId]

        // Drop the blank placeholder once the server has real work to restore.
        const placeholderId = placeholderRecordIdRef.current
        const local = tombstonedRemote.length && placeholderId
          ? tombstonedLocal.filter((record) => record.id !== placeholderId)
          : tombstonedLocal

        const merged = safeEstimateRecords(
          mergeRecordsWithTombstones(
            local as unknown as SyncableRecord[],
            tombstonedRemote as unknown as SyncableRecord[],
            tombstones
          )
        )
        const nextRecords = merged.length
          ? merged
          : local.length
            ? local
            : [makeEstimateRecord(blankWorkspaceDraft(), makeId("estimate"), { projectRecordId: makeId("project"), ownerId: cloudUserId })]

        if (nextRecords.length) {
          placeholderRecordIdRef.current = null
          commitEstimateRecords(nextRecords)
          const currentId = estimateIdRef.current
          const activeRecord = nextRecords.find((record) => record.id === currentId) ?? nextRecords[0]
          if (activeRecord && activeRecord.id !== currentId) setEstimateId(activeRecord.id)
          if (activeRecord) applyWorkspaceDraft(activeRecord.draft)
        }

        cloudHydratedRef.current = true
        await pushRecords(client, nextRecords)
      } catch (error) {
        // Let a later render retry the whole hydration rather than silently running the
        // session unmerged.
        hydrateStartedRef.current = false
        setCloudSync({ status: "error", message: errorText(error) })
      }
    })()
  }, [
    applyWorkspaceDraft,
    cloudUserId,
    commitEstimateRecords,
    draftReady,
    pushRecords,
    storeEstimateTombstones,
  ])

  // `lastSavedAt` ticks on every local write (the autosave path updates the records ref
  // without setting state, so watching `estimateRecords` would miss most edits). Gated on
  // hydration having COMPLETED: pushing before the merge would overwrite fresher server
  // rows with whatever this browser happened to hold.
  React.useEffect(() => {
    if (!draftReady || !cloudUserId || !cloudHydratedRef.current || !lastSavedAt) return
    const client = getBrowserSupabaseClient()
    if (!client) return

    const timer = window.setTimeout(() => {
      void pushRecords(client, estimateRecordsRef.current).catch((error) => {
        setCloudSync({ status: "error", message: errorText(error) })
      })
    }, 1200)

    return () => window.clearTimeout(timer)
  }, [cloudUserId, draftReady, lastSavedAt, pushRecords])

  // Best-effort flush when the tab is hidden or closing: the debounce above leaves a
  // window where a just-made change (e.g. archive/restore) stays local-only, and a
  // stale server copy would win the next hydration merge.
  React.useEffect(() => {
    if (!draftReady || !cloudUserId) return

    function flushCloudPush() {
      if (!cloudHydratedRef.current || document.visibilityState !== "hidden") return
      const client = getBrowserSupabaseClient()
      if (!client) return
      void pushRecords(client, estimateRecordsRef.current).catch(() => {
        // The tab is going away; the next session's hydration surfaces any failure.
      })
    }

    document.addEventListener("visibilitychange", flushCloudPush)
    window.addEventListener("pagehide", flushCloudPush)
    return () => {
      document.removeEventListener("visibilitychange", flushCloudPush)
      window.removeEventListener("pagehide", flushCloudPush)
    }
  }, [cloudUserId, draftReady, pushRecords])

  React.useEffect(() => {
    if (!draftReady) return
    const result = applyStartDateAutoLocks(estimateRecordsRef.current)
    if (!result.changed) return

    commitEstimateRecords(result.records)
    const activeRecord = estimateId
      ? result.records.find((record) => record.id === estimateId) ?? null
      : null
    if (activeRecord) applyWorkspaceDraft(activeRecord.draft)
  }, [applyWorkspaceDraft, commitEstimateRecords, draftReady, estimateId, estimateRecords])

  React.useEffect(() => {
    if (!draftReady) return

    function onStorage(event: StorageEvent) {
      if (event.storageArea !== window.localStorage || !event.newValue) return

      try {
        const tombstoneKey = cloudUserId ? estimateTombstonesStorageKey(cloudUserId) : null
        if (tombstoneKey && event.key === tombstoneKey) {
          const tombstones = mergeEstimateTombstones(
            estimateTombstonesRef.current,
            normalizeEstimateTombstones(JSON.parse(event.newValue))
          )
          estimateTombstonesRef.current = tombstones
          const filtered = applyDeletedEstimateTombstones(estimateRecordsRef.current, tombstones)
          if (filtered !== estimateRecordsRef.current) {
            if (pendingRecordsWriteRef.current) {
              pendingRecordsWriteRef.current = applyDeletedEstimateTombstones(
                pendingRecordsWriteRef.current,
                tombstones
              )
            }
            estimateRecordsRef.current = filtered
            setEstimateRecords(filtered)
            if (
              estimateIdRef.current
              && !filtered.some((record) => record.id === estimateIdRef.current)
            ) {
              // Stop the draft autosave effect from rebuilding the deleted estimate while
              // the deleting tab's follow-up records event selects the next live record.
              estimateIdRef.current = null
              setEstimateId(null)
            }
          }
          return
        }

        if (event.key !== ESTIMATES_STORAGE_KEY) return
        const incoming = applyDeletedEstimateTombstones(
          safeEstimateRecords(JSON.parse(event.newValue)),
          estimateTombstonesRef.current
        )
        if (!incoming.length) return

        const current = applyDeletedEstimateTombstones(
          estimateRecordsRef.current,
          estimateTombstonesRef.current
        )
        const merged = safeEstimateRecords(
          mergeRecordsWithTombstones(
            current as unknown as SyncableRecord[],
            incoming as unknown as SyncableRecord[],
            estimateTombstonesRef.current
          )
        )
        if (!merged.length) return

        const plan = planExternalRecordMerge(current, incoming, merged)
        if (plan.action === "ignore") return
        if (plan.action === "adopt") {
          if (pendingRecordsWriteTimerRef.current !== null) {
            window.clearTimeout(pendingRecordsWriteTimerRef.current)
            pendingRecordsWriteTimerRef.current = null
          }
          pendingRecordsWriteRef.current = null
          lastSerializedRecordsRef.current = plan.serialized
          setLocalSavePending(false)
          estimateRecordsRef.current = merged
          setEstimateRecords(merged)
        } else {
          commitEstimateRecords(merged)
        }
        const activeRecord = estimateIdRef.current
          ? merged.find((record) => record.id === estimateIdRef.current) ?? merged[0]
          : merged[0]
        if (activeRecord) {
          if (activeRecord.id !== estimateIdRef.current) {
            setEstimateId(activeRecord.id)
            window.localStorage.setItem(ACTIVE_ESTIMATE_ID_STORAGE_KEY, activeRecord.id)
          }
          applyWorkspaceDraft(activeRecord.draft)
        }
      } catch (error) {
        console.warn("Ignored unreadable estimate update from another tab", error)
      }
    }

    window.addEventListener("storage", onStorage)
    return () => window.removeEventListener("storage", onStorage)
  }, [applyWorkspaceDraft, cloudUserId, commitEstimateRecords, draftReady])

  React.useEffect(() => {
    if (!draftReady || !estimateId) return
    const draft: WorkspaceDraft = {
      projectName,
      projectId,
      estimateProvidedFor,
      projectLocation,
      estimateNote,
      quotedBy,
      quoteCreated,
      ukQuoteNumber,
      clientVendorId,
      clientPoNumber,
      status,
      startDate: dateRange.startDate,
      endDate: dateRange.endDate,
      customerId,
      priceBookId,
      priceBookSnapshot: clonePriceBookSnapshot(priceBookSnapshot),
      market: activeMarket,
      areas,
      codes,
      expenseMode,
      expRatesAll,
      expRatesArea,
      taxRatesArea,
      taxModelVersion,
      laborTaxRate,
      equipmentTaxRate,
      shippingTaxRate,
      overallProjectTaxRate,
      snapshotLocked,
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(draft))
    window.localStorage.setItem(ACTIVE_ESTIMATE_ID_STORAGE_KEY, estimateId)
    const nextRecords = upsertEstimateRecord(estimateRecordsRef.current, estimateId, draft)
    estimateRecordsRef.current = nextRecords
    writeEstimateRecords(nextRecords)
  }, [
    areas,
    codes,
    customerId,
    dateRange.endDate,
    dateRange.startDate,
    draftReady,
    estimateId,
    estimateProvidedFor,
    estimateNote,
    expRatesAll,
    expRatesArea,
    expenseMode,
    activeMarket,
    clientPoNumber,
    clientVendorId,
    priceBookId,
    priceBookSnapshot,
    projectId,
    projectLocation,
    projectName,
    quoteCreated,
    quotedBy,
    ukQuoteNumber,
    snapshotLocked,
    status,
    taxModelVersion,
    laborTaxRate,
    equipmentTaxRate,
    shippingTaxRate,
    overallProjectTaxRate,
    taxRatesArea,
    writeEstimateRecords,
  ])

  React.useEffect(() => {
    function onMouseMove(event: MouseEvent) {
      const current = codeDragRef.current
      if (!current.source || !current.origin) return

      const deltaX = event.clientX - current.origin.x
      const deltaY = event.clientY - current.origin.y
      if (!current.active && Math.hypot(deltaX, deltaY) < 6) return

      dragClickGuardRef.current = true
      const over = staffCellFromPoint(event.clientX, event.clientY)
      updateCodeDrag((latest) => {
        if (!latest.source) return latest
        const nextOver = over && cellAllowsWorkCode(over, latest.source.code) ? over : null
        return { ...latest, active: true, over: nextOver }
      })
    }

    function onMouseUp(event: MouseEvent) {
      setSelection((current) => {
        if (!current.selecting || !current.anchor || !current.focus) return current
        const grid = gridRef.current
        if (!grid) return { ...current, selecting: false, chooser: { x: event.clientX + 8, y: event.clientY + 8 } }
        const rect = grid.getBoundingClientRect()
        const chooser = staffGridChooserPosition({
          pointerX: event.clientX,
          pointerY: event.clientY,
          gridLeft: rect.left,
          gridTop: rect.top,
          scrollLeft: grid.scrollLeft,
          scrollTop: grid.scrollTop,
          viewportWidth: grid.clientWidth,
          viewportHeight: grid.clientHeight,
        })
        return { ...current, selecting: false, chooser }
      })

      const currentDrag = codeDragRef.current
      if (currentDrag.source) {
        if (currentDrag.active && currentDrag.over) {
          moveCodeToCell(currentDrag.over.areaId, currentDrag.over.row, currentDrag.over.day, currentDrag.source)
          finishCodeDrag(true)
        } else {
          finishCodeDrag(false)
        }
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setSelection(emptySelection)
        updateCodeDrag(emptyCodeDrag)
        dragClickGuardRef.current = false
      }
    }

    window.addEventListener("mousemove", onMouseMove)
    window.addEventListener("mouseup", onMouseUp)
    window.addEventListener("keydown", onKeyDown)
    return () => {
      window.removeEventListener("mousemove", onMouseMove)
      window.removeEventListener("mouseup", onMouseUp)
      window.removeEventListener("keydown", onKeyDown)
    }
  }, [cellAllowsWorkCode, finishCodeDrag, moveCodeToCell, staffCellFromPoint, updateCodeDrag])

  function buildTotalsForAreas(targetAreas: Area[]) {
    return buildEstimateTotals({
      areas: targetAreas,
      codes: Object.fromEntries(targetAreas.map((area) => [area.id, codes[area.id] ?? {}])),
      dayCount: dates.length,
      priceBook: activePriceBook,
      expenseBaseRates: expRatesAll,
      expenseOverridesByArea: Object.fromEntries(
        targetAreas.flatMap((area) => expRatesArea[area.id] ? [[area.id, expRatesArea[area.id]]] : [])
      ),
      taxRatesByArea: Object.fromEntries(
        targetAreas.flatMap((area) => taxRatesArea[area.id] ? [[area.id, taxRatesArea[area.id]]] : [])
      ),
      taxModelVersion,
      laborTaxRate,
      equipmentTaxRate,
      shippingTaxRate,
      overallProjectTaxRate,
      taxesEnabled: estimateTaxesEnabled(market, activePriceBook.currency),
    })
  }

  const totals = buildTotalsForAreas(areas)
  const totalAuditWarnings = auditEstimateTotals(totals)
  const areaCodeWarnings = areaCodeWarningLines(areas)
  const selectedEstimateArea = estimateScopeAreaId
    ? areas.find((area) => area.id === estimateScopeAreaId) ?? null
    : null
  const effectiveEstimateScopeAreaId = selectedEstimateArea?.id ?? null
  const reviewAreas = selectedEstimateArea ? [selectedEstimateArea] : areas
  const reviewTotals = selectedEstimateArea ? buildTotalsForAreas(reviewAreas) : totals
  const reviewTotalAuditWarnings = selectedEstimateArea ? auditEstimateTotals(reviewTotals) : totalAuditWarnings
  const reviewAreaCodeWarnings = selectedEstimateArea ? areaCodeWarningLines(reviewAreas) : areaCodeWarnings
  const reviewAuditWarnings = [...reviewAreaCodeWarnings, ...reviewTotalAuditWarnings]
  const breakdownPdfInput: BreakdownPdfInput = {
    customerName: activeCustomer.name,
    projectName,
    projectId,
    priceBookLabel: activePriceBook.label,
    totals,
    currency: activePriceBook.currency,
  }
  const breakdownPdfFingerprint = JSON.stringify(breakdownPdfInput)
  const breakdownPdfInputRef = React.useRef(breakdownPdfInput)

  React.useEffect(() => {
    if (view !== "breakdown") return

    let cancelled = false
    breakdownPdfInputRef.current = breakdownPdfInput
    const buildInput = breakdownPdfInputRef.current
    const fingerprint = breakdownPdfFingerprint

    void Promise.resolve().then(async () => {
      if (cancelled) return
      setPdfExporting(true)
      setBreakdownPdf(null)

      try {
        const document = await buildEstimateBreakdownPdf(buildInput)
        if (cancelled) return
        setBreakdownPdf({
          blob: document.output("blob"),
          filename: estimateBreakdownPdfFilename(buildInput),
          fingerprint,
        })
      } catch (error) {
        if (cancelled) return
        console.error("Unable to prepare the Breakdown PDF.", error)
      } finally {
        if (!cancelled) setPdfExporting(false)
      }
    })

    return () => {
      cancelled = true
    }
  // The serialized fingerprint is the intentional dependency for this preview build;
  // the ref carries the matching object without retriggering on object identity alone.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [breakdownPdfFingerprint, view])

  function setDateRange(nextStartDate: string, nextEndDate: string) {
    if (snapshotLocked) return
    // Both dates must be plausible before anything below runs. A native date input emits every
    // intermediate value while a year is typed (2026 -> 2027 goes via 0002, 0020, 0202), and each
    // one is a well-formed ISO date. Feeding those to the remap below wiped every staffing code as
    // out-of-range, and the corrected value a keystroke later had nothing left to restore —
    // adjusting the calendar silently destroyed the staff grid.
    if (!isPlausibleEventDate(nextStartDate) || !isPlausibleEventDate(nextEndDate)) return
    const nextRange = normalizeDateRange(nextStartDate, nextEndDate)
    const nextCodes = remapStaffingCodesForDateRange(
      codes,
      dateRange.startDate,
      nextRange.startDate,
      nextRange.endDate
    )
    setStartDate(nextRange.startDate)
    setEndDate(nextRange.endDate)
    setDateRangeWarning(nextRange.clamped ? `Date range was adjusted to a valid 1-${MAX_EVENT_DAYS} day window.` : null)
    setCodes(nextCodes)
    setSelection(emptySelection)
    updateCodeDrag(emptyCodeDrag)
  }

  /**
   * Point the working estimate at a rate card: freeze its snapshot AND re-price the staff
   * and equipment rows against it. Changing rate card is the explicit re-rate action from
   * docs/rate-card-lifecycle.md — leaving rows on the previous card's rates while the
   * summary shows the new card's label would misquote the estimate.
   */
  /**
   * The rate library to re-price against for a card+market — or null when there is no
   * trustworthy source: a Supabase card whose runtime assets have not loaded yet, or a
   * market the admin never saved rates for. Callers must keep captured rates on null;
   * the builtin library is a legitimate fallback only for builtin (non-uuid) cards.
   */
  function rateSourceForBook(
    bookId: string,
    market: RateCardMarket,
    forCustomerId: string,
    assetsByPriceBookId: Record<string, RuntimePricingAssets> = runtimePricingAssets
  ) {
    const assets = assetsByPriceBookId[bookId]
    if (assets) {
      if (market === "US") return { roleLibrary: assets.roleLibrary, equipmentCatalog: assets.equipmentCatalog }
      const marketRoles = assets.marketRoleLibraries[market]
      if (!marketRoles) return null
      return { roleLibrary: marketRoles, equipmentCatalog: assets.marketEquipmentCatalogs[market] ?? [] }
    }
    const catalogLibrary = roleLibraryForRateCard(forCustomerId, bookId, market)
    if (catalogLibrary) {
      return { roleLibrary: catalogLibrary, equipmentCatalog: equipmentCatalogForRateCard(forCustomerId, bookId, market) }
    }
    if (isUuid(bookId)) return null
    return { roleLibrary: roleLibraryForMarket(market), equipmentCatalog: equipmentCatalogForRateCard(forCustomerId, bookId, market) }
  }

  function applyRateCardSelection(nextPriceBook: PriceBook, forCustomerId: string) {
    const marketBook = priceBookForMarket(nextPriceBook, activeMarket)
    const source = rateSourceForBook(nextPriceBook.id, activeMarket, forCustomerId)

    setPriceBookId(nextPriceBook.id)
    setPriceBookSnapshot(clonePriceBookSnapshot(nextPriceBook))

    if (!source) {
      // No trustworthy rates for this card+market: freeze the snapshot but keep every
      // captured rate — re-pricing against builtin constants here silently misquotes.
      setPricingRefreshNotice(
        `${displayRateCardLabel(marketBook.label)} selected. Staff and equipment rates were kept — this card's ${activeMarket} rates are not available yet (still loading, or not saved for this market). Use Refresh rates once pricing has loaded.`
      )
      return
    }

    const rerated = reRateAreasToPriceBook(areas, marketBook, source.roleLibrary, source.equipmentCatalog)
    setAreas(rerated.areas)
    // Ticket 66: same rule as Refresh rates — changing the card re-rates labor and equipment
    // only. Expense amounts, per-area overrides, and tax rates belong to the estimate, not the
    // card, so they survive a card change. New estimates are seeded separately, by
    // draftWithRuntimePricingDefaults.
    setPricingRefreshNotice(
      rateChangeNotice(displayRateCardLabel(marketBook.label), "Rates applied from", rerated.unmatchedRoles, rerated.unmatchedEquipment)
    )
  }

  function choosePriceBook(nextPriceBookId: string | null) {
    if (snapshotLocked) return
    const nextPriceBook = appPriceBooks.find((priceBook) => priceBook.id === nextPriceBookId)
    if (!nextPriceBook) return
    applyRateCardSelection(nextPriceBook, customerId)
  }

  function chooseMarket(nextMarket: string | null) {
    if (snapshotLocked) return
    const next = safeMarket(nextMarket)
    setMarket(next)

    // Re-price against the CARD's rates for the new market — never the builtin constants
    // (which silently replaced a Supabase card's rates on every US/UK flip). When the
    // card has no stored rates for that market, keep captured rates and say so.
    const source = rateSourceForBook(priceBookId, next, customerId)
    if (!source) {
      setPricingRefreshNotice(
        `Market set to ${next}. Staff and equipment rates were kept — this card has no saved ${next} rates.`
      )
      return
    }
    const marketBook = priceBookForMarket(activePriceBook, next)
    const rerated = reRateAreasToPriceBook(areas, marketBook, source.roleLibrary, source.equipmentCatalog)
    setAreas(rerated.areas)
    setPricingRefreshNotice(
      rateChangeNotice(displayRateCardLabel(marketBook.label), "Rates applied from", rerated.unmatchedRoles, rerated.unmatchedEquipment)
    )
  }

  function checkpointActiveOptionForStatus(nextStatus: Exclude<EstimateStatus, "draft">) {
    if (areaCodeWarnings.length) {
      setView("staff")
      window.alert("Each area needs a unique area code before review or sending.")
      return
    }

    const checkpointDraft: WorkspaceDraft = {
      ...buildCurrentDraft(),
      status: nextStatus,
      snapshotLocked: true,
    }

    if (estimateId) {
      const upsertedRecords = upsertEstimateRecord(estimateRecordsRef.current, estimateId, checkpointDraft)
      const nextRecords = upsertedRecords.map((record) => {
        if (record.id !== estimateId) return record
        const latestVersion = record.versions.reduce<EstimateVersion | null>(
          (latest, version) => (!latest || version.version > latest.version ? version : latest),
          null
        )
        if (latestVersion && sameRevisionDraft(latestVersion.draft, checkpointDraft)) return record
        return {
          ...record,
          versions: [...record.versions, makeEstimateVersion(checkpointDraft, nextVersionNumber(record))],
        }
      })
      commitEstimateRecords(nextRecords)
    }

    setStatus(nextStatus)
    setSnapshotLocked(true)
    setSelection(emptySelection)
    updateCodeDrag(emptyCodeDrag)
  }

  function setEstimateWorkflowStatus(nextStatus: EstimateStatus) {
    if (nextStatus !== "draft") {
      checkpointActiveOptionForStatus(nextStatus)
      return
    }
    setStatus(nextStatus)
    setTaxModelVersion(4)
    setSnapshotLocked(nextStatus !== "draft")
  }

  function toggleSnapshotLock() {
    setEstimateWorkflowStatus(snapshotLocked ? "draft" : "review")
  }

  function updateAreaDraftName(value: string) {
    setAreaDraftName(value)
    if (!areaDraftCodeEdited) setAreaDraftCode(suggestedAreaCode(value, areas))
  }

  function updateAreaDraftCode(value: string) {
    setAreaDraftCodeEdited(true)
    setAreaDraftCode(normalizeAreaCodeInput(value))
  }

  function updateAreaCode(areaId: string, value: string) {
    if (snapshotLocked) return
    setAreas((current) =>
      current.map((area) =>
        area.id === areaId
          ? {
              ...area,
              code: normalizeAreaCodeInput(value),
            }
          : area
      )
    )
  }

  function updateAreaName(areaId: string, value: string) {
    if (snapshotLocked) return
    const name = value.trim().slice(0, 80)
    if (!name) return
    setAreas((current) =>
      current.map((area) => area.id === areaId ? { ...area, name } : area)
    )
  }

  function chooseCustomer(nextCustomerId: string | null) {
    if (snapshotLocked) return
    if (!nextCustomerId) return
    const customerBooks = appPriceBooks.filter((priceBook) => priceBook.customerId === nextCustomerId)
    const nextPriceBook = customerBooks.find(
      (priceBook) => priceBook.customerId === nextCustomerId && priceBook.status === "active"
    ) ?? customerBooks[0]
    const nextCustomer = appCustomers.find((customer) => customer.id === nextCustomerId) ?? null
    setCustomerId(nextCustomerId)
    if (isDemoClientCustomer(nextCustomer, DEMO_CLIENT_CUSTOMER_ID)) {
      setClientVendorId((current) => current.trim() || DEFAULT_CLIENT_VENDOR_ID)
      setClientPoNumber((current) => current.trim() || DEFAULT_CLIENT_PO_NUMBER)
    } else {
      setClientVendorId("")
      setClientPoNumber("")
    }
    if (nextPriceBook) {
      applyRateCardSelection(nextPriceBook, nextCustomerId)
    }
  }

  function toggleArea(areaId: string) {
    setAreas((current) => current.map((area) => (area.id === areaId ? { ...area, open: !area.open } : area)))
  }

  function setAllAreasOpen(open: boolean) {
    setAreas((current) => current.map((area) => ({ ...area, open })))
  }

  function reorderArea(sourceAreaId: string, targetAreaId: string, placement: AreaDropPlacement) {
    if (snapshotLocked || sourceAreaId === targetAreaId) return
    setAreas((current) => {
      const sourceIndex = current.findIndex((area) => area.id === sourceAreaId)
      if (sourceIndex === -1) return current
      const movedArea = current[sourceIndex]
      const next = current.filter((area) => area.id !== sourceAreaId)
      const targetIndex = next.findIndex((area) => area.id === targetAreaId)
      if (targetIndex === -1) return current
      next.splice(placement === "after" ? targetIndex + 1 : targetIndex, 0, movedArea)
      return next
    })
    setSelection(emptySelection)
    updateCodeDrag(emptyCodeDrag)
  }

  function moveArea(areaId: string, direction: -1 | 1) {
    if (snapshotLocked) return
    setAreas((current) => {
      const sourceIndex = current.findIndex((area) => area.id === areaId)
      const targetIndex = sourceIndex + direction
      if (sourceIndex === -1 || targetIndex < 0 || targetIndex >= current.length) return current
      const next = [...current]
      const [movedArea] = next.splice(sourceIndex, 1)
      next.splice(targetIndex, 0, movedArea)
      return next
    })
    setSelection(emptySelection)
    updateCodeDrag(emptyCodeDrag)
  }

  function reorderPosition(
    areaId: string,
    sourceRowIndex: number,
    targetRowIndex: number,
    placement: RowDropPlacement
  ) {
    if (snapshotLocked) return
    const area = areas.find((candidate) => candidate.id === areaId)
    if (!area) return
    const order = reorderedRowIndexes(area.positions.length, sourceRowIndex, targetRowIndex, placement)
    if (order.every((originalIndex, newIndex) => originalIndex === newIndex)) return

    setAreas((current) => current.map((candidate) => candidate.id === areaId
      ? { ...candidate, positions: reorderRows(candidate.positions, order) }
      : candidate
    ))
    setCodes((current) => ({
      ...current,
      [areaId]: reorderRowCodes(current[areaId] ?? {}, order),
    }))
    setSelection(emptySelection)
    updateCodeDrag(emptyCodeDrag)
  }

  function movePosition(areaId: string, rowIndex: number, direction: -1 | 1) {
    const targetRowIndex = rowIndex + direction
    reorderPosition(areaId, rowIndex, targetRowIndex, direction < 0 ? "before" : "after")
  }

  function createAreaFromValues(rawName: string, rawCode: string, allowCodeSuffix = false) {
    if (snapshotLocked) return
    const name = rawName.trim()
    if (!name) return
    const code = allowCodeSuffix ? uniqueAreaCode(rawCode, areas) : normalizeAreaCodeInput(rawCode)
    if (!code || (!allowCodeSuffix && areas.some((area) => normalizeAreaCodeInput(area.code) === code))) return
    const areaId = makeId("area")
    const nextAreas = [
      ...areas.map((area) => ({ ...area, open: false })),
      {
        id: areaId,
        name,
        code,
        open: true,
        positions: [],
        planning: { pre: 0, pm: 0, inv: 0, recon: 0 },
        equipment: [],
        customerEquipment: [],
        miscellaneous: { ...DEFAULT_MISCELLANEOUS_AMOUNTS },
        ispCircuits: [],
        expenseMiscFlat: 0,
      },
    ]
    setAreas(nextAreas)
    setCodes((current) => ({ ...current, [areaId]: {} }))
    setTaxRatesArea((current) => ({ ...current, [areaId]: DEFAULT_TAX_RATES }))
    const nextAreaDraftName = initialAreaName(nextAreas)
    setAreaDraftName(nextAreaDraftName)
    setAreaDraftCode(suggestedAreaCode(nextAreaDraftName, nextAreas))
    setAreaDraftCodeEdited(false)
  }

  function createArea() {
    createAreaFromValues(areaDraftName, areaDraftCode)
  }

  function createPresetArea(preset: (typeof areaPresets)[number]) {
    createAreaFromValues(preset.name, preset.code, true)
  }

  function removeArea(areaId: string) {
    if (snapshotLocked) return
    const nextAreas = areas.filter((area) => area.id !== areaId)
    setAreas(nextAreas)
    setAreaDraftName((currentDraftName) => {
      if (currentDraftName) return currentDraftName
      const nextAreaDraftName = initialAreaName(nextAreas)
      if (!areaDraftCodeEdited) setAreaDraftCode(suggestedAreaCode(nextAreaDraftName, nextAreas))
      return nextAreaDraftName
    })
    setCodes((current) => {
      const nextCodes = { ...current }
      delete nextCodes[areaId]
      return nextCodes
    })
    setExpRatesArea((current) => {
      const nextRates = { ...current }
      delete nextRates[areaId]
      return nextRates
    })
    setTaxRatesArea((current) => {
      const nextRates = { ...current }
      delete nextRates[areaId]
      return nextRates
    })
    if (positionPickerTarget?.areaId === areaId) {
      setPositionPickerTarget(null)
      setPositionQuery("")
    }
    setSelection(emptySelection)
    updateCodeDrag(emptyCodeDrag)
  }

  function openPositionPicker(areaId: string, rowIndex?: number) {
    if (snapshotLocked) return
    setPositionPickerTarget(typeof rowIndex === "number" ? { areaId, rowIndex } : { areaId })
    setPositionQuery("")
  }

  function addRoleToArea(role: Role) {
    const target = positionPickerTarget
    if (!target || snapshotLocked) return
    const changingRow = typeof target.rowIndex === "number"
    setAreas((current) =>
      current.map((area) =>
        area.id === target.areaId
          ? (() => {
              const positions = [...area.positions]
              if (changingRow && target.rowIndex !== undefined && positions[target.rowIndex]) {
                const currentPosition = positions[target.rowIndex]
                positions[target.rowIndex] = {
                  ...role,
                  id: currentPosition.id,
                  ...(currentPosition.staffingLabel ? { staffingLabel: currentPosition.staffingLabel } : {}),
                }
              } else {
                positions.push({ ...role, id: makeId(role.id) })
              }
              return { ...area, positions, open: true }
            })()
          : area
      )
    )
    setCodes((current) => {
      const areaCodes = { ...(current[target.areaId] ?? {}) }
      if (changingRow && target.rowIndex !== undefined) {
        for (const [key, code] of Object.entries(areaCodes)) {
          const row = Number.parseInt(key.split("_")[0] ?? "", 10)
          if (row === target.rowIndex && !roleAllowsWorkCode(role, code)) delete areaCodes[key]
        }
      }
      return { ...current, [target.areaId]: areaCodes }
    })
    if (changingRow) {
      setPositionPickerTarget(null)
      setPositionQuery("")
    }
  }

  function updatePositionLabel(areaId: string, rowIndex: number, value?: string) {
    if (snapshotLocked) return
    const staffingLabel = normalizeStaffingLabel(value)
    setAreas((current) => current.map((area) => {
      if (area.id !== areaId || !area.positions[rowIndex]) return area
      const positions = [...area.positions]
      const position = { ...positions[rowIndex] }
      if (staffingLabel) position.staffingLabel = staffingLabel
      else delete position.staffingLabel
      positions[rowIndex] = position
      return { ...area, positions }
    }))
  }

  function clearPositionDates(areaId: string, rowIndex: number) {
    if (snapshotLocked) return
    setCodes((current) => ({
      ...current,
      [areaId]: removeRowCodes(current[areaId] ?? {}, rowIndex),
    }))
    setSelection(emptySelection)
    updateCodeDrag(emptyCodeDrag)
  }

  function removePosition(areaId: string, rowIndex: number) {
    if (snapshotLocked) return
    setAreas((current) =>
      current.map((area) =>
        area.id === areaId
          ? {
              ...area,
              positions: area.positions.filter((_, index) => index !== rowIndex),
            }
          : area
      )
    )
    setCodes((current) => ({
      ...current,
      [areaId]: shiftCodesAfterRowRemoval(current[areaId] ?? {}, rowIndex),
    }))
    setSelection(emptySelection)
    updateCodeDrag(emptyCodeDrag)
  }

  function startSelection(areaId: string, row: number, day: number, event: React.MouseEvent) {
    event.preventDefault()
    if (snapshotLocked) return
    setSelection({ selecting: true, anchor: { areaId, row, day }, focus: { areaId, row, day }, chooser: null })
  }

  function selectSingleCell(areaId: string, row: number, day: number, event: React.MouseEvent) {
    if (snapshotLocked) return
    if (dragClickGuardRef.current) {
      event.preventDefault()
      return
    }
    const grid = gridRef.current
    const rect = grid?.getBoundingClientRect()
    const chooser = rect
      ? staffGridChooserPosition({
          pointerX: event.clientX,
          pointerY: event.clientY,
          gridLeft: rect.left,
          gridTop: rect.top,
          scrollLeft: grid?.scrollLeft ?? 0,
          scrollTop: grid?.scrollTop ?? 0,
          viewportWidth: grid?.clientWidth ?? rect.width,
          viewportHeight: grid?.clientHeight ?? rect.height,
        })
      : { x: event.clientX + 8, y: event.clientY + 8 }
    setSelection({
      selecting: false,
      anchor: { areaId, row, day },
      focus: { areaId, row, day },
      chooser,
    })
  }

  function extendSelection(areaId: string, row: number, day: number) {
    setSelection((current) => {
      if (!current.selecting || current.anchor?.areaId !== areaId) return current
      return { ...current, focus: { areaId, row, day } }
    })
  }

  function selectionAllowedCodes() {
    if (!bounds) return []
    const area = areas.find((candidate) => candidate.id === bounds.areaId)
    if (!area) return []
    const selectedRoles: Role[] = []
    for (let row = bounds.rowStart; row <= bounds.rowEnd; row += 1) {
      const role = area.positions[row]
      if (!role) return []
      selectedRoles.push(role)
    }
    return workCodes.filter((code) => selectedRoles.every((role) => roleAllowsWorkCode(role, code)))
  }

  function selectionAllowsCode(code: WorkCode) {
    return selectionAllowedCodes().includes(code)
  }

  function applyCode(code: WorkCode | null) {
    if (snapshotLocked) {
      setSelection(emptySelection)
      return
    }
    if (!bounds) {
      setSelection(emptySelection)
      return
    }
    if (code && !selectionAllowsCode(code)) {
      setSelection(emptySelection)
      return
    }
    setCodes((current) => {
      const areaCodes = { ...(current[bounds.areaId] ?? {}) }
      for (let row = bounds.rowStart; row <= bounds.rowEnd; row += 1) {
        for (let day = bounds.dayStart; day <= bounds.dayEnd; day += 1) {
          const key = codeKey(row, day)
          if (code) areaCodes[key] = code
          else delete areaCodes[key]
        }
      }
      return { ...current, [bounds.areaId]: areaCodes }
    })
    setSelection(emptySelection)
  }

  function startCodeDrag(
    areaId: string,
    row: number,
    day: number,
    code: WorkCode,
    event: React.MouseEvent<HTMLDivElement>
  ) {
    if (snapshotLocked) return
    event.preventDefault()
    dragClickGuardRef.current = false
    setSelection(emptySelection)
    updateCodeDrag({
      source: { areaId, row, day, code },
      over: { areaId, row, day },
      origin: { x: event.clientX, y: event.clientY },
      active: false,
    })
  }

  function enterCodeDropTarget(areaId: string, row: number, day: number) {
    if (snapshotLocked) return
    updateCodeDrag((current) => {
      if (!current.source || !current.active) return current
      const nextOver = cellAllowsWorkCode({ areaId, row, day }, current.source.code) ? { areaId, row, day } : null
      if (
        current.over?.areaId === nextOver?.areaId &&
        current.over?.row === nextOver?.row &&
        current.over?.day === nextOver?.day
      ) {
        return current
      }
      return { ...current, over: nextOver }
    })
  }

  function adjustPlanning(areaId: string, code: PlanningCode, delta: number) {
    if (snapshotLocked) return
    setAreas((current) =>
      current.map((area) =>
        area.id === areaId
          ? {
              ...area,
              planning: { ...area.planning, [code]: Math.max(0, area.planning[code] + delta) },
            }
          : area
      )
    )
  }

  function setAllExpenseRate(key: keyof ExpenseRates, value: string) {
    if (snapshotLocked) return
    setExpRatesAll((current) => ({ ...current, [key]: parseMoney(value) }))
    if (Object.keys(expRatesArea).length) {
      setExpenseBaseNotice("Base rates changed. Custom area overrides were preserved.")
    }
  }

  function setAreaExpenseRate(areaId: string, key: keyof ExpenseRates, value: string) {
    if (snapshotLocked) return
    const parsed = parseMoney(value)
    setExpRatesArea((current) => {
      const areaOverrides = { ...(current[areaId] ?? {}) }
      if (parsed === expRatesAll[key]) {
        delete areaOverrides[key]
      } else {
        areaOverrides[key] = parsed
      }

      const next = { ...current }
      if (Object.keys(areaOverrides).length) next[areaId] = areaOverrides
      else delete next[areaId]
      return next
    })
  }

  function setAreaExpenseMiscFlat(areaId: string, value: string) {
    if (snapshotLocked) return
    const amount = parseMoney(value)
    setAreas((current) => current.map((area) => area.id === areaId
      ? { ...area, expenseMiscFlat: amount }
      : area
    ))
  }

  function clearExpenseOverrides() {
    if (snapshotLocked) return
    setExpRatesArea({})
    setExpenseBaseNotice(null)
  }

  function setTaxBulkRate(key: keyof TaxRates, value: string) {
    if (snapshotLocked) return
    const rate = parsePercent(value)
    if (key === "labor") setLaborTaxRate(rate)
    else if (key === "equipment") setEquipmentTaxRate(rate)
    else {
      setShippingTaxRate(rate)
      setTaxModelVersion(4)
    }
  }

  function applyTaxRateToAllAreas(key: keyof TaxRates) {
    if (snapshotLocked) return
    const rate = key === "labor" ? laborTaxRate : key === "equipment" ? equipmentTaxRate : shippingTaxRate
    setTaxRatesArea((current) => applyTaxRateToAreas(areas, current, key, rate))
    setTaxModelVersion(4)
  }

  function setAreaTaxRate(areaId: string, key: keyof TaxRates, value: string) {
    if (snapshotLocked) return
    setTaxRatesArea((current) => ({
      ...current,
      [areaId]: { ...(current[areaId] ?? DEFAULT_TAX_RATES), [key]: parsePercent(value) },
    }))
    setTaxModelVersion(4)
  }

  function setOverallEstimateTaxRate(value: string) {
    if (snapshotLocked) return
    setOverallProjectTaxRate(parsePercent(value))
    setTaxModelVersion(4)
  }

  function exportEstimatePdf() {
    if (pdfExporting) return
    if (!breakdownPdf || breakdownPdf.fingerprint !== breakdownPdfFingerprint) {
      window.alert("The PDF is still being prepared. Please try again in a moment.")
      return
    }
    downloadPdfBlob(breakdownPdf.blob, breakdownPdf.filename)
  }

  function openEquipmentPicker(assetOwner: EquipmentAssetOwner, areaId: string, itemId?: string) {
    if (snapshotLocked) return
    setEquipmentPickerTarget({ areaId, itemId, assetOwner })
    setEquipmentQuery("")
  }

  function applyEquipmentRate(rate: EquipmentRateOption) {
    if (snapshotLocked || !equipmentPickerTarget) return
    const target = equipmentPickerTarget
    setAreas((current) =>
      current.map((area) => {
        if (area.id !== target.areaId) return area
        const equipmentKey = target.assetOwner === "customer" ? "customerEquipment" : "equipment"
        const equipment = area[equipmentKey]

        if (target.itemId) {
          return {
            ...area,
            [equipmentKey]: equipment.map((item) => {
              if (item.id !== target.itemId) return item
              const quantity = equipmentLineQuantity(item, equipmentCatalog) || 1
              return equipmentLineFromRate(rate, activePriceBook.currency, quantity, item.id)
            }),
          }
        }

        return {
          ...area,
          [equipmentKey]: [...equipment, equipmentLineFromRate(rate, activePriceBook.currency, 1)],
        }
      })
    )
    setEquipmentPickerTarget(null)
    setEquipmentQuery("")
  }

  function updateEquipmentQuantity(assetOwner: EquipmentAssetOwner, areaId: string, itemId: string, rawQuantity: string) {
    if (snapshotLocked) return
    const quantity = parseEquipmentQuantity(rawQuantity)
    const equipmentKey = assetOwner === "customer" ? "customerEquipment" : "equipment"
    setAreas((current) =>
      current.map((area) =>
        area.id === areaId
          ? {
              ...area,
              [equipmentKey]: area[equipmentKey].map((item) => {
                if (item.id !== itemId) return item
                const catalogItem = equipmentCatalogItemForLine(item, equipmentCatalog)
                const unitPrice = equipmentLineUnitPrice(item, equipmentCatalog)
                return {
                  ...item,
                  catalogItemId: catalogItem?.id ?? item.catalogItemId,
                  name: catalogItem?.name ?? item.name,
                  quantity,
                  unitPrice,
                  detail: equipmentLineDetail(quantity, unitPrice, activePriceBook.currency),
                  value: roundCurrency(quantity * unitPrice),
                }
              }),
            }
          : area
      )
    )
  }

  function removeEquipment(assetOwner: EquipmentAssetOwner, areaId: string, itemId: string) {
    if (snapshotLocked) return
    const equipmentKey = assetOwner === "customer" ? "customerEquipment" : "equipment"
    setAreas((current) =>
      current.map((area) =>
        area.id === areaId
          ? {
              ...area,
              [equipmentKey]: area[equipmentKey].filter((item) => item.id !== itemId),
            }
        : area
      )
    )
  }

  function setAreaMiscellaneousAmount(areaId: string, key: MiscellaneousKey, value: string) {
    if (snapshotLocked) return
    const amount = parseMoney(value)
    setAreas((current) =>
      current.map((area) =>
        area.id === areaId
          ? {
              ...area,
              miscellaneous: {
                ...normalizeMiscellaneousAmounts(area.miscellaneous),
                [key]: amount,
              },
            }
          : area
      )
    )
  }

  function updateAreaIspCircuits(areaId: string, update: (circuits: IspCircuitLine[]) => IspCircuitLine[]) {
    if (snapshotLocked) return
    setAreas((current) =>
      current.map((area) => {
        if (area.id !== areaId) return area
        const miscellaneous = normalizeMiscellaneousAmounts(area.miscellaneous)
        const circuits = update(normalizeIspCircuits(area.ispCircuits, miscellaneous.isp))
        return {
          ...area,
          ispCircuits: circuits,
          miscellaneous: {
            ...miscellaneous,
            isp: roundCurrency(circuits.reduce((sum, circuit) => sum + circuit.amount, 0)),
          },
        }
      })
    )
  }

  function addAreaIspCircuit(areaId: string) {
    updateAreaIspCircuits(areaId, (circuits) => [
      ...circuits,
      { id: makeId("isp-circuit"), supplier: "", amount: 0 },
    ])
  }

  function setAreaIspCircuit(areaId: string, circuitId: string, field: "supplier" | "amount", value: string) {
    updateAreaIspCircuits(areaId, (circuits) =>
      circuits.map((circuit) => {
        if (circuit.id !== circuitId) return circuit
        return field === "supplier"
          ? { ...circuit, supplier: value.slice(0, 120) }
          : { ...circuit, amount: parseMoney(value) }
      })
    )
  }

  function removeAreaIspCircuit(areaId: string, circuitId: string) {
    updateAreaIspCircuits(areaId, (circuits) => circuits.filter((circuit) => circuit.id !== circuitId))
  }

  function updateActiveInvoices(update: (invoices: InvoiceRecord[]) => InvoiceRecord[]) {
    if (!estimateId) return []
    const currentDraft = buildCurrentDraft()
    const now = new Date().toISOString()
    let nextInvoices: InvoiceRecord[] = []
    const nextRecords = upsertEstimateRecord(estimateRecordsRef.current, estimateId, currentDraft).map((record) => {
      if (record.id !== estimateId) return record
      nextInvoices = update(record.invoices)
      return { ...record, invoices: nextInvoices, updatedAt: now }
    })
    commitEstimateRecords(nextRecords)
    return nextInvoices
  }

  function createInvoice() {
    const existing = estimateRecordsRef.current.find((record) => record.id === estimateId)?.invoices ?? []
    const now = new Date().toISOString()
    const sequence = nextInvoiceSequence(existing)
    const invoice: InvoiceRecord = {
      id: makeId("invoice"),
      number: nextInvoiceNumber(existing),
      date: todayISO(),
      providedFor: estimateProvidedFor,
      customerAddress: invoiceBillTo ?? "",
      projectIdLabel: `${projectId.trim() || "Project"} Invoice ${sequence}`,
      note: "",
      clientPoNumber: showDemoClientEstimateFields ? clientPoNumber : undefined,
      lines: remainingInvoiceLines(invoiceLinesFromEstimate(totals), existing),
      createdAt: now,
      updatedAt: now,
    }
    updateActiveInvoices((invoices) => [...invoices, invoice])
    setSelectedInvoiceId(invoice.id)
    setView("invoicing")
  }

  function duplicateInvoice(invoiceId: string) {
    const existing = estimateRecordsRef.current.find((record) => record.id === estimateId)?.invoices ?? []
    const source = existing.find((invoice) => invoice.id === invoiceId)
    if (!source) return
    const now = new Date().toISOString()
    const sequence = nextInvoiceSequence(existing)
    const invoice: InvoiceRecord = {
      ...source,
      id: makeId("invoice"),
      number: nextInvoiceNumber(existing),
      date: todayISO(),
      projectIdLabel: `${projectId.trim() || "Project"} Invoice ${sequence}`,
      lines: { ...source.lines },
      createdAt: now,
      updatedAt: now,
    }
    updateActiveInvoices((invoices) => [...invoices, invoice])
    setSelectedInvoiceId(invoice.id)
  }

  function updateInvoice(invoiceId: string, changes: InvoiceRecordUpdate) {
    const now = new Date().toISOString()
    updateActiveInvoices((invoices) => invoices.map((invoice) =>
      invoice.id === invoiceId
        ? { ...invoice, ...changes, updatedAt: now }
        : invoice
    ))
  }

  function deleteInvoice(invoiceId: string) {
    const invoice = activeInvoices.find((candidate) => candidate.id === invoiceId)
    if (!invoice) return
    const label = invoice.number.trim() ? `invoice #${invoice.number.trim()}` : "this invoice"
    if (!window.confirm(`Delete ${label}? This cannot be undone.`)) return
    const nextInvoices = updateActiveInvoices((invoices) => invoices.filter((candidate) => candidate.id !== invoiceId))
    setSelectedInvoiceId(nextInvoices[0]?.id ?? null)
  }

  function activateEstimateRecord(record: EstimateRecord, nextView: ViewMode = "staff") {
    setEstimateId(record.id)
    window.localStorage.setItem(ACTIVE_ESTIMATE_ID_STORAGE_KEY, record.id)
    applyWorkspaceDraft(record.draft)
    setAppView("builder")
    setView(nextView)
  }

  function createNewProject() {
    const nextDraft = draftWithRuntimePricingDefaults(blankWorkspaceDraft(pricingOptions))
    const nextRecord = makeEstimateRecord(nextDraft, makeId("estimate"), {
      projectRecordId: makeId("project"),
      ownerId: cloudUserId,
      optionName: optionLabelForIndex(0),
    })
    const nextRecords = [nextRecord, ...estimateRecordsRef.current]
    commitEstimateRecords(nextRecords)
    activateEstimateRecord(nextRecord)
  }

  function openEstimate(recordId: string) {
    const record = estimateRecordsRef.current.find((candidate) => candidate.id === recordId)
    if (!record) return
    activateEstimateRecord(record)
  }

  function createNewOption(projectRecordId = activeProjectSummary?.id ?? activeEstimateRecord?.projectRecordId) {
    const project = projectSummaries.find((candidate) => candidate.id === projectRecordId)
    if (!project) {
      createNewProject()
      return
    }

    const projectFields = projectFieldsFromDraft(project.draft)
    const priceBook = defaultPriceBookForCustomer(pricingOptions, project.draft.customerId)
    const market = safeMarket(project.draft.market)
    const baseDraft = blankWorkspaceDraft(pricingOptions)
    const nextDraft = draftWithRuntimePricingDefaults({
      ...baseDraft,
      ...projectFields,
      customerId: project.draft.customerId,
      priceBookId: priceBook?.id ?? baseDraft.priceBookId,
      priceBookSnapshot: clonePriceBookSnapshot(priceBookForMarket(priceBook ?? priceBookForId(baseDraft.priceBookId, pricingOptions), market)),
      market,
      startDate: project.draft.startDate,
      endDate: project.draft.endDate,
      status: "draft",
      taxModelVersion: 4,
      snapshotLocked: false,
    })
    const nextRecord = makeEstimateRecord(nextDraft, makeId("estimate"), {
      projectRecordId: project.id,
      ownerId: project.ownerId,
      optionName: optionLabelForIndex(project.options.length),
      projectStatus: project.status,
      owner: project.owner,
    })
    const nextRecords = normalizeEstimateRecordOptions([nextRecord, ...estimateRecordsRef.current])
    commitEstimateRecords(nextRecords)
    activateEstimateRecord(nextRecord)
  }

  function duplicateOption(recordId: string) {
    const record = estimateRecordsRef.current.find((candidate) => candidate.id === recordId)
    if (!record) return
    const draft: WorkspaceDraft = {
      ...record.draft,
      status: "draft",
      taxModelVersion: 4,
      snapshotLocked: false,
    }
    const project = projectSummaries.find((candidate) => candidate.id === record.projectRecordId)
    const nextRecord = makeEstimateRecord(draft, makeId("estimate"), {
      projectRecordId: record.projectRecordId,
      ownerId: record.ownerId,
      optionName: `${record.optionName} Copy`,
      projectStatus: record.projectStatus,
      owner: record.owner,
    })
    const insertionIndex = project?.options.length ?? 0
    const nextRecords = normalizeEstimateRecordOptions([
      nextRecord,
      ...estimateRecordsRef.current,
    ]).map((candidate) =>
      candidate.id === nextRecord.id && !candidate.optionName.trim()
        ? { ...candidate, optionName: optionLabelForIndex(insertionIndex) }
        : candidate
    )
    commitEstimateRecords(nextRecords)
    activateEstimateRecord(nextRecord)
  }

  function duplicateProject(projectRecordId: string) {
    const project = projectSummaries.find((candidate) => candidate.id === projectRecordId)
    if (!project) return
    const baseName = project.draft.projectName.trim() || "New project"
    const baseProjectId = project.draft.projectId.trim() || "NEW"
    const nextProjectId = makeId("project")
    const nextProjectFields: ProjectFields = {
      ...projectFieldsFromDraft(project.draft),
      projectName: `${baseName} Copy`,
      projectId: `${baseProjectId}-COPY`,
    }
    const nextRecords = project.options.map((option, index) => {
      const draft: WorkspaceDraft = {
        ...applyProjectFieldsToDraft(option.draft, nextProjectFields),
        status: "draft",
        taxModelVersion: 4,
        snapshotLocked: false,
      }
      return makeEstimateRecord(draft, makeId("estimate"), {
        projectRecordId: nextProjectId,
        ownerId: cloudUserId,
        optionName: option.optionName || optionLabelForIndex(index),
        projectStatus: "active",
        owner: option.owner,
      })
    })
    const allRecords = normalizeEstimateRecordOptions([...nextRecords, ...estimateRecordsRef.current])
    commitEstimateRecords(allRecords)
    if (nextRecords[0]) activateEstimateRecord(nextRecords[0])
  }

  function archiveProject(projectRecordId: string) {
    const project = projectSummaries.find((candidate) => candidate.id === projectRecordId)
    if (!project) return
    if (!canManageProjectStatus(project.ownerId, cloudUserId)) {
      window.alert(PROJECT_STATUS_OWNER_ERROR)
      return
    }
    const label = project.draft.projectId.trim() || project.draft.projectName.trim() || "this project"
    if (!window.confirm(`Archive ${label}? It will be hidden from the active project list.`)) return

    const nextRecords = estimateRecordsRef.current.map((record) =>
      record.projectRecordId === projectRecordId
        ? { ...record, projectStatus: "archived" as ProjectStatus, updatedAt: new Date().toISOString() }
        : record
    )
    commitEstimateRecords(nextRecords)
    setAppView("estimates")
  }

  function restoreProject(projectRecordId: string) {
    const project = projectSummaries.find((candidate) => candidate.id === projectRecordId)
    if (!project) return
    if (!canManageProjectStatus(project.ownerId, cloudUserId)) {
      window.alert(PROJECT_STATUS_OWNER_ERROR)
      return
    }

    const nextRecords = estimateRecordsRef.current.map((record) =>
      record.projectRecordId === projectRecordId
        ? { ...record, projectStatus: "active" as ProjectStatus, updatedAt: new Date().toISOString() }
        : record
    )
    commitEstimateRecords(nextRecords)
    setAppView("estimates")
  }

  async function requestProjectDeletion(projectRecordId: string) {
    const project = projectSummaries.find((candidate) => candidate.id === projectRecordId)
    if (!project) return
    if (!canManageProjectStatus(project.ownerId, cloudUserId)) {
      throw new Error(PROJECT_DELETE_OWNER_ERROR)
    }
    const clientProjectId = project.draft.projectId.trim()
    if (!clientProjectId) {
      throw new Error("Add a project ID before requesting deletion.")
    }
    if (!projectDeletionApi) {
      throw new Error(projectDeletionUnavailableMessage(browserSupabaseClient))
    }
    await projectDeletionApi.request(clientProjectId)
    await refreshProjectDeletionRequests()
  }

  async function cancelProjectDeletion(requestId: string) {
    const request = projectDeletionRequests.find((candidate) => candidate.id === requestId)
    if (!request || !window.confirm(`Cancel the deletion request for ${request.clientProjectId}?`)) return
    if (!projectDeletionApi) {
      throw new Error(projectDeletionUnavailableMessage(browserSupabaseClient))
    }
    const outcome = await projectDeletionApi.cancel(requestId)
    if (outcome !== "cancelled") {
      throw new Error(outcome === "absent" ? "The deletion request no longer exists." : "The deletion request can no longer be cancelled.")
    }
    await refreshProjectDeletionRequests()
  }

  async function deleteOption(recordId: string) {
    const record = estimateRecordsRef.current.find((candidate) => candidate.id === recordId)
    if (!record) return
    const project = projectSummaries.find((candidate) => candidate.id === record.projectRecordId)
    if (project?.options.length === 1) {
      if (!window.confirm("This is the last option. Send the whole project to the reviewer for deletion review?")) return
      await requestProjectDeletion(project.id)
      return
    }
    const label = `${record.draft.projectId.trim() || record.draft.projectName.trim() || "project"} ${record.optionName}`.trim()
    if (!window.confirm(`Delete ${label}? This cannot be undone.`)) return

    // Delete the server copy FIRST and only remove locally once the server agrees —
    // otherwise the option resurrects from the server on the next merge, or (worse) the
    // PM believes something sent to a client was deleted when it was not.
    if (cloudUserId) {
      const client = getBrowserSupabaseClient()
      if (!client) {
        window.alert(`Could not delete ${label} because the server connection is unavailable.`)
        return
      }
      try {
        const outcome = await deleteEstimateRecord(client, recordId)
        if (!deleteOutcomeAllowsLocalRemoval(outcome, Boolean(pushedAtRef.current[recordId]))) {
          throw new Error(`The server did not delete this ${outcome === "refused" ? "option" : "synced option"}.`)
        }
        delete pushedAtRef.current[recordId]
      } catch (error) {
        window.alert(`Could not delete ${label} on the server, so it was not deleted. Check your access and connection, then try again.`)
        setCloudSync({ status: "error", message: errorText(error) })
        return
      }
    }

    recordDeletedEstimateIds([recordId])
    const remainingRecords = estimateRecordsRef.current.filter((candidate) => candidate.id !== recordId)
    if (remainingRecords.length) {
      commitEstimateRecords(normalizeEstimateRecordOptions(remainingRecords))
      if (recordId === estimateId) {
        const nextRecord = remainingRecords[0]
        activateEstimateRecord(nextRecord)
      }
      return
    }

    const nextDraft = draftWithRuntimePricingDefaults(blankWorkspaceDraft(pricingOptions))
    const nextRecord = makeEstimateRecord(nextDraft, makeId("estimate"), { projectRecordId: makeId("project"), ownerId: cloudUserId })
    commitEstimateRecords([nextRecord])
    activateEstimateRecord(nextRecord)
  }

  function restoreEstimateVersion(recordId: string, versionId: string) {
    const record = estimateRecordsRef.current.find((candidate) => candidate.id === recordId)
    const version = record?.versions.find((candidate) => candidate.id === versionId)
    if (!record || !version) return

    const needsSafetyCheckpoint = shouldCheckpointBeforeRestore(record, version)
    const nextSafetyVersion = nextVersionNumber(record)
    const confirmed = window.confirm(
      needsSafetyCheckpoint
        ? `Restore v${version.version} as the editable draft?\n\nYour current working draft will be saved first as v${nextSafetyVersion}. Then v${version.version} will become the unlocked draft. Saved revisions will not be deleted.`
        : `Restore v${version.version} as the editable draft?\n\nSaved revisions will not be deleted. The restored copy will be unlocked for editing.`
    )
    if (!confirmed) return

    const now = new Date().toISOString()
    const nextRecords = estimateRecordsRef.current.map((candidate) =>
      candidate.id === recordId
        ? (() => {
            const targetVersion = candidate.versions.find((item) => item.id === versionId) ?? version
            const projectFields = projectFieldsFromDraft(candidate.draft)
            const restoredDraft: WorkspaceDraft = {
              ...applyProjectFieldsToDraft(targetVersion.draft, projectFields),
              status: "draft",
              taxModelVersion: 4,
              snapshotLocked: false,
            }
            const versions = shouldCheckpointBeforeRestore(candidate, targetVersion)
              ? [...candidate.versions, makeEstimateVersion(candidate.draft, nextVersionNumber(candidate))]
              : candidate.versions
            return { ...candidate, draft: restoredDraft, versions, updatedAt: now }
          })()
        : candidate
    )
    const restoredRecord = nextRecords.find((candidate) => candidate.id === recordId)
    if (!restoredRecord) return
    commitEstimateRecords(nextRecords)
    setEstimateId(recordId)
    window.localStorage.setItem(ACTIVE_ESTIMATE_ID_STORAGE_KEY, recordId)
    applyWorkspaceDraft(restoredRecord.draft)
    setAppView("builder")
    setView("staff")
  }

  function openRevisionCompare(recordId: string, versionId: string) {
    if (draftReady && estimateId) {
      const nextRecords = upsertEstimateRecord(estimateRecordsRef.current, estimateId, buildCurrentDraft())
      commitEstimateRecords(nextRecords)
    }
    setCompareTarget({ recordId, versionId })
    setAppView("compare")
  }

  function openLibraryEstimate(estimate: AdminEstimateOverview) {
    const document = isRecord(estimate.estimateDocument) ? estimate.estimateDocument : null
    if (!safeDraft(document?.draft)) {
      window.alert("This estimate does not contain a readable saved document.")
      return
    }
    setLibraryPreview(estimate)
    setAppView("library-preview")
  }

  function openLibraryInvoice(invoice: AdminInvoiceOverview) {
    const document = isRecord(invoice.estimateDocument) ? invoice.estimateDocument : null
    if (!safeDraft(document?.draft)) {
      window.alert("This invoice does not contain a readable saved estimate.")
      return
    }
    setInvoicePreview(invoice)
    setAppView("invoice-preview")
  }

  function chooseAppView(nextView: AppView) {
    if (isReviewerOnlyAdminView(nextView) && !canViewReviewerAdminInsights) {
      setAppView("estimates")
      return
    }
    if (nextView !== "builder" && draftReady && estimateId) {
      const nextRecords = upsertEstimateRecord(estimateRecordsRef.current, estimateId, buildCurrentDraft())
      commitEstimateRecords(nextRecords)
    }
    refreshPricingOptions()
    setAppView(nextView)
  }

  // Ticket 69: the shell owns the viewport so the page itself never scrolls. Each region below
  // scrolls on its own, which is what lets the staff grid pin its date header without a second
  // page-level scrollbar racing it. Print must opt out or the sheet gets clipped.
  return (
    <div className="estimate-app-shell min-h-0 flex-1 overflow-hidden bg-[#f4f4f5] text-[#18181b] print:h-auto print:min-h-0 print:overflow-visible print:bg-white dark:bg-[#09090b] dark:text-[#f4f4f5]">
      <div className="flex h-full min-h-0 flex-col lg:flex-row print:hidden">
        <LeftNav
          activeView={visibleAppView === "library-preview" ? "overview" : visibleAppView === "invoice-preview" ? "invoices" : visibleAppView}
          invoicingEnabled={INVOICING_ENABLED}
          theme={theme}
          onTheme={setTheme}
          onView={chooseAppView}
        />

        <main
          className={cn(
            "flex min-h-0 min-w-0 flex-1 flex-col",
            visibleAppView === "builder" ? "overflow-hidden" : "overflow-y-auto"
          )}
        >
          {visibleAppView === "estimates" ? (
            <ProjectsIndexView
              records={estimateRecords}
              projects={projectSummaries}
              currentUserId={cloudUserId}
              activeEstimateId={estimateId}
              customers={appCustomers}
              priceBooks={appPriceBooks}
              onOpen={openEstimate}
              onNewProject={() => { void runGuardedAction("new-project", createNewProject) }}
              onNewOption={(projectRecordId) => { void runGuardedAction(`new-option:${projectRecordId}`, () => createNewOption(projectRecordId)) }}
              onDuplicateOption={(recordId) => { void runGuardedAction(`duplicate-option:${recordId}`, () => duplicateOption(recordId)) }}
              onDuplicateProject={(projectRecordId) => { void runGuardedAction(`duplicate-project:${projectRecordId}`, () => duplicateProject(projectRecordId)) }}
              onArchiveProject={(projectRecordId) => { void runGuardedAction(`archive-project:${projectRecordId}`, () => archiveProject(projectRecordId)) }}
              onRestoreProject={(projectRecordId) => { void runGuardedAction(`restore-project:${projectRecordId}`, () => restoreProject(projectRecordId)) }}
              pendingDeletionByProject={pendingDeletionByProject}
              deletionApiAvailable={Boolean(projectDeletionApi && cloudUserId)}
              onRequestDeletion={(projectRecordId) => runGuardedAction(`request-delete:${projectRecordId}`, () => requestProjectDeletion(projectRecordId))}
              onCancelDeletion={(requestId) => runGuardedAction(`cancel-delete:${requestId}`, () => cancelProjectDeletion(requestId))}
              onDeleteOption={(recordId) => { void runGuardedAction(`delete-option:${recordId}`, () => deleteOption(recordId)) }}
              onCompareVersion={openRevisionCompare}
              onRestoreVersion={restoreEstimateVersion}
            />
          ) : visibleAppView === "compare" ? (
            <RevisionComparePage
              record={compareRecord}
              version={compareVersion}
              pricingOptions={pricingOptions}
              onBack={() => setAppView("estimates")}
              onOpen={(recordId) => openEstimate(recordId)}
              onRestore={restoreEstimateVersion}
            />
          ) : visibleAppView === "library-preview" && libraryPreview ? (
            <ReadOnlyEstimateView
              key={libraryPreview.id}
              estimate={libraryPreview}
              pricingOptions={pricingOptions}
              onBack={() => {
                setLibraryPreview(null)
                setAppView("overview")
              }}
            />
          ) : visibleAppView === "invoice-preview" && invoicePreview ? (
            <ReadOnlyInvoiceView
              key={invoicePreview.id}
              invoice={invoicePreview}
              pricingOptions={pricingOptions}
              onBack={() => {
                setInvoicePreview(null)
                setAppView("invoices")
              }}
            />
          ) : visibleAppView === "deletion" ? (
            <AdminProjectDeletionPage />
          ) : visibleAppView === "users" ? (
            <AdminUserRolesPage />
          ) : visibleAppView === "overview" ? (
            <AdminEstimateOverviewPage fallbackRows={localAdminForecastRows} onOpen={openLibraryEstimate} />
          ) : visibleAppView === "invoices" ? (
            <AdminInvoiceOverviewPage fallbackRows={localAdminForecastRows} onOpen={openLibraryInvoice} />
          ) : visibleAppView === "financial" ? (
            <ReviewerAdminOnly>
              <AdminFinancialForecastPage fallbackRows={localAdminForecastRows} />
            </ReviewerAdminOnly>
          ) : visibleAppView === "staffing" ? (
            <ReviewerAdminOnly>
              <AdminStaffingForecastPage fallbackRows={localAdminForecastRows} />
            </ReviewerAdminOnly>
          ) : visibleAppView === "admin" ? (
            <AdminOnly>
              <AdminCustomerPricingPage
                customers={customers}
                priceBooks={priceBooks}
                roleLibrary={demoClientRoleLibrary}
              />
            </AdminOnly>
          ) : (
            <>
          <header className="border-b border-[#ececef] bg-white px-[22px] pt-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-[11px] text-[#a1a1aa]">Builder - {activeOptionName}</span>
                <h1 className="text-base font-bold text-[#18181b]">
                  {projectId || "New project"}{projectName ? ` - ${projectName}` : ""}
                </h1>
                <EstimateStatusPill status={status} locked={snapshotLocked} />
                {activeProjectSummary?.status === "archived" && (
                  <span className="rounded-full border border-[#e4e4e7] bg-[#fafafa] px-2 py-0.5 text-[10px] font-bold uppercase text-[#71717a]">
                    Archived project
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={toggleSnapshotLock}>
                  <LockKeyhole data-icon="inline-start" />
                  {snapshotLocked ? "Unlock" : "Review & lock"}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={refreshCurrentRates}
                  disabled={!currentActivePriceBook || !canRefreshCurrentRates || pricingRefreshLoading}
                >
                  <RefreshCw data-icon="inline-start" />
                  {pricingRefreshLoading ? "Refreshing..." : "Refresh rates"}
                </Button>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2.5">
              <SelectorCard label="Project name">
                <Input
                  value={projectName}
                  disabled={snapshotLocked}
                  onChange={(event) => setProjectName(event.target.value)}
                  aria-label="Project name"
                  className="h-6 min-w-[220px] border-0 px-0 py-0 text-xs font-semibold shadow-none focus-visible:ring-0"
                />
              </SelectorCard>

              <SelectorCard label="Project ID">
                <Input
                  value={projectId}
                  disabled={snapshotLocked}
                  onChange={(event) => setProjectId(event.target.value)}
                  aria-label="Project ID"
                  className="h-6 w-[116px] border-0 px-0 py-0 text-xs font-semibold shadow-none focus-visible:ring-0"
                />
              </SelectorCard>

              <SelectorCard label="Customer">
                <Select value={customerId} onValueChange={chooseCustomer}>
                  <SelectTrigger disabled={snapshotLocked} className="h-auto border-0 p-0 text-xs font-semibold shadow-none">
                    <SelectValue>{activeCustomer.name}</SelectValue>
                  </SelectTrigger>
                  <SelectContent align="start" alignItemWithTrigger={false}>
                    <SelectGroup>
                      <SelectLabel>Customers</SelectLabel>
                      {appCustomers.map((customer) => (
                        <SelectItem key={customer.id} value={customer.id}>
                          {customer.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </SelectorCard>

              <SelectorCard label="Rate card">
                <Select value={priceBookId} onValueChange={choosePriceBook}>
                  <SelectTrigger
                    disabled={snapshotLocked}
                    onPointerDown={() => {
                      void refreshSupabasePricingOptions().catch((error: unknown) => {
                        setPricingRefreshNotice(`Could not refresh rate card list. Showing the last loaded list. ${errorText(error)}`)
                      })
                    }}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter" && event.key !== " " && event.key !== "ArrowDown") return
                      void refreshSupabasePricingOptions().catch((error: unknown) => {
                        setPricingRefreshNotice(`Could not refresh rate card list. Showing the last loaded list. ${errorText(error)}`)
                      })
                    }}
                    className="h-auto border-0 p-0 text-xs font-semibold shadow-none"
                  >
                    <SelectValue>
                      <span className="inline-flex items-center gap-1.5">
                        {displayRateCardLabel(activePriceBook.label)}
                        <span className={cn(activePriceBook.status === "active" ? "text-[#15803d]" : "text-[#a16207]")}>
                          {activePriceBook.status === "active" ? "Active" : activePriceBook.status}
                        </span>
                      </span>
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent align="start" alignItemWithTrigger={false} className="min-w-72">
                    <SelectGroup>
                      <SelectLabel>{activePriceBooks.length ? "Active cards" : "No active card; showing admin drafts"}</SelectLabel>
                      {selectablePriceBooks.map((priceBook) => (
                        <SelectItem key={priceBook.id} value={priceBook.id}>
                          <span className="flex w-full items-center justify-between gap-4">
                            <span>{displayRateCardLabel(priceBookForMarket(priceBook, activeMarket).label)}</span>
                            <span className={cn("text-xs", priceBook.status === "active" ? "text-[#15803d]" : "text-[#a16207]")}>
                              {priceBook.status}
                            </span>
                          </span>
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </SelectorCard>

              <SelectorCard label="Market">
                <Select value={activeMarket} onValueChange={chooseMarket}>
                  <SelectTrigger disabled={snapshotLocked} className="h-auto min-w-[72px] border-0 p-0 text-xs font-semibold shadow-none">
                    <SelectValue>
                      <span className="inline-flex items-center gap-1.5">
                        {activeMarketConfig.label}
                        <span className="text-[#71717a]">{activeMarketConfig.currency}</span>
                      </span>
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent align="start" alignItemWithTrigger={false}>
                    <SelectGroup>
                      <SelectLabel>Office market</SelectLabel>
                      {rateCardMarkets.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          <span className="flex w-full items-center justify-between gap-4">
                            <span>{item.label}</span>
                            <span className="text-xs text-[#71717a]">{item.currency}</span>
                          </span>
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </SelectorCard>

              <SelectorCard label="Event dates">
                <div className="grid gap-1">
                  <div className="flex items-center gap-2">
                    <Input
                      type="date"
                      value={dateRange.startDate}
                      disabled={snapshotLocked}
                      onChange={(event) => setDateRange(event.target.value, dateRange.endDate)}
                      aria-label="Start date"
                      className="h-6 w-[126px] border-0 px-0 py-0 text-xs font-semibold shadow-none focus-visible:ring-0"
                    />
                    <span className="text-[10px] text-[#a1a1aa]">to</span>
                    <Input
                      type="date"
                      value={dateRange.endDate}
                      min={dateRange.startDate}
                      max={addDaysISO(dateRange.startDate, MAX_EVENT_DAYS - 1)}
                      disabled={snapshotLocked}
                      onChange={(event) => setDateRange(dateRange.startDate, event.target.value)}
                      aria-label="End date"
                      className="h-6 w-[126px] border-0 px-0 py-0 text-xs font-semibold shadow-none focus-visible:ring-0"
                    />
                  </div>
                  <div className="text-[10px] font-semibold text-[#71717a]">
                    {formatDateRange(dateRange.startDate, dateRange.endDate)} · {dayLabel(dates.length)}
                  </div>
                </div>
              </SelectorCard>

              <div className="rounded-lg border border-[#d4d4d8] bg-white px-3 py-1.5 text-[11px]">
                <div className="font-semibold text-[#3f3f46]">{draftSaveStatusLabel}</div>
                <div className="mt-0.5 text-[10px] font-semibold text-[#a1a1aa]">{latestRevisionLabel}</div>
                {cloudSyncLabel ? (
                  <div className={cn("mt-0.5 text-[10px] font-semibold", cloudSyncLabel.tone)} title={cloudSyncLabel.title}>
                    {cloudSyncLabel.text}
                  </div>
                ) : null}
              </div>
            </div>

            <div className="mt-3.5 flex gap-0.5 overflow-x-auto pb-1">
              {[
                ["staff", "Staff & dates"],
                ["planning", "Planning"],
                ["expenses", "Expenses"],
                ["equipment", "Equipment"],
                ["miscellaneous", "Shipping / ISP / Supplies"],
                ["breakdown", "Breakdown"],
                ["review", "Estimate"],
                ...(INVOICING_ENABLED ? [["invoicing", "Invoicing"]] : []),
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setView(id as ViewMode)}
                  className={cn(
                    "shrink-0 whitespace-nowrap rounded-[7px] px-3.5 py-2 text-xs font-semibold",
                    view === id ? "bg-[#18181b] text-white" : "text-[#71717a]"
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </header>

          <div className="flex min-h-0 min-w-0 flex-1">
            {/* The staff grid manages its own scrolling so its sticky date header has a
                scrollport to pin against; every other view just scrolls this container. */}
            <section
              className={cn(
                "min-h-0 min-w-0 flex-1 px-[22px] py-[18px]",
                view === "staff"
                  ? "flex flex-col overflow-y-auto lg:overflow-hidden"
                  : "overflow-y-auto"
              )}
            >
              {view === "staff" && (
                <StaffGrid
                  areas={areas}
                  codes={codes}
                  bounds={bounds}
                  selection={selection}
                  codeDrag={codeDrag}
                  gridRef={gridRef}
                  chooserAllowedCodes={selectionAllowedCodes()}
                  dates={dates}
                  areaDraftName={areaDraftName}
                  areaDraftCode={areaDraftCode}
                  areaCodeIssues={areaCodeIssues}
                  locked={snapshotLocked}
                  onToggleArea={toggleArea}
                  onSetAllAreasOpen={setAllAreasOpen}
                  onReorderArea={reorderArea}
                  onMoveArea={moveArea}
                  onReorderPosition={reorderPosition}
                  onMovePosition={movePosition}
                  onAreaDraftName={updateAreaDraftName}
                  onAreaDraftCode={updateAreaDraftCode}
                  onAreaName={updateAreaName}
                  onAreaCode={updateAreaCode}
                  onCreateArea={createArea}
                  onCreatePresetArea={createPresetArea}
                  onRemoveArea={removeArea}
                  onAddPosition={openPositionPicker}
                  onPositionLabel={updatePositionLabel}
                  onClearPositionDates={clearPositionDates}
                  onRemovePosition={removePosition}
                  onStartSelection={startSelection}
                  onSelectSingleCell={selectSingleCell}
                  onExtendSelection={extendSelection}
                  onStartCodeDrag={startCodeDrag}
                  onEnterCodeDropTarget={enterCodeDropTarget}
                  onApplyCode={applyCode}
                  onCancel={() => setSelection(emptySelection)}
                  currency={activePriceBook.currency}
                />
              )}

              {view === "planning" && (
                <PlanningView
                  areas={areas}
                  priceBook={activePriceBook}
                  totals={totals}
                  onAdjust={adjustPlanning}
                  locked={snapshotLocked}
                  currency={activePriceBook.currency}
                />
              )}

              {view === "expenses" && (
                <ExpensesView
                  mode={expenseMode}
                  ratesAll={expRatesAll}
                  breakdown={totals.expenseBreakdown}
                  taxBreakdown={totals.taxBreakdown}
                  overrideCount={totals.expenseOverrideCount}
                  overrideAreaCount={totals.expenseOverrideAreaCount}
                  baseNotice={expenseBaseNotice}
                  onMode={setExpenseMode}
                  onAllRate={setAllExpenseRate}
                  onAreaRate={setAreaExpenseRate}
                  onAreaMiscFlat={setAreaExpenseMiscFlat}
                  onClearOverrides={clearExpenseOverrides}
                  taxBulkRates={{ labor: laborTaxRate, equipment: equipmentTaxRate, shipping: shippingTaxRate }}
                  overallProjectTaxRate={overallProjectTaxRate}
                  taxesEnabled={totals.taxesEnabled}
                  onTaxBulkRate={setTaxBulkRate}
                  onApplyTaxRate={applyTaxRateToAllAreas}
                  onAreaTaxRate={setAreaTaxRate}
                  onOverallProjectTaxRate={setOverallEstimateTaxRate}
                  locked={snapshotLocked}
                  currency={activePriceBook.currency}
                />
              )}

              {view === "equipment" && (
                <EquipmentView
                  areas={areas}
                  catalog={equipmentCatalog}
                  currency={activePriceBook.currency}
                  locked={snapshotLocked}
                  customerName={activeCustomer.name}
                  priceBookLabel={displayRateCardLabel(activePriceBook.label)}
                  customerOwnedEquipmentEnabled={showCustomerOwnedEquipment}
                  onPick={openEquipmentPicker}
                  onQuantity={updateEquipmentQuantity}
                  onRemove={removeEquipment}
                />
              )}

              {view === "miscellaneous" && (
                <MiscellaneousView
                  areas={areas}
                  totals={totals}
                  currency={activePriceBook.currency}
                  locked={snapshotLocked}
                  onAmount={setAreaMiscellaneousAmount}
                  onAddCircuit={addAreaIspCircuit}
                  onCircuit={setAreaIspCircuit}
                  onRemoveCircuit={removeAreaIspCircuit}
                />
              )}

              {view === "breakdown" && (
                <EstimateBreakdownView
                  customerName={activeCustomer.name}
                  priceBook={activePriceBook}
                  totals={totals}
                  exportingPdf={pdfExporting}
                  onExportPdf={exportEstimatePdf}
                />
              )}

              {view === "review" && (
                <ReviewView
                  clientProjectId={activeEstimateRecord?.projectRecordId ?? null}
                  projectName={projectName}
                  projectId={projectId}
                  startDate={dateRange.startDate}
                  endDate={dateRange.endDate}
                  estimateProvidedFor={estimateProvidedFor}
                  projectLocation={projectLocation}
                  estimateNote={estimateNote}
                  quotedBy={quotedBy}
                  quoteCreated={quoteCreated}
                  ukQuoteNumber={ukQuoteNumber}
                  showDemoClientFields={showDemoClientEstimateFields}
                  clientVendorId={clientVendorId}
                  clientPoNumber={clientPoNumber}
                  status={status}
                  customer={activeCustomer.name}
                  market={market}
                  priceBook={activePriceBook}
                  dateRangeLabel={formatDateRange(dateRange.startDate, dateRange.endDate)}
                  dayCount={dates.length}
                  snapshotLocked={snapshotLocked}
                  dateWarning={dateWarning}
                  auditWarnings={reviewAuditWarnings}
                  areas={areas}
                  scopeAreaId={effectiveEstimateScopeAreaId}
                  totals={reviewTotals}
                  onScopeArea={setEstimateScopeAreaId}
                  onProjectName={setProjectName}
                  onProjectId={setProjectId}
                  onDateRange={setDateRange}
                  onEstimateProvidedFor={setEstimateProvidedFor}
                  onProjectLocation={setProjectLocation}
                  onEstimateNote={setEstimateNote}
                  onQuotedBy={setQuotedBy}
                  onQuoteCreated={setQuoteCreated}
                  onUkQuoteNumber={setUkQuoteNumber}
                  onMsVendorId={setClientVendorId}
                  onMsPoNumber={setClientPoNumber}
                  onStatusChange={setEstimateWorkflowStatus}
                />
              )}

              {INVOICING_ENABLED && view === "invoicing" && (
                <InvoicingView
                  invoices={activeInvoices}
                  selectedInvoiceId={effectiveSelectedInvoiceId}
                  currency={activePriceBook.currency}
                  estimateTotal={totals.eventTotal}
                  showDemoClientFields={showDemoClientEstimateFields}
                  customerName={activeCustomer.name}
                  customerBillTo={invoiceBillTo}
                  customerBillToLoaded={invoiceBillToLoaded}
                  customerBillToError={invoiceBillToError}
                  projectId={projectId}
                  projectName={projectName}
                  projectLocation={projectLocation}
                  clientVendorId={clientVendorId}
                  onSelect={setSelectedInvoiceId}
                  onCreate={() => { void runGuardedAction("invoice:create", createInvoice) }}
                  onDuplicate={(invoiceId) => { void runGuardedAction(`invoice:duplicate:${invoiceId}`, () => duplicateInvoice(invoiceId)) }}
                  onDelete={(invoiceId) => { void runGuardedAction(`invoice:delete:${invoiceId}`, () => deleteInvoice(invoiceId)) }}
                  onUpdate={updateInvoice}
                />
              )}
            </section>

            <SummaryRail
              customer={activeCustomer.name}
              areas={view === "review" ? reviewAreas : areas}
              codes={codes}
              dayCount={dates.length}
              priceBook={activePriceBook}
              hiddenVersions={hiddenVersions.length}
              dateWarning={dateWarning}
              auditWarnings={view === "review" ? reviewTotalAuditWarnings : totalAuditWarnings}
              areaCodeWarnings={view === "review" ? reviewAreaCodeWarnings : areaCodeWarnings}
              totals={view === "review" ? reviewTotals : totals}
              snapshotLocked={snapshotLocked}
            />
          </div>
            </>
          )}
        </main>
      </div>
      <div className="print:hidden">
        {pricingRefreshNotice ? (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 right-5 z-50 flex w-[min(420px,calc(100vw-2.5rem))] items-start gap-3 rounded-lg border border-[#bfdbfe] bg-white px-3.5 py-3 text-[#1d4ed8] shadow-lg dark:border-[#1e40af] dark:bg-[#18181b] dark:text-[#93c5fd]"
          >
            <RefreshCw className={cn("mt-0.5 size-4 shrink-0", pricingRefreshLoading && "animate-spin")} />
            <div className="min-w-0 flex-1 text-xs font-semibold leading-5">{pricingRefreshNotice}</div>
            <button
              type="button"
              aria-label="Dismiss rate card status"
              onClick={() => setPricingRefreshNotice(null)}
              className="flex size-6 shrink-0 items-center justify-center rounded-md text-[#64748b] hover:bg-[#eff6ff] hover:text-[#1d4ed8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] dark:text-[#a1a1aa] dark:hover:bg-[#27272a] dark:hover:text-[#bfdbfe]"
            >
              <X className="size-4" />
            </button>
          </div>
        ) : null}
        <PositionPickerSheet
          area={pickerArea}
          currentRole={pickerPosition}
          open={Boolean(positionPickerTarget)}
          query={positionQuery}
          currency={activePriceBook.currency}
          roleLibrary={activeRoleLibrary}
          onQuery={setPositionQuery}
          onAdd={addRoleToArea}
          onOpenChange={(open) => {
            if (!open) {
              setPositionPickerTarget(null)
              setPositionQuery("")
            }
          }}
        />
        <EquipmentPickerSheet
          area={equipmentPickerArea}
          open={Boolean(equipmentPickerTarget)}
          catalog={equipmentCatalog.filter((item) => item.assetOwner === (equipmentPickerTarget?.assetOwner ?? "vendor"))}
          currency={activePriceBook.currency}
          assetOwner={equipmentPickerTarget?.assetOwner ?? "vendor"}
          customerName={activeCustomer.name}
          query={equipmentQuery}
          onQuery={setEquipmentQuery}
          onSelect={applyEquipmentRate}
          onOpenChange={(open) => {
            if (!open) {
              setEquipmentPickerTarget(null)
              setEquipmentQuery("")
            }
          }}
        />
      </div>

      <ClientEstimatePrintDocument
        customerName={activeCustomer.name}
        projectName={projectName}
        projectId={projectId}
        startDate={dateRange.startDate}
        endDate={dateRange.endDate}
        estimateProvidedFor={estimateProvidedFor}
        projectLocation={projectLocation}
        estimateNote={estimateNote}
        quotedBy={quotedBy}
        quoteCreated={quoteCreated}
        ukQuoteNumber={ukQuoteNumber}
        showDemoClientFields={showDemoClientEstimateFields}
        clientVendorId={clientVendorId}
        clientPoNumber={clientPoNumber}
        totals={totals}
        currency={activePriceBook.currency}
        market={market}
      />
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


function SelectorCard({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-[#e4e4e7] bg-white px-3 py-1.5">
      <div className="text-[8px] font-semibold uppercase tracking-[0.5px] text-[#a1a1aa]">{label}</div>
      <div className="text-[#18181b]">{children}</div>
    </div>
  )
}
