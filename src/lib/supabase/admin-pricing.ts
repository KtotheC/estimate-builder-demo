import type { SupabaseClient } from "@supabase/supabase-js"

import { queryWithOptionalColumns } from "@/lib/supabase/optional-columns"
import { normalizePriceBookRules, type PriceBookRules } from "@/lib/supabase/pricing"
import type { EquipmentAssetOwner } from "@/lib/equipment-catalog"
import type { Database, Json, PriceBookStatus } from "@/lib/supabase/types"

type Supabase = SupabaseClient<Database>

export type AdminCustomerRecord = {
  id: string
  name: string
  billingContact: string | null
  billingEmail: string | null
  billingAddress: string | null
  invoiceBillTo: string | null
  defaultLocation: string | null
  notes: string | null
  priceBooks: AdminPriceBookRecord[]
}

export type AdminPriceBookRecord = {
  id: string
  customerId: string
  name: string
  versions: AdminPriceBookVersionRecord[]
}

export type RateCardMarket = "US" | "UK"

export type AdminMarketPricingRecord = {
  rules: PriceBookRules
  roleRates: AdminRoleRateRecord[]
  equipmentRates: AdminEquipmentRateRecord[]
}

export type AdminPriceBookVersionRecord = {
  id: string
  priceBookId: string
  versionNumber: number
  status: PriceBookStatus
  effectiveDate: string | null
  notes: string | null
  rules: PriceBookRules
  roleRates: AdminRoleRateRecord[]
  equipmentRates: AdminEquipmentRateRecord[]
  expensePolicies: AdminExpensePolicyRecord[]
  taxPolicy: AdminTaxPolicyRecord | null
  marketPricing?: Partial<Record<RateCardMarket, AdminMarketPricingRecord>>
  estimateReferenceCount: number
}

export type AdminRoleRateRecord = {
  id: string
  title: string
  category: string
  trRate: number
  osRate: number
  sortOrder: number
}

export type AdminEquipmentRateRecord = {
  id: string
  name: string
  category: string
  unitPrice: number
  sortOrder: number
  assetOwner: EquipmentAssetOwner
}

export type AdminExpensePolicyRecord = {
  id: string
  name: string
  basis: string
  rate: number
  sortOrder: number
}

export type AdminTaxPolicyRecord = {
  id: string
  locationLabel: string | null
  boRate: number
  boLabor: boolean
  boLogistics: boolean
  boEquipment: boolean
  boShipping: boolean
  equipmentTaxRate: number
}

type CustomerRow = {
  id: string
  name: string
  billing_contact: string | null
  billing_email: string | null
  billing_address: string | null
  invoice_bill_to: string | null
  default_location: string | null
  notes: string | null
}

type PriceBookRow = {
  id: string
  customer_id: string
  name: string
}

type VersionRow = {
  id: string
  price_book_id: string
  version_number: number
  status: PriceBookStatus
  effective_date: string | null
  notes: string | null
  rules: Json
}

type RoleRateRow = {
  id: string
  price_book_version_id: string
  title: string
  category: string
  tr_rate: number
  os_rate: number
  sort_order: number
}

type EquipmentRateRow = {
  id: string
  price_book_version_id: string
  name: string
  category: string
  unit_price: number
  sort_order: number
  asset_owner: EquipmentAssetOwner
}

type ExpensePolicyRow = {
  id: string
  price_book_version_id: string
  name: string
  basis: string
  rate: number
  sort_order: number
}

type TaxPolicyRow = {
  id: string
  price_book_version_id: string
  location_label: string | null
  bo_rate: number
  bo_labor: boolean
  bo_logistics: boolean
  bo_equipment: boolean
  bo_shipping: boolean
  equipment_tax_rate: number
}

type EstimateReferenceRow = {
  price_book_version_id: string
}

export async function listAdminPricingCatalog(client: Supabase): Promise<AdminCustomerRecord[]> {
  const [customers, priceBooksResult, versionsResult] = await Promise.all([
    queryWithOptionalColumns<CustomerRow>({
      requiredColumns: [
        "id",
        "name",
        "billing_contact",
        "billing_email",
        "billing_address",
        "default_location",
        "notes",
      ],
      optionalColumns: ["invoice_bill_to"],
      query: (columns) => client
        .from("customers")
        .select(columns.join(","))
        .order("name", { ascending: true }) as unknown as PromiseLike<{
          data: CustomerRow[] | null
          error: { code?: string | null; message?: string | null; details?: string | null; hint?: string | null } | null
        }>,
    }),
    client
      .from("price_books")
      .select("id,customer_id,name")
      .order("name", { ascending: true }),
    client
      .from("price_book_versions")
      .select("id,price_book_id,version_number,status,effective_date,notes,rules")
      .order("version_number", { ascending: false }),
  ])

  if (priceBooksResult.error) throw priceBooksResult.error
  if (versionsResult.error) throw versionsResult.error

  const priceBooks = (priceBooksResult.data ?? []) as PriceBookRow[]
  const versions = (versionsResult.data ?? []) as VersionRow[]
  const versionIds = versions.map((version) => version.id)

  let roleRates: RoleRateRow[] = []
  let equipmentRates: EquipmentRateRow[] = []
  let expensePolicies: ExpensePolicyRow[] = []
  let taxPolicies: TaxPolicyRow[] = []
  let estimateReferences: EstimateReferenceRow[] = []

  if (versionIds.length) {
    const [children, estimateReferencesResult] = await Promise.all([
      fetchVersionChildren(client, versionIds),
      client
        .from("estimates")
        .select("price_book_version_id")
        .in("price_book_version_id", versionIds),
    ])
    if (estimateReferencesResult.error) throw estimateReferencesResult.error
    roleRates = children[0]
    equipmentRates = children[1]
    expensePolicies = children[2]
    taxPolicies = children[3]
    estimateReferences = (estimateReferencesResult.data ?? []) as EstimateReferenceRow[]
  }

  const rolesByVersion = groupBy(roleRates, (row) => row.price_book_version_id)
  const equipmentByVersion = groupBy(equipmentRates, (row) => row.price_book_version_id)
  const expensesByVersion = groupBy(expensePolicies, (row) => row.price_book_version_id)
  const taxesByVersion = new Map(taxPolicies.map((row) => [row.price_book_version_id, row]))
  const estimateReferenceCountByVersion = countBy(estimateReferences, (row) => row.price_book_version_id)
  const versionsByPriceBook = groupBy(versions, (row) => row.price_book_id)
  const priceBooksByCustomer = groupBy(priceBooks, (row) => row.customer_id)

  return customers.map((customer) => ({
    id: customer.id,
    name: customer.name,
    billingContact: customer.billing_contact,
    billingEmail: customer.billing_email,
    billingAddress: customer.billing_address,
    invoiceBillTo: customer.invoice_bill_to,
    defaultLocation: customer.default_location,
    notes: customer.notes,
    priceBooks: (priceBooksByCustomer.get(customer.id) ?? []).map((priceBook) => ({
      id: priceBook.id,
      customerId: priceBook.customer_id,
      name: priceBook.name,
      versions: (versionsByPriceBook.get(priceBook.id) ?? []).map((version) => {
        const equipmentRatesForVersion = (equipmentByVersion.get(version.id) ?? []).map(toAdminEquipmentRate)
        const normalizedRules = normalizePriceBookRules(version.rules)
        const rules = {
          ...normalizedRules,
          customerOwnedEquipmentEnabled: normalizedRules.customerOwnedEquipmentEnabled
            || equipmentRatesForVersion.some((item) => item.assetOwner === "customer"),
        }
        return {
          id: version.id,
          priceBookId: version.price_book_id,
          versionNumber: version.version_number,
          status: version.status,
          effectiveDate: version.effective_date,
          notes: version.notes,
          rules,
          roleRates: (rolesByVersion.get(version.id) ?? []).map(toAdminRoleRate),
          equipmentRates: equipmentRatesForVersion,
          expensePolicies: (expensesByVersion.get(version.id) ?? []).map(toAdminExpensePolicy),
          taxPolicy: toAdminTaxPolicy(taxesByVersion.get(version.id) ?? null),
          // Non-US cards live inside the version's `rules` jsonb, not in their own tables.
          marketPricing: storedMarketPricingToAdmin(version.id, rules.marketPricing),
          estimateReferenceCount: estimateReferenceCountByVersion.get(version.id) ?? 0,
        }
      }),
    })),
  }))
}

/**
 * Rehydrate a stored market overlay into the shape the admin page edits. Row ids are
 * client-only (the overlay is jsonb, not rows), so they are derived deterministically
 * from the version and position — stable across reloads, which keeps React keys sane.
 */
function storedMarketPricingToAdmin(
  versionId: string,
  stored: PriceBookRules["marketPricing"]
): AdminPriceBookVersionRecord["marketPricing"] {
  if (!stored) return undefined

  const entries = (Object.keys(stored) as RateCardMarket[]).flatMap((market) => {
    const pricing = stored[market]
    if (!pricing) return []
    return [[market, {
      rules: pricing.rules,
      roleRates: pricing.roleRates.map((role, index) => ({ ...role, id: `${versionId}-${market}-role-${index}` })),
      equipmentRates: pricing.equipmentRates.map((item, index) => ({ ...item, id: `${versionId}-${market}-equipment-${index}` })),
    }] as const]
  })

  return entries.length ? Object.fromEntries(entries) : undefined
}

export type AdminCreateCustomerDraftInput = {
  customer: {
    name: string
    billingContact?: string | null
    billingEmail?: string | null
    billingAddress?: string | null
    defaultLocation?: string | null
    notes?: string | null
  }
  priceBook: {
    name: string
    versionNumber: number
    effectiveDate?: string | null
    notes?: string | null
    rules: PriceBookRules
  }
  roleRates?: AdminRoleRateRecord[]
  equipmentRates?: AdminEquipmentRateRecord[]
  expensePolicies?: AdminExpensePolicyRecord[]
  taxPolicy?: Omit<AdminTaxPolicyRecord, "id"> | null
}

export type AdminUpdateCustomerInput = {
  customerId: string
  name: string
  billingContact?: string | null
  billingEmail?: string | null
  billingAddress?: string | null
  invoiceBillTo?: string | null
  defaultLocation?: string | null
  notes?: string | null
}

export type AdminSaveDraftInput = {
  versionId: string
  effectiveDate?: string | null
  notes?: string | null
  rules: PriceBookRules
  roleRates: AdminRoleRateRecord[]
  equipmentRates: AdminEquipmentRateRecord[]
  expensePolicies: AdminExpensePolicyRecord[]
  taxPolicy: Omit<AdminTaxPolicyRecord, "id"> | null
}

export async function createCustomerWithInitialDraft(client: Supabase, input: AdminCreateCustomerDraftInput) {
  const { data, error } = await client.rpc("admin_create_customer_with_initial_draft", { input: input as unknown as Json })
  if (error) throw error
  return data
}

export async function updateCustomer(client: Supabase, input: AdminUpdateCustomerInput) {
  const { data, error } = await client.rpc("admin_update_customer", { input: input as unknown as Json })
  if (error) throw error
  return data
}

export async function draftPriceBookFromActive(client: Supabase, activeVersionId: string, draftName?: string | null) {
  const { data, error } = await client.rpc("admin_draft_price_book_from_active", {
    active_version_id: activeVersionId,
    draft_name: draftName ?? null,
  })
  if (error) throw error
  return data
}

export async function savePriceBookDraft(client: Supabase, input: AdminSaveDraftInput) {
  const { data, error } = await client.rpc("admin_save_price_book_draft", { input: input as unknown as Json })
  if (error) throw error
  return data
}

export async function publishPriceBookDraft(client: Supabase, versionId: string) {
  const { data, error } = await client.rpc("admin_publish_price_book_draft", { version_id: versionId })
  if (error) throw error
  return data
}

export async function unpublishPriceBookVersion(client: Supabase, versionId: string) {
  const { data, error } = await client.rpc("admin_unpublish_price_book_version", { version_id: versionId })
  if (error) throw error
  return data
}

export async function archivePriceBookVersion(client: Supabase, versionId: string) {
  const { data, error } = await client.rpc("admin_archive_price_book_version", { version_id: versionId })
  if (error) throw error
  return data
}

export async function restorePriceBookVersion(client: Supabase, versionId: string) {
  const { data, error } = await client.rpc("admin_restore_price_book_version", { version_id: versionId })
  if (!error) return data

  // Production may briefly run newer UI code before its database migrations are
  // applied. Keep restore usable through the existing admin-only RLS policy, but
  // do not mask any error other than PostgREST reporting this one missing RPC.
  if (error.code !== "PGRST202" || !error.message.includes("admin_restore_price_book_version")) {
    throw error
  }

  const { data: restoredVersions, error: restoreError } = await client
    .from("price_book_versions")
    .update({ status: "draft" })
    .eq("id", versionId)
    .eq("status", "archived")
    .select("id")

  if (restoreError) throw restoreError
  // A 0-row UPDATE is not an error to PostgREST; report the RPC's own message instead
  // of letting .single() surface an opaque coercion error.
  const restoredVersion = restoredVersions?.[0]
  if (!restoredVersion) throw new Error("Price book version not found or not archived")
  return restoredVersion.id
}

export async function deletePriceBookVersion(client: Supabase, versionId: string) {
  const { data, error } = await client.rpc("admin_delete_price_book_version", { version_id: versionId })
  if (error) throw error
  return data
}

async function fetchVersionChildren(client: Supabase, versionIds: string[]) {
  const [roleRatesResult, equipmentRatesResult, expensePoliciesResult, taxPoliciesResult] = await Promise.all([
    client
      .from("role_rates")
      .select("id,price_book_version_id,title,category,tr_rate,os_rate,sort_order")
      .in("price_book_version_id", versionIds)
      .order("sort_order", { ascending: true }),
    client
      .from("equipment_rates")
      .select("id,price_book_version_id,name,category,unit_price,sort_order,asset_owner")
      .in("price_book_version_id", versionIds)
      .order("sort_order", { ascending: true }),
    client
      .from("expense_policies")
      .select("id,price_book_version_id,name,basis,rate,sort_order")
      .in("price_book_version_id", versionIds)
      .order("sort_order", { ascending: true }),
    client
      .from("tax_policies")
      .select("id,price_book_version_id,location_label,bo_rate,bo_labor,bo_logistics,bo_equipment,bo_shipping,equipment_tax_rate")
      .in("price_book_version_id", versionIds),
  ])

  if (roleRatesResult.error) throw roleRatesResult.error
  if (equipmentRatesResult.error) throw equipmentRatesResult.error
  if (expensePoliciesResult.error) throw expensePoliciesResult.error
  if (taxPoliciesResult.error) throw taxPoliciesResult.error

  return [
    (roleRatesResult.data ?? []) as RoleRateRow[],
    (equipmentRatesResult.data ?? []) as EquipmentRateRow[],
    (expensePoliciesResult.data ?? []) as ExpensePolicyRow[],
    (taxPoliciesResult.data ?? []) as TaxPolicyRow[],
  ] as const
}

function toAdminRoleRate(row: RoleRateRow): AdminRoleRateRecord {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    trRate: Number(row.tr_rate),
    osRate: Number(row.os_rate),
    sortOrder: row.sort_order,
  }
}

function toAdminEquipmentRate(row: EquipmentRateRow): AdminEquipmentRateRecord {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    unitPrice: Number(row.unit_price),
    sortOrder: row.sort_order,
    assetOwner: row.asset_owner === "customer" ? "customer" : "vendor",
  }
}

function toAdminExpensePolicy(row: ExpensePolicyRow): AdminExpensePolicyRecord {
  return {
    id: row.id,
    name: row.name,
    basis: row.basis,
    rate: Number(row.rate),
    sortOrder: row.sort_order,
  }
}

function toAdminTaxPolicy(row: TaxPolicyRow | null): AdminTaxPolicyRecord | null {
  if (!row) return null
  return {
    id: row.id,
    locationLabel: row.location_label,
    boRate: Number(row.bo_rate),
    boLabor: row.bo_labor,
    boLogistics: row.bo_logistics,
    boEquipment: row.bo_equipment,
    boShipping: row.bo_shipping,
    equipmentTaxRate: Number(row.equipment_tax_rate),
  }
}

function groupBy<T>(values: T[], keyFor: (value: T) => string) {
  return values.reduce((map, value) => {
    const key = keyFor(value)
    const group = map.get(key)
    if (group) {
      group.push(value)
    } else {
      map.set(key, [value])
    }
    return map
  }, new Map<string, T[]>())
}

function countBy<T>(values: T[], keyFor: (value: T) => string) {
  return values.reduce((map, value) => {
    const key = keyFor(value)
    map.set(key, (map.get(key) ?? 0) + 1)
    return map
  }, new Map<string, number>())
}
