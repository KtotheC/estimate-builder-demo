import type {
  AdminCustomerRecord,
  AdminPriceBookVersionRecord,
  RateCardMarket,
} from "@/lib/supabase/admin-pricing"

const DEFAULT_CUSTOMER_NAME = "default customer"

export function selectNewCustomerTemplateVersion(
  catalog: AdminCustomerRecord[],
  warn: (message: string) => void = console.warn
) {
  const defaultCustomer = catalog.find(
    (customer) => customer.name.trim().toLowerCase() === DEFAULT_CUSTOMER_NAME
  )
  const templateCustomer = defaultCustomer ?? catalog[0]

  if (!defaultCustomer) {
    warn("Default customer template is missing; using the first customer as the new-customer template.")
  }

  const priceBook = templateCustomer?.priceBooks[0]
  const activeVersion = priceBook?.versions.find((version) => version.status === "active")
  return priceBook?.versions.find(
    (version) => version.status === "active" && Boolean(version.marketPricing?.UK)
  )
    ?? priceBook?.versions.find((version) => Boolean(version.marketPricing?.UK))
    ?? activeVersion
    ?? priceBook?.versions[0]
    ?? null
}

export function sanitizeNewCustomerTemplateVersion(
  version: AdminPriceBookVersionRecord
): AdminPriceBookVersionRecord {
  return {
    ...version,
    rules: sanitizeTemplateRules(version.rules),
    equipmentRates: version.equipmentRates
      .filter((item) => item.assetOwner !== "customer")
      .map((item) => ({ ...item })),
    marketPricing: sanitizeMarketPricing(version.marketPricing),
  }
}

function sanitizeTemplateRules(rules: AdminPriceBookVersionRecord["rules"]) {
  return {
    ...rules,
    planningRates: { ...rules.planningRates },
    eventDiscountRate: 0,
    customerOwnedEquipmentEnabled: false,
  }
}

function sanitizeMarketPricing(
  marketPricing: AdminPriceBookVersionRecord["marketPricing"]
): AdminPriceBookVersionRecord["marketPricing"] {
  if (!marketPricing) return undefined

  const sanitized: AdminPriceBookVersionRecord["marketPricing"] = {}
  for (const market of Object.keys(marketPricing) as RateCardMarket[]) {
    const pricing = marketPricing[market]
    if (!pricing) continue
    sanitized[market] = {
      ...pricing,
      rules: sanitizeTemplateRules(pricing.rules),
      roleRates: pricing.roleRates.map((role) => ({ ...role })),
      equipmentRates: pricing.equipmentRates
        .filter((item) => item.assetOwner !== "customer")
        .map((item) => ({ ...item })),
    }
  }
  return sanitized
}
