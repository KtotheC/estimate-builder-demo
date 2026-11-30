export type PricingMarket = "US" | "UK"
export type PricingCurrency = "USD" | "GBP"

export function hasPricingForMarket<T>(
  marketItems: Partial<Record<PricingMarket, T[]>>,
  market: PricingMarket
) {
  return market === "US" || Object.prototype.hasOwnProperty.call(marketItems, market)
}

export function currencyForPricingMarket<T>(
  capturedCurrency: PricingCurrency,
  marketItems: Partial<Record<PricingMarket, T[]>>,
  market: PricingMarket
): PricingCurrency {
  if (!hasPricingForMarket(marketItems, market)) return capturedCurrency
  return market === "UK" ? "GBP" : "USD"
}

export function itemsForPricingMarket<T>(
  baseItems: T[],
  marketItems: Partial<Record<PricingMarket, T[]>>,
  market: PricingMarket
) {
  return market === "US" ? baseItems : marketItems[market] ?? []
}
