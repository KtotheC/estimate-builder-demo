import type { AdminEstimateOverview } from "@/lib/admin-estimate-overview"
import {
  invoiceTotal,
  normalizeInvoiceRecords,
  type InvoiceRecord,
} from "@/lib/invoice-lines"

export type AdminInvoiceOverview = {
  id: string
  estimateId: string
  invoice: InvoiceRecord
  ownerId: string
  ownerName: string
  ownerEmail: string
  customerId: string
  customerName: string
  projectRecordId: string
  projectCode: string
  projectName: string
  projectStatus: AdminEstimateOverview["projectStatus"]
  optionName: string
  market: string
  currency: AdminEstimateOverview["currency"]
  total: number
  estimateDocument: unknown
  updatedAt: string
}

export function buildAdminInvoiceOverview(estimates: AdminEstimateOverview[]): AdminInvoiceOverview[] {
  return estimates
    .flatMap((estimate) => {
      const document = recordValue(estimate.estimateDocument)
      return normalizeInvoiceRecords(document.invoices).map((invoice): AdminInvoiceOverview => ({
        id: `${estimate.id}:${invoice.id}`,
        estimateId: estimate.id,
        invoice,
        ownerId: estimate.ownerId,
        ownerName: estimate.ownerName,
        ownerEmail: estimate.ownerEmail,
        customerId: estimate.customerId,
        customerName: estimate.customerName,
        projectRecordId: estimate.projectRecordId,
        projectCode: estimate.projectCode,
        projectName: estimate.projectName,
        projectStatus: estimate.projectStatus,
        optionName: estimate.optionName,
        market: estimate.market,
        currency: estimate.currency,
        total: invoiceTotal(invoice),
        estimateDocument: estimate.estimateDocument,
        updatedAt: invoice.updatedAt || estimate.updatedAt,
      }))
    })
    .sort((left, right) => invoiceTimestamp(right) - invoiceTimestamp(left))
}

export function invoiceOverviewYear(invoice: Pick<AdminInvoiceOverview, "invoice" | "updatedAt">) {
  for (const value of [invoice.invoice.date, invoice.updatedAt]) {
    if (!value) continue
    const date = new Date(value)
    if (!Number.isNaN(date.getTime())) return String(date.getUTCFullYear())
  }
  return ""
}

function invoiceTimestamp(invoice: Pick<AdminInvoiceOverview, "invoice" | "updatedAt">) {
  for (const value of [invoice.updatedAt, invoice.invoice.date]) {
    const parsed = Date.parse(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return 0
}

function recordValue(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}
