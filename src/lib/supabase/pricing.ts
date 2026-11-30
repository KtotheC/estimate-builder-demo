import type { SupabaseClient } from "@supabase/supabase-js"

import { normalizePriceBookRules, type PriceBookRules } from "@/lib/price-book-rules"

import {
  DEFAULT_EXPENSE_RATES,
  DEFAULT_TAX_RATES,
  type EquipmentLine,
  type ExpenseRates,
  type PriceBook,
  type Role,
  type TaxRates,
} from "@/lib/estimate-totals"
import { equipmentGroupForName, type EquipmentRateOption } from "@/lib/equipment-catalog"
import type { Database, Json, PriceBookStatus } from "@/lib/supabase/types"

type Supabase = SupabaseClient<Database>

export type ActivePriceBookSummary = {
  customerId: string
  customerName: string
  priceBookId: string
  priceBookName: string
  versionId: string
  versionNumber: number
  status: PriceBookStatus
}

export type SupabasePricingSnapshot = {
  capturedAt: string
  customer: {
    id: string
    name: string
  }
  priceBook: {
    id: string
    name: string
  }
  version: {
    id: string
    versionNumber: number
    status: PriceBookStatus
    effectiveDate: string | null
    rules: PriceBookRules
  }
  roleRates: RoleRateRow[]
  equipmentRates: EquipmentRateRow[]
  expensePolicies: ExpensePolicyRow[]
  taxPolicy: TaxPolicyRow | null
}


type ActiveVersionRow = {
  id: string
  version_number: number
  status: PriceBookStatus
  price_books: {
    id: string
    name: string
    customer_id: string
    customers: {
      id: string
      name: string
    }
  }
}

type VersionRow = {
  id: string
  version_number: number
  status: PriceBookStatus
  effective_date: string | null
  rules: Json
  price_books: {
    id: string
    name: string
    customers: {
      id: string
      name: string
    }
  }
}

type RoleRateRow = {
  id: string
  title: string
  category: string
  tr_rate: number
  os_rate: number
  sort_order: number
}

type EquipmentRateRow = {
  id: string
  name: string
  category: string
  unit_price: number
  sort_order: number
  asset_owner: "vendor" | "customer"
}

type ExpensePolicyRow = {
  id: string
  name: string
  basis: string
  rate: number
  sort_order: number
}

type TaxPolicyRow = {
  id: string
  location_label: string | null
  bo_rate: number
  bo_labor: boolean
  bo_logistics: boolean
  bo_equipment: boolean
  bo_shipping: boolean
  equipment_tax_rate: number
}

export async function listActivePriceBooks(client: Supabase): Promise<ActivePriceBookSummary[]> {
  const { data, error } = await client
    .from("price_book_versions")
    .select(`
      id,
      version_number,
      status,
      price_books!inner (
        id,
        name,
        customer_id,
        customers!inner (
          id,
          name
        )
      )
    `)
    .eq("status", "active")
    .order("version_number", { ascending: false })

  if (error) throw error

  return ((data ?? []) as unknown as ActiveVersionRow[]).map((row) => ({
    customerId: row.price_books.customers.id,
    customerName: row.price_books.customers.name,
    priceBookId: row.price_books.id,
    priceBookName: row.price_books.name,
    versionId: row.id,
    versionNumber: row.version_number,
    status: row.status,
  }))
}

export async function loadPricingSnapshot(client: Supabase, priceBookVersionId: string): Promise<SupabasePricingSnapshot> {
  const [versionResult, roleRatesResult, equipmentRatesResult, expensePoliciesResult, taxPoliciesResult] = await Promise.all([
    client
      .from("price_book_versions")
      .select(`
        id,
        version_number,
        status,
        effective_date,
        rules,
        price_books!inner (
          id,
          name,
          customers!inner (
            id,
            name
          )
        )
      `)
      .eq("id", priceBookVersionId)
      .single(),
    client
      .from("role_rates")
      .select("id,title,category,tr_rate,os_rate,sort_order")
      .eq("price_book_version_id", priceBookVersionId)
      .order("sort_order", { ascending: true }),
    client
      .from("equipment_rates")
      .select("id,name,category,unit_price,sort_order,asset_owner")
      .eq("price_book_version_id", priceBookVersionId)
      .order("sort_order", { ascending: true }),
    client
      .from("expense_policies")
      .select("id,name,basis,rate,sort_order")
      .eq("price_book_version_id", priceBookVersionId)
      .order("sort_order", { ascending: true }),
    client
      .from("tax_policies")
      .select("id,location_label,bo_rate,bo_labor,bo_logistics,bo_equipment,bo_shipping,equipment_tax_rate")
      .eq("price_book_version_id", priceBookVersionId)
      .maybeSingle(),
  ])

  if (versionResult.error) throw versionResult.error
  if (roleRatesResult.error) throw roleRatesResult.error
  if (equipmentRatesResult.error) throw equipmentRatesResult.error
  if (expensePoliciesResult.error) throw expensePoliciesResult.error
  if (taxPoliciesResult.error) throw taxPoliciesResult.error

  const version = versionResult.data as unknown as VersionRow

  return {
    capturedAt: new Date().toISOString(),
    customer: {
      id: version.price_books.customers.id,
      name: version.price_books.customers.name,
    },
    priceBook: {
      id: version.price_books.id,
      name: version.price_books.name,
    },
    version: {
      id: version.id,
      versionNumber: version.version_number,
      status: version.status,
      effectiveDate: version.effective_date,
      rules: normalizePriceBookRules(version.rules),
    },
    roleRates: (roleRatesResult.data ?? []) as RoleRateRow[],
    equipmentRates: (equipmentRatesResult.data ?? []) as EquipmentRateRow[],
    expensePolicies: (expensePoliciesResult.data ?? []) as ExpensePolicyRow[],
    taxPolicy: (taxPoliciesResult.data ?? null) as TaxPolicyRow | null,
  }
}

export function snapshotToEnginePriceBook(snapshot: SupabasePricingSnapshot): PriceBook {
  const stored = snapshot.version.rules.marketPricing
  const legacyDemoClientOwnedEquipment = snapshot.customer.name.trim().toLowerCase() === "acme events"
  // Keep the US base alongside any explicitly saved UK overlay. The builder stores this
  // whole object as its immutable snapshot, so switching markets never loses the base
  // label/currency/rules and never needs to synthesize them later.
  const marketPricing: NonNullable<PriceBook["marketPricing"]> = {
    US: {
      currency: snapshot.version.rules.currency,
      planningRates: snapshot.version.rules.planningRates,
      expenseTaxRate: snapshot.version.rules.expenseTaxRate,
      eventDiscountRate: snapshot.version.rules.eventDiscountRate,
      customerOwnedEquipmentEnabled: snapshot.version.rules.customerOwnedEquipmentEnabled
        || snapshot.equipmentRates.some((item) => item.asset_owner === "customer")
        || legacyDemoClientOwnedEquipment,
    },
    ...(stored?.UK
      ? {
          UK: {
            currency: stored.UK.rules.currency,
            planningRates: stored.UK.rules.planningRates,
            expenseTaxRate: stored.UK.rules.expenseTaxRate,
            eventDiscountRate: stored.UK.rules.eventDiscountRate,
            customerOwnedEquipmentEnabled: stored.UK.rules.customerOwnedEquipmentEnabled
              || stored.UK.equipmentRates.some((item) => item.assetOwner === "customer")
              || legacyDemoClientOwnedEquipment,
          },
        }
      : {}),
  }

  return {
    id: snapshot.version.id,
    customerId: snapshot.customer.id,
    label: snapshotPriceBookLabel(snapshot),
    status: snapshot.version.status,
    currency: snapshot.version.rules.currency,
    planningRates: snapshot.version.rules.planningRates,
    expenseTaxRate: snapshot.version.rules.expenseTaxRate,
    eventDiscountRate: snapshot.version.rules.eventDiscountRate,
    customerOwnedEquipmentEnabled: snapshot.version.rules.customerOwnedEquipmentEnabled
      || snapshot.equipmentRates.some((item) => item.asset_owner === "customer")
      || legacyDemoClientOwnedEquipment,
    marketPricing,
  }
}

function snapshotPriceBookLabel(snapshot: SupabasePricingSnapshot) {
  const customerName = snapshot.customer.name.trim()
  const prefix = customerName.toLowerCase() === "acme events"
    ? "ACME"
    : customerName.toLowerCase() === "default customer"
      ? "Default"
      : customerName
  const market = snapshot.version.rules.currency === "GBP" ? "UK" : "US"
  return `${prefix} FY${snapshot.version.versionNumber} ${market}`
}

/**
 * Role libraries for the non-US markets stored on this version (rules.marketPricing).
 * Only markets an admin actually saved appear — a missing market means "no trustworthy
 * rates for that market", and callers must keep captured rates rather than guess.
 */
export function snapshotToMarketRoleLibraries(snapshot: SupabasePricingSnapshot): Partial<Record<"UK", Role[]>> {
  const stored = snapshot.version.rules.marketPricing
  if (!stored?.UK) return {}
  return {
    UK: stored.UK.roleRates.map((role) => ({
      id: slugify(role.title),
      name: role.title,
      category: role.category,
      trRate: role.trRate,
      osRate: role.osRate,
      rate: role.osRate,
    })),
  }
}

/** Equipment catalogs for stored non-US markets, same contract as above. */
export function snapshotToMarketEquipmentCatalogs(
  snapshot: SupabasePricingSnapshot
): Partial<Record<"UK", EquipmentRateOption[]>> {
  const stored = snapshot.version.rules.marketPricing
  if (!stored?.UK) return {}
  return {
    UK: stored.UK.equipmentRates.map((item, index) => ({
      id: `${snapshot.version.id}-uk-equipment-${index}`,
      name: item.name,
      category: item.category,
      unitPrice: item.unitPrice,
      sortOrder: item.sortOrder,
      assetOwner: item.assetOwner,
    })),
  }
}

export function snapshotToRoleLibrary(snapshot: SupabasePricingSnapshot): Role[] {
  return snapshot.roleRates.map((role) => ({
    id: slugify(role.title),
    name: role.title,
    category: "Onsite Day Rates",
    rate: Number(role.os_rate),
    trRate: Number(role.tr_rate),
    osRate: Number(role.os_rate),
  }))
}

export function snapshotToEquipmentDefaults(snapshot: SupabasePricingSnapshot): EquipmentLine[] {
  return snapshot.equipmentRates.map((item) => ({
    id: item.id,
    name: item.name,
    detail: "Admin catalog item",
    value: Number(item.unit_price),
  }))
}

export function snapshotToEquipmentRateOptions(snapshot: SupabasePricingSnapshot): EquipmentRateOption[] {
  return snapshot.equipmentRates.map((item) => ({
    id: item.id,
    name: item.name,
    category: item.category?.trim() || equipmentGroupForName(item.name).label,
    unitPrice: Number(item.unit_price),
    sortOrder: item.sort_order,
    assetOwner: item.asset_owner === "customer" ? "customer" : "vendor",
  }))
}

export function snapshotToExpenseRates(snapshot: SupabasePricingSnapshot): ExpenseRates {
  const rates = { ...DEFAULT_EXPENSE_RATES }

  for (const policy of snapshot.expensePolicies) {
    const key = policy.name.toLowerCase()
    if (key.includes("transport")) rates.transport = Number(policy.rate)
    if (key.includes("meal")) rates.meals = Number(policy.rate)
    if (key.includes("lodg") || key.includes("hotel")) rates.lodging = Number(policy.rate)
    if (key.includes("misc")) rates.misc = Number(policy.rate)
  }

  return rates
}

export function snapshotToDefaultTaxRates(snapshot: SupabasePricingSnapshot): TaxRates {
  return {
    ...DEFAULT_TAX_RATES,
    equipment: Number(snapshot.taxPolicy?.equipment_tax_rate ?? DEFAULT_TAX_RATES.equipment),
  }
}

function slugify(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
}

export { normalizePriceBookRules }
export type { PriceBookRules }
