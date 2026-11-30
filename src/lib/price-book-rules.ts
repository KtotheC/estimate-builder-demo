import type { Currency, PlanningCode } from "@/lib/estimate-totals"
import { equipmentGroupForName, type EquipmentAssetOwner } from "@/lib/equipment-catalog"

/**
 * `price_book_versions.rules` is the jsonb bag on a rate-card version. It holds the
 * US-facing rules directly, and non-US markets as a nested overlay under `marketPricing`.
 *
 * The overlay lives here rather than in its own columns because a market card is a
 * complete alternate pricing (currency, planning rates, labor, equipment) of the same
 * version, and `admin_save_price_book_draft` already round-trips `rules` verbatim.
 * Read/written by the admin pricing page; consumed by the estimate engine through
 * `snapshotToEnginePriceBook`.
 */

export type MarketKey = "US" | "UK"

export type BasePriceBookRules = {
  currency: Currency
  planningRates: Record<PlanningCode, number>
  suppliesRate: number
  expenseTaxRate: number
  eventDiscountRate: number
  customerOwnedEquipmentEnabled: boolean
}

export type StoredRoleRate = {
  title: string
  category: string
  trRate: number
  osRate: number
  sortOrder: number
}

export type StoredEquipmentRate = {
  name: string
  category: string
  unitPrice: number
  sortOrder: number
  assetOwner: EquipmentAssetOwner
}

export type StoredMarketPricing = {
  rules: BasePriceBookRules
  roleRates: StoredRoleRate[]
  equipmentRates: StoredEquipmentRate[]
}

export type PriceBookRules = BasePriceBookRules & {
  marketPricing?: Partial<Record<MarketKey, StoredMarketPricing>>
}

const MARKET_KEYS: MarketKey[] = ["US", "UK"]

const US_PLANNING_DEFAULTS = { pre: 1000, pm: 900, inv: 850 }
const UK_PLANNING_DEFAULTS = { pre: 750, pm: 680, inv: 640 }

export function eventDiscountRateForToggle(enabled: boolean, currentRate: number) {
  return enabled ? Math.max(0, currentRate) : 0
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

function numberFromRecord(record: object, key: string, fallback: number) {
  const value = (record as Record<string, unknown>)[key]
  return typeof value === "number" && Number.isFinite(value) ? value : fallback
}

function text(value: unknown, fallback: string) {
  return typeof value === "string" && value.trim() ? value : fallback
}

function normalizeBaseRules(value: unknown, defaults: { currency: Currency; pre: number; pm: number; inv: number }): BasePriceBookRules {
  const rules = isRecord(value) ? value : {}
  const planningRates = isRecord(rules.planningRates) ? rules.planningRates : {}
  const inventoryRate = numberFromRecord(planningRates, "inv", defaults.inv)

  return {
    currency: rules.currency === "GBP" ? "GBP" : rules.currency === "USD" ? "USD" : defaults.currency,
    planningRates: {
      pre: numberFromRecord(planningRates, "pre", defaults.pre),
      pm: numberFromRecord(planningRates, "pm", defaults.pm),
      inv: inventoryRate,
      recon: numberFromRecord(planningRates, "recon", inventoryRate),
    },
    suppliesRate: numberFromRecord(rules, "suppliesRate", 0),
    expenseTaxRate: numberFromRecord(rules, "expenseTaxRate", 0.015),
    eventDiscountRate: Math.max(0, numberFromRecord(rules, "eventDiscountRate", 0)),
    customerOwnedEquipmentEnabled: rules.customerOwnedEquipmentEnabled === true,
  }
}

function normalizeStoredRoleRates(value: unknown): StoredRoleRate[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry, index) => {
    if (!isRecord(entry)) return []
    const title = text(entry.title, "")
    if (!title) return []
    const trRate = numberFromRecord(entry, "trRate", 0)
    return [{
      title,
      category: text(entry.category, "Onsite Day Rates"),
      trRate,
      // A card that only ever stored one rate prices both work codes from it.
      osRate: numberFromRecord(entry, "osRate", trRate),
      sortOrder: numberFromRecord(entry, "sortOrder", index),
    }]
  })
}

function normalizeStoredEquipmentRates(value: unknown): StoredEquipmentRate[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry, index) => {
    if (!isRecord(entry)) return []
    const name = text(entry.name, "")
    if (!name) return []
    return [{
      name,
      category: text(entry.category, equipmentGroupForName(name).label),
      unitPrice: numberFromRecord(entry, "unitPrice", 0),
      sortOrder: numberFromRecord(entry, "sortOrder", index),
      assetOwner: entry.assetOwner === "customer" || entry.assetOwner === "acme-events" ? "customer" : "vendor",
    }]
  })
}

function normalizeStoredMarketPricing(value: unknown, market: MarketKey): StoredMarketPricing | null {
  if (!isRecord(value)) return null
  const roleRates = normalizeStoredRoleRates(value.roleRates)
  const equipmentRates = normalizeStoredEquipmentRates(value.equipmentRates)
  // An overlay with no pricing of its own is not an overlay; let the caller derive one.
  if (!roleRates.length && !equipmentRates.length && !isRecord(value.rules)) return null

  const rules = normalizeBaseRules(value.rules, {
    currency: market === "UK" ? "GBP" : "USD",
    ...(market === "UK" ? UK_PLANNING_DEFAULTS : US_PLANNING_DEFAULTS),
  })

  return {
    rules: market === "UK" ? { ...rules, expenseTaxRate: 0 } : rules,
    roleRates,
    equipmentRates,
  }
}

export function normalizePriceBookRules(value: unknown): PriceBookRules {
  const rules = isRecord(value) ? value : {}
  const base = normalizeBaseRules(rules, { currency: "USD", ...US_PLANNING_DEFAULTS })

  const rawMarketPricing = isRecord(rules.marketPricing) ? rules.marketPricing : null
  if (!rawMarketPricing) return base

  const marketPricing: Partial<Record<MarketKey, StoredMarketPricing>> = {}
  for (const market of MARKET_KEYS) {
    const stored = normalizeStoredMarketPricing(rawMarketPricing[market], market)
    if (stored) marketPricing[market] = stored
  }

  return Object.keys(marketPricing).length ? { ...base, marketPricing } : base
}

/**
 * Strip the client-only fields (ids) before writing an overlay back to jsonb, so what we
 * store is stable and what we read back is exactly what we wrote.
 */
export function marketPricingForStorage(
  pricing: Partial<Record<MarketKey, { rules: BasePriceBookRules; roleRates: Array<StoredRoleRate & { id?: string }>; equipmentRates: Array<StoredEquipmentRate & { id?: string }> }>> | undefined
): Partial<Record<MarketKey, StoredMarketPricing>> | undefined {
  if (!pricing) return undefined

  const stored: Partial<Record<MarketKey, StoredMarketPricing>> = {}
  for (const market of MARKET_KEYS) {
    // The US card is the base rules; it is never an overlay of itself.
    if (market === "US") continue
    const entry = pricing[market]
    if (!entry) continue
    const rules = normalizeBaseRules(entry.rules, { currency: market === "UK" ? "GBP" : "USD", ...(market === "UK" ? UK_PLANNING_DEFAULTS : US_PLANNING_DEFAULTS) })
    stored[market] = {
      rules: market === "UK" ? { ...rules, expenseTaxRate: 0 } : rules,
      roleRates: normalizeStoredRoleRates(entry.roleRates),
      equipmentRates: normalizeStoredEquipmentRates(entry.equipmentRates),
    }
  }

  return Object.keys(stored).length ? stored : undefined
}
