export type WorkCode = "TR" | "OS"
export type PlanningCode = "pre" | "pm" | "inv" | "recon"
export type Currency = "USD" | "GBP"
export type MiscellaneousKey = "shipping" | "isp" | "supplies"
export type MiscellaneousAmounts = Record<MiscellaneousKey, number>

export type IspCircuitLine = {
  id: string
  supplier: string
  amount: number
}

export type Role = {
  id: string
  name: string
  category: string
  trRate?: number
  osRate?: number
  rate: number
  /** Optional estimate-only grouping label, such as Office, Breakouts, or ASL. */
  staffingLabel?: string
}

export type EquipmentLine = {
  id: string
  catalogItemId?: string
  name: string
  detail: string
  quantity?: number
  unitPrice?: number
  value: number
}

export type Area = {
  id: string
  name: string
  code: string
  open: boolean
  positions: Role[]
  planning: Record<PlanningCode, number>
  equipment: EquipmentLine[]
  customerEquipment: EquipmentLine[]
  miscellaneous: MiscellaneousAmounts
  ispCircuits?: IspCircuitLine[]
  expenseMiscFlat?: number
}

export type ExpenseRates = {
  transport: number
  meals: number
  lodging: number
  misc: number
}

export type ExpenseRateOverrides = Partial<ExpenseRates>

export type TaxRates = {
  labor: number
  equipment: number
  shipping: number
}

export type TaxModelVersion = 1 | 2 | 3 | 4

export type PriceBook = {
  id: string
  customerId: string
  label: string
  status: "active" | "draft" | "archived"
  currency: Currency
  planningRates: Record<PlanningCode, number>
  expenseTaxRate: number
  eventDiscountRate: number
  customerOwnedEquipmentEnabled: boolean
  marketPricing?: Partial<Record<"US" | "UK", {
    currency: Currency
    planningRates: Record<PlanningCode, number>
    expenseTaxRate: number
    eventDiscountRate: number
    customerOwnedEquipmentEnabled: boolean
  }>>
}

export type ExpenseBreakdown = {
  area: Area
  rates: ExpenseRates
  overrideKeys: Array<keyof ExpenseRates>
  techs: number
  days: number
  nights: number
  transport: number
  meals: number
  lodging: number
  miscPerTech: number
  miscFlat: number
  misc: number
  businessOccupationBase: number
  businessOccupationRate: number
  businessOccupation: number
  total: number
}

export type TaxBreakdown = {
  area: Area
  laborBase: number
  laborRate: number
  laborTax: number
  equipmentBase: number
  equipmentRate: number
  equipmentTax: number
  shippingBase: number
  shippingRate: number
  shippingTax: number
  total: number
}

export type MiscellaneousBreakdown = MiscellaneousAmounts & {
  area: Area
  total: number
}

export type EstimateAreaTotals = {
  area: Area
  areaId: string
  staffLabor: number
  projectMgmt: number
  inventory: number
  preEventConfig: number
  planningTotal: number
  preEventLabor: number
  onsiteSupport: number
  onsiteLabor: number
  postEventRecon: number
  laborTotal: number
  expense: ExpenseBreakdown
  equipment: number
  miscellaneous: MiscellaneousBreakdown
  miscellaneousTotal: number
  tax: TaxBreakdown
  vendorSubtotal: number
  vendorTotal: number
  shipping: number
  isp: number
  supplies: number
  businessOccupation: number
  eventDiscount: number
  discountedProjectTotal: number
  overallProjectTaxRate: number
  overallProjectTax: number
  eventTotal: number
}

export type EstimateTotals = {
  areas: EstimateAreaTotals[]
  expenseBreakdown: ExpenseBreakdown[]
  taxBreakdown: TaxBreakdown[]
  taxesEnabled: boolean
  labor: number
  planning: number
  postEventRecon: number
  expenses: number
  equipment: number
  shipping: number
  isp: number
  businessOccupation: number
  tax: number
  taxModelVersion: TaxModelVersion
  shippingTaxRate: number
  shippingTax: number
  vendorSubtotal: number
  vendorTotal: number
  miscellaneousBreakdown: MiscellaneousBreakdown[]
  miscellaneousTotal: number
  supplies: number
  eventDiscountRate: number
  eventDiscount: number
  discountedProjectTotal: number
  overallProjectTaxRate: number
  overallProjectTax: number
  eventTotal: number
  expenseOverrideCount: number
  expenseOverrideAreaCount: number
}

export const DEFAULT_EXPENSE_RATES: ExpenseRates = {
  transport: 700,
  meals: 65,
  lodging: 180,
  misc: 0,
}

export const DEFAULT_TAX_RATES: TaxRates = { labor: 0, equipment: 0, shipping: 0 }
export const VENDOR_SHIPPING_TAX_LABEL = "Shipping Tax (CA Only)"
export const B_AND_O_EXPENSE_TAX_RATE = 0.015
export const DEFAULT_MISCELLANEOUS_AMOUNTS: MiscellaneousAmounts = { shipping: 0, isp: 0, supplies: 0 }

// Column order for the planning grid and the read-only viewer only — money never reads this
// order (each phase is priced by explicit code, and preEventPlanningCodes is an order-independent
// sum). the reviewer's order, 2026-07-28: project management leads, then pre-event.
export const manualPlanningCodes: PlanningCode[] = ["pm", "pre", "inv", "recon"]
export const expenseRateKeys = ["transport", "meals", "lodging", "misc"] as const
export const miscellaneousKeys = ["shipping", "isp", "supplies"] as const
const preEventPlanningCodes = ["pre", "pm", "inv"] as const

export function normalizeDraftTaxModel({
  areas,
  taxRatesByArea,
  taxModelVersion,
  snapshotLocked,
  laborTaxRate,
  equipmentTaxRate,
  shippingTaxRate,
  overallProjectTaxRate,
}: {
  areas: Area[]
  taxRatesByArea: Record<string, TaxRates>
  taxModelVersion: unknown
  snapshotLocked: boolean
  laborTaxRate: unknown
  equipmentTaxRate: unknown
  shippingTaxRate: unknown
  overallProjectTaxRate: unknown
}) {
  const storedVersion: TaxModelVersion = taxModelVersion === 4
    ? 4
    : taxModelVersion === 3
      ? 3
      : taxModelVersion === 2
        ? 2
        : 1
  const firstLaborRate = firstNonZeroAreaTaxRate(areas, taxRatesByArea, "labor")
  const firstEquipmentRate = firstNonZeroAreaTaxRate(areas, taxRatesByArea, "equipment")
  const firstShippingRate = firstNonZeroAreaTaxRate(areas, taxRatesByArea, "shipping")
  const storedShippingRate = optionalTaxRate(shippingTaxRate)
  const usesGlobalShippingTax = !snapshotLocked || storedVersion >= 4
  const bulkLaborRate = storedVersion >= 3
    ? optionalTaxRate(laborTaxRate) ?? firstLaborRate
    : firstLaborRate
  const bulkEquipmentRate = storedVersion >= 3
    ? optionalTaxRate(equipmentTaxRate) ?? firstEquipmentRate
    : firstEquipmentRate
  const bulkShippingRate = storedVersion >= 4
    ? storedShippingRate ?? firstShippingRate
    : storedShippingRate && storedShippingRate > 0
      ? storedShippingRate
      : firstShippingRate
  const normalizedAreaRates = snapshotLocked
    ? taxRatesByArea
    : Object.fromEntries(areas.map((area) => {
        const storedRates = taxRatesByArea[area.id]
        const fallbackRates = storedVersion >= 3
          ? { labor: bulkLaborRate, equipment: bulkEquipmentRate, shipping: usesGlobalShippingTax ? 0 : bulkShippingRate }
          : DEFAULT_TAX_RATES
        const normalized = normalizedTaxRates(storedRates ?? fallbackRates)
        return [area.id, usesGlobalShippingTax ? { ...normalized, shipping: 0 } : normalized]
      }))

  return {
    taxModelVersion: snapshotLocked ? storedVersion : 4 as TaxModelVersion,
    taxRatesArea: normalizedAreaRates,
    laborTaxRate: bulkLaborRate,
    equipmentTaxRate: bulkEquipmentRate,
    shippingTaxRate: bulkShippingRate,
    overallProjectTaxRate: clampTaxRate(overallProjectTaxRate),
  }
}

export function applyTaxRateToAreas(
  areas: Area[],
  ratesByArea: Record<string, TaxRates>,
  key: keyof TaxRates,
  value: unknown
) {
  const rate = clampTaxRate(value)
  return Object.fromEntries(areas.map((area) => [
    area.id,
    { ...normalizedTaxRates(ratesByArea[area.id] ?? DEFAULT_TAX_RATES), [key]: rate },
  ]))
}

export function firstNonZeroAreaTaxRate(
  areas: Area[],
  ratesByArea: Record<string, TaxRates>,
  key: keyof TaxRates
) {
  for (const area of areas) {
    const rate = clampTaxRate(ratesByArea[area.id]?.[key])
    if (rate > 0) return rate
  }
  return 0
}

export function roundCurrency(value: number) {
  return Math.round(value * 100) / 100
}

export function codeKey(row: number, day: number) {
  return `${row}_${day}`
}

export function normalizeExpenseRates(value: unknown, fallback: ExpenseRates = DEFAULT_EXPENSE_RATES): ExpenseRates {
  if (!value || typeof value !== "object") return { ...fallback }
  const maybeRates = value as Partial<ExpenseRates>
  return {
    transport: safeNumber(maybeRates.transport, fallback.transport),
    meals: safeNumber(maybeRates.meals, fallback.meals),
    lodging: safeNumber(maybeRates.lodging, fallback.lodging),
    misc: safeNumber(maybeRates.misc, fallback.misc),
  }
}

export function normalizeExpenseOverridesByArea(value: unknown, baseRates: ExpenseRates) {
  if (!value || typeof value !== "object") return {}
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).flatMap(([areaId, rawRates]) => {
      if (!rawRates || typeof rawRates !== "object") return []
      const rates = rawRates as Partial<ExpenseRates>
      const overrides: ExpenseRateOverrides = {}
      for (const key of expenseRateKeys) {
        const parsed = safeOptionalNumber(rates[key])
        if (parsed !== null && parsed !== baseRates[key]) overrides[key] = parsed
      }
      return Object.keys(overrides).length ? [[areaId, overrides]] : []
    })
  )
}

export function expenseRatesForArea(baseRates: ExpenseRates, overrides?: ExpenseRateOverrides): ExpenseRates {
  return {
    transport: overrides?.transport ?? baseRates.transport,
    meals: overrides?.meals ?? baseRates.meals,
    lodging: overrides?.lodging ?? baseRates.lodging,
    misc: overrides?.misc ?? baseRates.misc,
  }
}

export function countExpenseOverrides(overridesByArea: Record<string, ExpenseRateOverrides>) {
  return Object.values(overridesByArea).reduce((sum, overrides) => sum + Object.keys(overrides).length, 0)
}

export function roleTotal(area: Area, areaCodes: Record<string, WorkCode>, rowIndex: number, dayCount: number) {
  const role = area.positions[rowIndex]
  if (!role) return 0
  let total = 0
  for (let day = 0; day < dayCount; day += 1) {
    const code = areaCodes[codeKey(rowIndex, day)]
    if (code) total += roleRateForCode(role, code)
  }
  return roundCurrency(total)
}

export function areaLabor(area: Area, areaCodes: Record<string, WorkCode>, dayCount: number) {
  return area.positions.reduce((sum, _, rowIndex) => sum + roleTotal(area, areaCodes, rowIndex, dayCount), 0)
}

export function areaLaborByCodes(area: Area, areaCodes: Record<string, WorkCode>, dayCount: number, workCodes: WorkCode[]) {
  return area.positions.reduce((sum, role, rowIndex) => {
    let total = 0
    for (let day = 0; day < dayCount; day += 1) {
      const code = areaCodes[codeKey(rowIndex, day)]
      if (code && workCodes.includes(code)) total += roleRateForCode(role, code)
    }
    return sum + total
  }, 0)
}

export function roleRateForCode(role: Role, code: WorkCode) {
  const codeRate = code === "TR" ? role.trRate : role.osRate
  return safeNumber(codeRate, role.rate)
}

export function roleDefaultRate(role: Role) {
  return safeNumber(role.osRate, role.rate)
}

export function techDays(area: Area, areaCodes: Record<string, WorkCode>, dayCount: number) {
  let days = 0
  for (let rowIndex = 0; rowIndex < area.positions.length; rowIndex += 1) {
    for (let day = 0; day < dayCount; day += 1) {
      if (areaCodes[codeKey(rowIndex, day)]) days += 1
    }
  }
  return days
}

export function lodgingNights(area: Area, areaCodes: Record<string, WorkCode>, dayCount: number) {
  return area.positions.reduce((sum, _, rowIndex) => {
    let firstDay: number | null = null
    let lastDay: number | null = null
    for (let day = 0; day < dayCount; day += 1) {
      if (!areaCodes[codeKey(rowIndex, day)]) continue
      firstDay ??= day
      lastDay = day
    }
    if (firstDay === null || lastDay === null) return sum
    return sum + Math.max(1, lastDay - firstDay)
  }, 0)
}

export function techCount(area: Area, areaCodes: Record<string, WorkCode>, dayCount: number) {
  return area.positions.filter((_, rowIndex) => {
    for (let day = 0; day < dayCount; day += 1) {
      if (areaCodes[codeKey(rowIndex, day)]) return true
    }
    return false
  }).length
}

export function planningTotal(area: Area, priceBook: PriceBook) {
  return preEventPlanningCodes.reduce(
    (sum, code) => sum + area.planning[code] * priceBook.planningRates[code],
    0
  )
}

export function planningPhaseTotal(area: Area, priceBook: PriceBook, planningCodes: PlanningCode[]) {
  return planningCodes.reduce((sum, code) => sum + area.planning[code] * priceBook.planningRates[code], 0)
}

export function equipmentTotal(area: Area) {
  return area.equipment.reduce((sum, item) => sum + item.value, 0)
}

export function normalizeMiscellaneousAmounts(value: unknown): MiscellaneousAmounts {
  if (!value || typeof value !== "object") return { ...DEFAULT_MISCELLANEOUS_AMOUNTS }
  const amounts = value as Partial<MiscellaneousAmounts>
  return {
    shipping: safeNumber(amounts.shipping, DEFAULT_MISCELLANEOUS_AMOUNTS.shipping),
    isp: safeNumber(amounts.isp, DEFAULT_MISCELLANEOUS_AMOUNTS.isp),
    supplies: safeNumber(amounts.supplies, DEFAULT_MISCELLANEOUS_AMOUNTS.supplies),
  }
}

export function normalizeIspCircuits(value: unknown, legacyAmount = 0): IspCircuitLine[] {
  if (Array.isArray(value)) {
    const seenIds = new Set<string>()
    const circuits = value.flatMap((entry, index) => {
      if (!entry || typeof entry !== "object") return []
      const candidate = entry as Partial<IspCircuitLine>
      const baseId = typeof candidate.id === "string" && candidate.id.trim()
        ? candidate.id.trim().slice(0, 100)
        : `isp-circuit-${index + 1}`
      let id = baseId
      let suffix = 2
      while (seenIds.has(id)) {
        id = `${baseId}-${suffix}`
        suffix += 1
      }
      seenIds.add(id)
      return [{
        id,
        supplier: typeof candidate.supplier === "string" ? candidate.supplier.slice(0, 120) : "",
        amount: Math.max(0, safeNumber(candidate.amount, 0)),
      }]
    })
    if (circuits.length) return circuits
  }

  const amount = Math.max(0, safeNumber(legacyAmount, 0))
  return amount > 0 ? [{ id: "legacy-isp-circuit", supplier: "", amount }] : []
}

export function ispCircuitTotal(area: Area) {
  const legacyAmount = normalizeMiscellaneousAmounts(area.miscellaneous).isp
  return normalizeIspCircuits(area.ispCircuits, legacyAmount).reduce((sum, circuit) => sum + circuit.amount, 0)
}

export function ispSupplierTotals(areas: Area[]) {
  const totals = new Map<string, { supplier: string; amount: number }>()
  for (const area of areas) {
    const legacyAmount = normalizeMiscellaneousAmounts(area.miscellaneous).isp
    for (const circuit of normalizeIspCircuits(area.ispCircuits, legacyAmount)) {
      if (Math.abs(circuit.amount) < 0.005) continue
      const supplier = circuit.supplier.trim()
      const key = supplier.toLocaleLowerCase() || "__unspecified__"
      const current = totals.get(key)
      totals.set(key, {
        supplier: current?.supplier || supplier,
        amount: roundCurrency((current?.amount ?? 0) + circuit.amount),
      })
    }
  }
  return [...totals.values()]
}

export function buildMiscellaneousBreakdown(area: Area): MiscellaneousBreakdown {
  const amounts = normalizeMiscellaneousAmounts(area.miscellaneous)
  const isp = ispCircuitTotal(area)
  return {
    area,
    ...amounts,
    isp,
    total: amounts.shipping + isp + amounts.supplies,
  }
}

export function buildEstimateTotals({
  areas,
  codes,
  dayCount,
  priceBook,
  expenseBaseRates,
  expenseOverridesByArea,
  taxRatesByArea,
  taxModelVersion = 1,
  laborTaxRate = 0,
  equipmentTaxRate = 0,
  shippingTaxRate = 0,
  overallProjectTaxRate = 0,
  taxesEnabled = true,
}: {
  areas: Area[]
  codes: Record<string, Record<string, WorkCode>>
  dayCount: number
  priceBook: PriceBook
  expenseBaseRates: ExpenseRates
  expenseOverridesByArea: Record<string, ExpenseRateOverrides>
  taxRatesByArea: Record<string, TaxRates>
  taxModelVersion?: TaxModelVersion
  laborTaxRate?: number
  equipmentTaxRate?: number
  shippingTaxRate?: number
  overallProjectTaxRate?: number
  taxesEnabled?: boolean
}): EstimateTotals {
  const eventDiscountRate = Math.max(0, safeNumber(priceBook.eventDiscountRate, 0))
  const legacyGlobalTaxRates = {
    labor: taxesEnabled ? clampTaxRate(laborTaxRate) : 0,
    equipment: taxesEnabled ? clampTaxRate(equipmentTaxRate) : 0,
    shipping: taxesEnabled ? clampTaxRate(shippingTaxRate) : 0,
  }
  const globalShippingTaxRate = taxesEnabled ? clampTaxRate(shippingTaxRate) : 0
  const usesGlobalShippingTax = taxModelVersion >= 4
  const globalOverallProjectTaxRate = taxesEnabled ? clampTaxRate(overallProjectTaxRate) : 0
  const areaTotals = areas.map((area) => {
    const areaCodes = codes[area.id] ?? {}
    const overrides = expenseOverridesByArea[area.id] ?? {}
    const expenseRates = expenseRatesForArea(expenseBaseRates, overrides)
    const staffLabor = areaLabor(area, areaCodes, dayCount)
    const projectMgmt = planningPhaseTotal(area, priceBook, ["pm"])
    const inventory = planningPhaseTotal(area, priceBook, ["inv"])
    const preEventConfig = planningPhaseTotal(area, priceBook, ["pre"])
    const planning = projectMgmt + inventory + preEventConfig
    const preEventLabor = planning
    const onsiteSupport = areaLaborByCodes(area, areaCodes, dayCount, ["TR", "OS"])
    const onsiteLabor = staffLabor
    const equipment = equipmentTotal(area)
    const miscellaneous = buildMiscellaneousBreakdown(area)
    const expense = buildExpenseBreakdown(
      area,
      areaCodes,
      dayCount,
      expenseRates,
      Object.keys(overrides) as Array<keyof ExpenseRates>,
      taxesEnabled ? priceBook.expenseTaxRate : 0,
      miscellaneous.isp
    )
    const postEventRecon = planningPhaseTotal(area, priceBook, ["recon"])
    const laborTotal = preEventLabor + onsiteLabor + postEventRecon
    const travelLabor = areaLaborByCodes(area, areaCodes, dayCount, ["TR"])
    const taxableLabor = taxModelVersion >= 2 ? roundCurrency(laborTotal - travelLabor) : laborTotal
    const taxRates = taxesEnabled
      ? normalizedTaxRates(
          taxRatesByArea[area.id] ?? (taxModelVersion >= 3 ? legacyGlobalTaxRates : DEFAULT_TAX_RATES)
        )
      : DEFAULT_TAX_RATES
    const tax = buildTaxBreakdown(
      area,
      taxableLabor,
      equipment,
      miscellaneous.shipping,
      usesGlobalShippingTax ? { ...taxRates, shipping: 0 } : taxRates
    )
    const vendorSubtotal = laborTotal + expense.total + equipment
    const vendorTotal = roundCurrency(vendorSubtotal + tax.total)
    const miscellaneousTotal = roundCurrency(miscellaneous.total)
    const grossEventTotal = roundCurrency(vendorTotal + miscellaneousTotal)
    const eventDiscountBase = roundCurrency(grossEventTotal - expense.total)
    const eventDiscount = roundCurrency(eventDiscountRate * eventDiscountBase)
    const discountedProjectTotal = roundCurrency(grossEventTotal - eventDiscount)
    const eventTotal = discountedProjectTotal

    return {
      area,
      areaId: area.id,
      staffLabor,
      projectMgmt,
      inventory,
      preEventConfig,
      planningTotal: planning,
      preEventLabor,
      onsiteSupport,
      onsiteLabor,
      postEventRecon,
      laborTotal,
      expense,
      equipment,
      miscellaneous,
      miscellaneousTotal,
      tax,
      vendorSubtotal,
      vendorTotal,
      shipping: miscellaneous.shipping,
      isp: miscellaneous.isp,
      supplies: miscellaneous.supplies,
      businessOccupation: expense.businessOccupation,
      eventDiscount,
      discountedProjectTotal,
      overallProjectTaxRate: globalOverallProjectTaxRate,
      overallProjectTax: 0,
      eventTotal,
    }
  })

  const expenseBreakdown = areaTotals.map((area) => area.expense)
  const taxBreakdown = areaTotals.map((area) => area.tax)
  const miscellaneousBreakdown = areaTotals.map((area) => area.miscellaneous)
  const labor = areaTotals.reduce((sum, area) => sum + area.staffLabor, 0)
  const planning = areaTotals.reduce((sum, area) => sum + area.planningTotal, 0)
  const postEventRecon = areaTotals.reduce((sum, area) => sum + area.postEventRecon, 0)
  const expenses = areaTotals.reduce((sum, area) => sum + area.expense.total, 0)
  const equipment = areaTotals.reduce((sum, area) => sum + area.equipment, 0)
  const shipping = roundCurrency(areaTotals.reduce((sum, area) => sum + area.shipping, 0))
  const isp = roundCurrency(areaTotals.reduce((sum, area) => sum + area.isp, 0))
  const supplies = roundCurrency(areaTotals.reduce((sum, area) => sum + area.supplies, 0))
  const businessOccupation = roundCurrency(areaTotals.reduce((sum, area) => sum + area.businessOccupation, 0))
  const miscellaneousTotal = roundCurrency(shipping + isp + supplies)
  const areaTax = roundCurrency(areaTotals.reduce((sum, area) => sum + area.tax.total, 0))
  const shippingTax = usesGlobalShippingTax
    ? roundCurrency(shipping * (globalShippingTaxRate / 100))
    : roundCurrency(areaTotals.reduce((sum, area) => sum + area.tax.shippingTax, 0))
  const tax = roundCurrency(areaTax + (usesGlobalShippingTax ? shippingTax : 0))
  const vendorSubtotal = areaTotals.reduce((sum, area) => sum + area.vendorSubtotal, 0)
  const vendorTotal = roundCurrency(labor + planning + postEventRecon + expenses + equipment + tax)
  const areaEventDiscount = roundCurrency(areaTotals.reduce((sum, area) => sum + area.eventDiscount, 0))
  const shippingTaxDiscount = usesGlobalShippingTax
    ? roundCurrency(eventDiscountRate * shippingTax)
    : 0
  const eventDiscount = roundCurrency(areaEventDiscount + shippingTaxDiscount)
  const discountedProjectTotal = roundCurrency(vendorTotal + miscellaneousTotal - eventDiscount)
  const overallProjectTax = taxModelVersion >= 3
    ? roundCurrency(discountedProjectTotal * (globalOverallProjectTaxRate / 100))
    : 0
  const eventTotal = roundCurrency(discountedProjectTotal + overallProjectTax)
  const expenseOverrideCount = countExpenseOverrides(expenseOverridesByArea)
  const expenseOverrideAreaCount = Object.values(expenseOverridesByArea).filter((overrides) => Object.keys(overrides).length > 0).length

  return {
    areas: areaTotals,
    expenseBreakdown,
    taxBreakdown,
    miscellaneousBreakdown,
    taxesEnabled,
    labor,
    planning,
    postEventRecon,
    expenses,
    equipment,
    shipping,
    isp,
    businessOccupation,
    tax,
    taxModelVersion,
    shippingTaxRate: usesGlobalShippingTax ? globalShippingTaxRate : firstNonZeroTaxBreakdownRate(taxBreakdown, "shippingRate"),
    shippingTax,
    vendorSubtotal,
    vendorTotal,
    miscellaneousTotal,
    supplies,
    eventDiscountRate,
    eventDiscount,
    discountedProjectTotal,
    overallProjectTaxRate: globalOverallProjectTaxRate,
    overallProjectTax,
    eventTotal,
    expenseOverrideCount,
    expenseOverrideAreaCount,
  }
}

export function auditEstimateTotals(totals: EstimateTotals) {
  const warnings: string[] = []
  const usesGlobalShippingTax = totals.taxModelVersion >= 4
  const areaVendorTotal = roundCurrency(totals.areas.reduce((sum, area) => sum + area.vendorTotal, 0))
  const areaDiscountedProjectTotal = roundCurrency(totals.areas.reduce((sum, area) => sum + area.eventTotal, 0))
  const expectedVendorTotal = roundCurrency(totals.labor + totals.planning + totals.postEventRecon + totals.expenses + totals.equipment + totals.tax)
  const expectedMiscellaneousTotal = roundCurrency(totals.shipping + totals.isp + totals.supplies)
  const expectedShippingTax = usesGlobalShippingTax
    ? roundCurrency(totals.shipping * (totals.shippingTaxRate / 100))
    : roundCurrency(totals.taxBreakdown.reduce((sum, area) => sum + area.shippingTax, 0))
  const areaEventDiscount = roundCurrency(totals.areas.reduce((sum, area) => sum + area.eventDiscount, 0))
  const shippingTaxDiscount = usesGlobalShippingTax
    ? roundCurrency(totals.eventDiscountRate * totals.shippingTax)
    : 0
  const expectedDiscountedProjectTotal = roundCurrency(totals.vendorTotal + totals.miscellaneousTotal - totals.eventDiscount)
  const expectedOverallProjectTax = roundCurrency(totals.discountedProjectTotal * (totals.overallProjectTaxRate / 100))
  const expectedEventTotal = roundCurrency(totals.discountedProjectTotal + totals.overallProjectTax)

  if (!sameMoney(totals.vendorTotal, expectedVendorTotal)) {
    warnings.push("Vendor total does not match labor, expenses, equipment, and tax rollup.")
  }
  if (!sameMoney(totals.vendorTotal, roundCurrency(areaVendorTotal + (usesGlobalShippingTax ? totals.shippingTax : 0)))) {
    warnings.push("Vendor total does not match summed area/city totals.")
  }
  if (!sameMoney(totals.miscellaneousTotal, expectedMiscellaneousTotal)) {
    warnings.push("Miscellaneous total does not match shipping, supplies, and ISP rollup.")
  }
  if (!sameMoney(totals.shippingTax, expectedShippingTax)) {
    warnings.push(usesGlobalShippingTax
      ? "Shipping tax does not match total Shipping and the estimate tax rate."
      : "Shipping tax does not match summed area/city shipping taxes.")
  }
  if (!sameMoney(totals.eventDiscount, roundCurrency(areaEventDiscount + shippingTaxDiscount))) {
    warnings.push("Event discount does not match summed area/city discounts.")
  }
  const expectedAreaDiscountedProjectTotal = roundCurrency(
    areaDiscountedProjectTotal + (usesGlobalShippingTax ? totals.shippingTax - shippingTaxDiscount : 0)
  )
  if (!sameMoney(totals.discountedProjectTotal, expectedAreaDiscountedProjectTotal)) {
    warnings.push("Discounted project total does not match summed area/city totals.")
  }
  if (!sameMoney(totals.discountedProjectTotal, expectedDiscountedProjectTotal)) {
    warnings.push("Discounted project total does not match Vendor total plus miscellaneous less discount.")
  }
  if (!sameMoney(totals.overallProjectTax, expectedOverallProjectTax)) {
    warnings.push("Overall project tax does not match the discounted project total and rate.")
  }
  if (!sameMoney(totals.eventTotal, expectedEventTotal)) {
    warnings.push("Event total does not match the discounted project total plus overall project tax.")
  }

  for (const area of totals.areas) {
    const expense = area.expense
    const expectedBusinessOccupationBase = roundCurrency(
      expense.transport + expense.meals + expense.lodging + expense.miscPerTech + area.isp
    )
    const expectedBusinessOccupation = roundCurrency(
      expectedBusinessOccupationBase * expense.businessOccupationRate
    )
    const expectedMiscellaneous = roundCurrency(
      expense.miscPerTech + expense.businessOccupation + expense.miscFlat
    )

    if (!sameMoney(expense.businessOccupationBase, expectedBusinessOccupationBase)) {
      warnings.push(`${area.area.name} B&O base does not match expenses plus ISP circuits.`)
    }
    if (!sameMoney(expense.businessOccupation, expectedBusinessOccupation)) {
      warnings.push(`${area.area.name} B&O tax does not match its audited base and rate.`)
    }
    if (!sameMoney(expense.misc, expectedMiscellaneous)) {
      warnings.push(`${area.area.name} miscellaneous does not match per-tech, B&O, and flat amounts.`)
    }
    if (!usesGlobalShippingTax) {
      if (!sameMoney(area.tax.shippingBase, area.shipping)) {
        warnings.push(`${area.area.name} Shipping tax base does not match Shipping.`)
      }
      if (!sameMoney(area.tax.shippingTax, roundCurrency(area.shipping * (area.tax.shippingRate / 100)))) {
        warnings.push(`${area.area.name} Shipping tax does not match its audited base and rate.`)
      }
    }
  }

  return warnings
}

export function eventDiscountLabel(customerName: string | null | undefined, rate: number) {
  const percent = Math.max(0, rate) * 100
  const formatted = Number.isInteger(percent) ? String(percent) : percent.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")
  const customerLabel = customerName?.trim() || "Customer"
  return `${customerLabel} Discount (${formatted}%)`
}

export function overallProjectTaxLabel(rate: number) {
  const percent = clampTaxRate(rate)
  const formatted = Number.isInteger(percent) ? String(percent) : percent.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")
  return `Overall Project Tax (WA Only - ${formatted}%)`
}

export function shippingTaxLabel(rate: number) {
  const percent = clampTaxRate(rate)
  const formatted = Number.isInteger(percent) ? String(percent) : percent.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")
  return `Shipping Tax (${formatted}%)`
}

function buildExpenseBreakdown(
  area: Area,
  areaCodes: Record<string, WorkCode>,
  dayCount: number,
  rates: ExpenseRates,
  overrideKeys: Array<keyof ExpenseRates>,
  expenseTaxRate: number,
  isp: number
): ExpenseBreakdown {
  const techs = techCount(area, areaCodes, dayCount)
  const days = techDays(area, areaCodes, dayCount)
  const nights = lodgingNights(area, areaCodes, dayCount)
  const transport = rates.transport * techs
  const meals = rates.meals * days
  const lodging = rates.lodging * nights
  const miscPerTech = rates.misc * techs
  const miscFlat = Math.max(0, safeNumber(area.expenseMiscFlat, 0))
  const baseTotal = transport + meals + lodging + miscPerTech
  const businessOccupationRate = Math.max(0, safeNumber(expenseTaxRate, B_AND_O_EXPENSE_TAX_RATE))
  const businessOccupationBase = roundCurrency(baseTotal + isp)
  // B&O includes ISP but excludes the PM-entered flat miscellaneous amount.
  const businessOccupation = roundCurrency(businessOccupationBase * businessOccupationRate)
  const misc = roundCurrency(miscPerTech + businessOccupation + miscFlat)
  return {
    area,
    rates,
    overrideKeys,
    techs,
    days,
    nights,
    transport,
    meals,
    lodging,
    miscPerTech,
    miscFlat,
    misc,
    businessOccupationBase,
    businessOccupationRate,
    businessOccupation,
    total: roundCurrency(baseTotal + businessOccupation + miscFlat),
  }
}

function buildTaxBreakdown(
  area: Area,
  laborBase: number,
  equipmentBase: number,
  shippingBase: number,
  rates: TaxRates
): TaxBreakdown {
  const laborTax = roundCurrency(laborBase * (rates.labor / 100))
  const equipmentTax = roundCurrency(equipmentBase * (rates.equipment / 100))
  const shippingTax = roundCurrency(shippingBase * (rates.shipping / 100))
  return {
    area,
    laborBase,
    laborRate: rates.labor,
    laborTax,
    equipmentBase,
    equipmentRate: rates.equipment,
    equipmentTax,
    shippingBase,
    shippingRate: rates.shipping,
    shippingTax,
    total: roundCurrency(laborTax + equipmentTax + shippingTax),
  }
}

function safeNumber(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback
}

function safeOptionalNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

function clampTaxRate(value: unknown) {
  return Math.min(100, Math.max(0, safeNumber(value, 0)))
}

function optionalTaxRate(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? clampTaxRate(value) : null
}

function firstNonZeroTaxBreakdownRate(
  breakdown: TaxBreakdown[],
  key: "laborRate" | "equipmentRate" | "shippingRate"
) {
  return breakdown.find((item) => item[key] > 0)?.[key] ?? 0
}

function normalizedTaxRates(value: TaxRates) {
  return {
    labor: clampTaxRate(value.labor),
    equipment: clampTaxRate(value.equipment),
    shipping: clampTaxRate(value.shipping),
  }
}

function sameMoney(left: number, right: number) {
  return Math.abs(roundCurrency(left) - roundCurrency(right)) < 0.005
}
