"use client"

import * as React from "react"
import { ArrowLeft } from "lucide-react"

import { Button } from "@/components/ui/button"
import { ClientInvoicePdfPreview } from "@/components/workspace/client-invoice-pdf-preview"
import {
  DEMO_CLIENT_CUSTOMER_ID,
  isRecord,
  safeDraft,
  type PricingOptions,
} from "@/components/workspace/workspace-foundation"
import type { PdfInvoiceInput } from "@/lib/client-invoice-pdf"
import { displayedEstimateNote } from "@/lib/estimate-note"
import type { AdminInvoiceOverview } from "@/lib/admin-invoice-overview"
import {
  formatInvoiceMoney,
  invoiceLineDefinitions,
  invoiceTotal,
  nonZeroInvoiceLineKeys,
  type InvoiceLineKey,
} from "@/lib/invoice-lines"
import { isDemoClientCustomer } from "@/lib/project-options"
import { getBrowserSupabaseClient } from "@/lib/supabase/browser"
import { loadCustomerInvoiceBillTo } from "@/lib/supabase/customer-billing"

const lineGroups: Array<{ label: string; keys: InvoiceLineKey[] }> = [
  { label: "Labor", keys: ["projectManagement", "inventoryManagement", "technicalSupport"] },
  { label: "Equipment", keys: ["equipmentRentals"] },
  { label: "Shipping / Supplies / ISP", keys: ["shipping", "supplies", "ispCircuits"] },
  { label: "Expenses", keys: ["logistics", "miscellaneousExpenses"] },
  { label: "Taxes and discounts", keys: ["laborTax", "equipmentTax", "shippingTax", "eventDiscount", "overallProjectTax"] },
]

const labelsByKey = new Map(invoiceLineDefinitions.map((line) => [line.key, line.label]))

export function ReadOnlyInvoiceView({
  invoice,
  pricingOptions,
  onBack,
}: {
  invoice: AdminInvoiceOverview
  pricingOptions: PricingOptions
  onBack: () => void
}) {
  const client = React.useMemo(() => getBrowserSupabaseClient(), [])
  const document = React.useMemo(
    () => (isRecord(invoice.estimateDocument) ? invoice.estimateDocument : {}),
    [invoice.estimateDocument]
  )
  const draft = React.useMemo(() => safeDraft(document.draft), [document])
  const [billTo, setBillTo] = React.useState<string | null>(null)
  const [billToLoading, setBillToLoading] = React.useState(Boolean(client))
  const [billToError, setBillToError] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (!client) return
    let active = true
    loadCustomerInvoiceBillTo(client, invoice.customerId)
      .then((value) => {
        if (!active) return
        setBillTo(value)
        setBillToError(null)
      })
      .catch((error: unknown) => {
        if (!active) return
        console.error("Unable to load customer invoice bill-to details.", error)
        setBillToError("The customer bill-to block could not be loaded.")
      })
      .finally(() => {
        if (active) setBillToLoading(false)
      })
    return () => {
      active = false
    }
  }, [client, invoice.customerId])

  if (!draft) {
    return (
      <section className="min-h-screen bg-[#f4f4f5] px-[22px] py-5 dark:bg-[#09090b]">
        <Button size="sm" variant="outline" onClick={onBack}>
          <ArrowLeft data-icon="inline-start" />
          All invoicing
        </Button>
        <div className="mt-4 rounded-lg border border-[#fecaca] bg-[#fef2f2] p-4 text-sm text-[#991b1b] dark:border-[#7f1d1d] dark:bg-[#450a0a] dark:text-[#fecaca]">
          The estimate attached to this invoice could not be read.
        </div>
      </section>
    )
  }

  const customer = pricingOptions.customers.find((item) => item.id === invoice.customerId)
  const includeDemoClientFields = isDemoClientCustomer(
    customer ?? { id: invoice.customerId, name: invoice.customerName },
    DEMO_CLIENT_CUSTOMER_ID
  )
  const pdfInput: PdfInvoiceInput | null = billToLoading ? null : {
    invoice: invoice.invoice,
    customerName: invoice.customerName,
    customerBillTo: billTo,
    projectId: draft.projectId || invoice.projectCode,
    projectName: draft.projectName || invoice.projectName,
    projectLocation: draft.projectLocation,
    includeDemoClientFields,
    clientVendorId: draft.clientVendorId,
    currency: invoice.currency,
  }
  const invoiceNote = displayedEstimateNote(invoice.invoice.note)

  return (
    <section className="min-h-screen bg-[#f4f4f5] text-[#18181b] dark:bg-[#09090b] dark:text-[#f4f4f5]">
      <header className="border-b border-[#d4d4d8] bg-white px-[22px] py-4 dark:border-[#27272a] dark:bg-[#131316]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <Button size="sm" variant="ghost" className="-ml-2 mb-2" onClick={onBack}>
              <ArrowLeft data-icon="inline-start" />
              All invoicing
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-extrabold">
                {invoice.invoice.number.trim() ? `Invoice #${invoice.invoice.number}` : "Unnumbered invoice"}
              </h1>
              <span className="rounded-full border border-[#c7d2fe] bg-[#eef2ff] px-2 py-0.5 text-[10px] font-extrabold uppercase text-[#4338ca] dark:border-[#4338ca] dark:bg-[#1e1b4b] dark:text-[#c7d2fe]">
                Read only
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#71717a] dark:text-[#a1a1aa]">
              <span>{invoice.projectCode} - {invoice.projectName}</span>
              <span>{invoice.customerName}</span>
              <span>{invoice.optionName}</span>
              <span>{invoice.ownerName}</span>
              <span>{formatDate(invoice.invoice.date)}</span>
            </div>
          </div>
          <div className="min-w-[170px] rounded-lg border border-[#d4d4d8] bg-[#fafafa] px-3 py-2 text-right dark:border-[#3f3f46] dark:bg-[#18181b]">
            <div className="text-[9px] font-bold uppercase tracking-[0.45px] text-[#a1a1aa]">Invoice total</div>
            <div className="mt-0.5 text-lg font-extrabold tabular-nums">{formatInvoiceMoney(invoiceTotal(invoice.invoice), invoice.currency)}</div>
          </div>
        </div>
      </header>

      <div className="px-[22px] py-5">
        <section className="overflow-hidden rounded-lg border border-[#d4d4d8] bg-white dark:border-[#27272a] dark:bg-[#131316]">
          <div className="border-b border-[#ececef] bg-[#fafafa] px-4 py-3 dark:border-[#27272a] dark:bg-[#18181b]">
            <h2 className="text-sm font-extrabold">Invoice detail</h2>
            <p className="mt-0.5 text-[11px] text-[#71717a] dark:text-[#a1a1aa]">Saved line amounts from this invoice. Editing remains in the project owner&apos;s workspace.</p>
          </div>
          <div className="grid gap-x-8 px-4 py-3 md:grid-cols-2">
            <Detail label="Invoice provided for" value={invoice.invoice.providedFor || "-"} />
            <Detail label="Project label" value={invoice.invoice.projectIdLabel || invoice.projectCode} />
            <Detail label="Invoice date" value={formatDate(invoice.invoice.date)} />
            <Detail label={`${invoice.customerName || "Customer"} PO number`} value={invoice.invoice.clientPoNumber || "-"} />
          </div>
          {invoice.invoice.customerAddress ? (
            <div className="border-t border-[#ececef] px-4 py-3 text-xs dark:border-[#27272a]">
              <div className="mb-1 text-[9px] font-bold uppercase tracking-[0.4px] text-[#71717a] dark:text-[#a1a1aa]">Customer address</div>
              <div className="whitespace-pre-wrap font-medium">{invoice.invoice.customerAddress}</div>
            </div>
          ) : null}
          {invoiceNote ? (
            <div className="border-t border-[#ececef] px-4 py-3 text-xs dark:border-[#27272a]">
              <div className="mb-1 text-[9px] font-bold uppercase tracking-[0.4px] text-[#71717a] dark:text-[#a1a1aa]">Invoice note</div>
              <div className="whitespace-pre-wrap font-medium"><span className="bg-[#fde047] [box-decoration-break:clone] px-0.5 text-black">{invoiceNote}</span></div>
            </div>
          ) : null}
          <div className="border-t border-[#ececef] dark:border-[#27272a]">
            {lineGroups.map((group) => (
              <ReadOnlyInvoiceGroup
                key={group.label}
                label={group.label}
                keys={group.keys}
                invoice={invoice.invoice}
                currency={invoice.currency}
              />
            ))}
            <div className="flex items-center justify-between border-t border-[#d4d4d8] bg-[#18181b] px-4 py-3 text-sm font-extrabold text-white dark:border-[#3f3f46]">
              <span>Invoice total</span>
              <span className="tabular-nums">{formatInvoiceMoney(invoiceTotal(invoice.invoice), invoice.currency)}</span>
            </div>
          </div>
        </section>

        <ClientInvoicePdfPreview input={pdfInput} inputError={billToError} />
      </div>
    </section>
  )
}

function ReadOnlyInvoiceGroup({
  label,
  keys,
  invoice,
  currency,
}: {
  label: string
  keys: InvoiceLineKey[]
  invoice: AdminInvoiceOverview["invoice"]
  currency: AdminInvoiceOverview["currency"]
}) {
  const displayedKeys = nonZeroInvoiceLineKeys(keys, invoice.lines)
  if (!displayedKeys.length) return null

  return (
    <div className="border-b border-[#ececef] last:border-b-0 dark:border-[#27272a]">
      <div className="bg-[#fafafa] px-4 py-1.5 text-[9px] font-extrabold uppercase tracking-[0.45px] text-[#71717a] dark:bg-[#18181b] dark:text-[#a1a1aa]">{label}</div>
      {displayedKeys.map((key) => (
        <div key={key} className="flex items-center justify-between gap-4 px-4 py-2 text-xs">
          <span className="text-[#52525b] dark:text-[#d4d4d8]">{labelsByKey.get(key) ?? key}</span>
          <span className="font-bold tabular-nums">{formatInvoiceMoney(invoice.lines[key], currency)}</span>
        </div>
      ))}
    </div>
  )
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-[#f4f4f6] py-2 text-xs last:border-b-0 dark:border-[#27272a]">
      <span className="text-[#71717a] dark:text-[#a1a1aa]">{label}</span>
      <span className="text-right font-bold">{value}</span>
    </div>
  )
}

function formatDate(value: string) {
  if (!value) return "Not set"
  const date = new Date(`${value}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime())) return "Not set"
  return date.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
}
