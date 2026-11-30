import type { Currency } from "@/lib/estimate-totals"

export type EstimateMarket = "US" | "UK"

export type EstimateCompanyDetails = {
  website: string | null
  addressLines: string[]
  emphasizedLineIndexes: number[]
  legalFooter: EstimateCompanyLegalFooter | null
}

export type EstimateCompanyLegalFooter = {
  registration: string
  registeredOffice: string
  vatNumber: string
}

export type EstimateDocumentHeaderInput = {
  estimateProvidedFor: string
  projectName: string
  projectLocation: string
  startDate: string
  endDate: string
  quotedBy: string
  quoteCreated: string
  ukQuoteNumber: string
  market?: EstimateMarket
  currency: Currency
}

export const UK_QUOTE_NUMBER_MAX_LENGTH = 40

const US_COMPANY_DETAILS: EstimateCompanyDetails = {
  website: "www.example.com",
  addressLines: [
    "123 Example Avenue, Suite 100",
    "Springfield, WA 98000",
  ],
  emphasizedLineIndexes: [],
  legalFooter: null,
}

const UK_COMPANY_DETAILS: EstimateCompanyDetails = {
  website: null,
  addressLines: [
    "Demo Event Services Ltd",
    "1 Example Street",
    "Exampletown",
    "EX1 2MP",
    "Tel: 01632 960000",
  ],
  emphasizedLineIndexes: [0],
  legalFooter: {
    registration: "Registered no: 00000000",
    registeredOffice: "Registered Office 1 Example Street, Exampletown",
    vatNumber: "VAT No: GB 000 0000 00",
  },
}

export function estimateCompanyDetails(
  market: EstimateMarket | undefined,
  currency: Currency
): EstimateCompanyDetails {
  if (isUkEstimate(market, currency)) return UK_COMPANY_DETAILS
  return US_COMPANY_DETAILS
}

export function estimateTaxesEnabled(
  market: EstimateMarket | undefined,
  currency: Currency
) {
  return !isUkEstimate(market, currency)
}

export function formatEstimateDocumentDate(
  value: string,
  market: EstimateMarket | undefined,
  currency: Currency
) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return value

  const [, year, month, day] = match
  const parsed = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  if (
    parsed.getUTCFullYear() !== Number(year) ||
    parsed.getUTCMonth() !== Number(month) - 1 ||
    parsed.getUTCDate() !== Number(day)
  ) {
    return value
  }

  if (isUkEstimate(market, currency)) return `${day}/${month}/${year}`
  return `${Number(month)}/${Number(day)}/${year.slice(-2)}`
}

export function normalizeUkQuoteNumber(value: unknown) {
  return typeof value === "string" ? value.slice(0, UK_QUOTE_NUMBER_MAX_LENGTH) : ""
}

export function displayedUkQuoteNumber(
  value: unknown,
  market: EstimateMarket | undefined,
  currency: Currency
) {
  if (!isUkEstimate(market, currency)) return ""
  return normalizeUkQuoteNumber(value).trim()
}

export function estimateDocumentHeaderFields(input: EstimateDocumentHeaderInput): Array<[string, string]> {
  const fields: Array<[string, string]> = [
    ["Estimate provided for", input.estimateProvidedFor],
    ["Project Name", input.projectName],
    ["Project Location", input.projectLocation],
    ["Project Start Date", formatEstimateDocumentDate(input.startDate, input.market, input.currency)],
    ["Project End Date", formatEstimateDocumentDate(input.endDate, input.market, input.currency)],
    ["Quoted by", input.quotedBy],
    ["Quote Created", formatEstimateDocumentDate(input.quoteCreated, input.market, input.currency)],
  ]
  const ukQuoteNumber = displayedUkQuoteNumber(input.ukQuoteNumber, input.market, input.currency)
  if (ukQuoteNumber) fields.push(["Quote No", ukQuoteNumber])
  return fields
}

function isUkEstimate(market: EstimateMarket | undefined, currency: Currency) {
  return market === "UK" || (!market && currency === "GBP")
}
