"use client"

import type { ReactNode } from "react"
import { Copy, FileText, Plus, Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ClientInvoicePdfPreview } from "@/components/workspace/client-invoice-pdf-preview"
import type { PdfInvoiceInput } from "@/lib/client-invoice-pdf"
import { ESTIMATE_NOTE_MAX_LENGTH } from "@/lib/estimate-note"
import {
  formatInvoiceMoney,
  invoiceLineDefinitions,
  invoiceSummary,
  invoiceTotal,
  parseInvoiceAmount,
  type InvoiceRecord,
  type InvoiceRecordUpdate,
} from "@/lib/invoice-lines"
import type { Currency } from "@/lib/estimate-totals"
import { cn } from "@/lib/utils"

const lineGroups = [
  { id: "labor", label: "Event consulting" },
  { id: "equipment", label: "Hardware rentals" },
  { id: "shipping", label: "Shipping, supplies & circuits" },
  { id: "expenses", label: "Expenses" },
  { id: "tax", label: "Taxes & discounts" },
] as const

export function InvoicingView({
  invoices,
  selectedInvoiceId,
  currency,
  estimateTotal,
  showDemoClientFields,
  customerName,
  customerBillTo,
  customerBillToLoaded,
  customerBillToError,
  projectId,
  projectName,
  projectLocation,
  clientVendorId,
  onSelect,
  onCreate,
  onDuplicate,
  onDelete,
  onUpdate,
}: {
  invoices: InvoiceRecord[]
  selectedInvoiceId: string | null
  currency: Currency
  estimateTotal: number
  showDemoClientFields: boolean
  customerName: string
  customerBillTo: string | null
  customerBillToLoaded: boolean
  customerBillToError: string | null
  projectId: string
  projectName: string
  projectLocation: string
  clientVendorId: string
  onSelect: (invoiceId: string) => void
  onCreate: () => void
  onDuplicate: (invoiceId: string) => void
  onDelete: (invoiceId: string) => void
  onUpdate: (invoiceId: string, changes: InvoiceRecordUpdate) => void
}) {
  const selectedInvoice = invoices.find((invoice) => invoice.id === selectedInvoiceId) ?? null
  const summary = invoiceSummary(estimateTotal, invoices)
  const pdfInput: PdfInvoiceInput | null = selectedInvoice && customerBillToLoaded
    ? {
        invoice: selectedInvoice,
        customerName,
        customerBillTo,
        projectId,
        projectName,
        projectLocation,
        includeDemoClientFields: showDemoClientFields,
        clientVendorId,
        currency,
      }
    : null

  function updateField(changes: InvoiceRecordUpdate) {
    if (selectedInvoice) onUpdate(selectedInvoice.id, changes)
  }

  return (
    <div className="max-w-6xl">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold text-[#18181b] dark:text-[#f4f4f5]">Invoicing</h2>
          <p className="mt-0.5 text-xs text-[#71717a] dark:text-[#a1a1aa]">
            Create invoices without changing the estimate or its saved revisions.
          </p>
        </div>
        <Button size="sm" onClick={onCreate}>
          <Plus data-icon="inline-start" />
          New invoice
        </Button>
      </div>

      <div className="mb-4 grid overflow-hidden rounded-[10px] border border-[#d4d4d8] bg-white sm:grid-cols-3 dark:border-[#27272a] dark:bg-[#131316]">
        <InvoiceSummaryMetric label="Estimate total" value={summary.estimate} currency={currency} />
        <InvoiceSummaryMetric label="Invoiced to date" value={summary.invoiced} currency={currency} />
        <InvoiceSummaryMetric label="Remaining" value={summary.remaining} currency={currency} alert={summary.remaining < 0} />
      </div>

      {!invoices.length ? (
        <div className="rounded-[10px] border border-dashed border-[#d4d4d8] bg-white px-6 py-14 text-center dark:border-[#3f3f46] dark:bg-[#131316]">
          <FileText className="mx-auto size-6 text-[#a1a1aa]" />
          <div className="mt-3 text-sm font-bold text-[#27272a] dark:text-[#f4f4f5]">No invoices yet</div>
          <div className="mt-1 text-xs text-[#71717a] dark:text-[#a1a1aa]">Create the first invoice from this estimate.</div>
        </div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
          <div className="overflow-hidden rounded-[10px] border border-[#d4d4d8] bg-white dark:border-[#27272a] dark:bg-[#131316]">
            <div className="border-b border-[#ececef] bg-[#fafafa] px-4 py-2.5 text-xs font-bold dark:border-[#27272a] dark:bg-[#18181b]">
              Invoices
            </div>
            <div className="divide-y divide-[#ececef] dark:divide-[#27272a]">
              {invoices.map((invoice, index) => (
                <button
                  key={invoice.id}
                  type="button"
                  onClick={() => onSelect(invoice.id)}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition",
                    selectedInvoiceId === invoice.id
                      ? "bg-[#eef2ff] dark:bg-[#1e1b4b]"
                      : "hover:bg-[#fafafa] dark:hover:bg-[#18181b]"
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-extrabold text-[#18181b] dark:text-[#f4f4f5]">
                      {invoice.number ? `Invoice #${invoice.number}` : `Invoice ${index + 1}`}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-[#71717a] dark:text-[#a1a1aa]">
                      {invoice.date || "No date"}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs font-extrabold tabular-nums text-[#18181b] dark:text-[#f4f4f5]">
                    {formatInvoiceMoney(invoiceTotal(invoice), currency)}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {selectedInvoice ? (
            <div className="min-w-0">
              <section className="overflow-hidden rounded-[10px] border border-[#d4d4d8] bg-white dark:border-[#27272a] dark:bg-[#131316]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ececef] bg-[#fafafa] px-4 py-3 dark:border-[#27272a] dark:bg-[#18181b]">
                <div>
                  <div className="text-xs font-extrabold text-[#18181b] dark:text-[#f4f4f5]">
                    {selectedInvoice.number ? `Invoice #${selectedInvoice.number}` : "Unnumbered invoice"}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#71717a] dark:text-[#a1a1aa]">Edits save automatically with this estimate.</div>
                </div>
                <div className="flex items-center gap-2">
                  <Button size="xs" variant="outline" onClick={() => onDuplicate(selectedInvoice.id)}>
                    <Copy data-icon="inline-start" />
                    Duplicate
                  </Button>
                  <Button size="xs" variant="destructive" onClick={() => onDelete(selectedInvoice.id)}>
                    <Trash2 data-icon="inline-start" />
                    Delete
                  </Button>
                </div>
              </div>

              <div className="grid gap-x-3 gap-y-3 border-b border-[#ececef] px-4 py-4 sm:grid-cols-2 lg:grid-cols-4 dark:border-[#27272a]">
                <InvoiceField label="Invoice Number">
                  <Input
                    aria-label="Invoice Number"
                    value={selectedInvoice.number}
                    onChange={(event) => updateField({ number: event.target.value.slice(0, 40) })}
                    placeholder="Required for download"
                  />
                </InvoiceField>
                <InvoiceField label="Invoice date">
                  <Input
                    aria-label="Invoice date"
                    type="date"
                    value={selectedInvoice.date}
                    onChange={(event) => updateField({ date: event.target.value })}
                  />
                </InvoiceField>
                <InvoiceField label="Estimate provided for">
                  <Input
                    aria-label="Estimate provided for"
                    value={selectedInvoice.providedFor}
                    onChange={(event) => updateField({ providedFor: event.target.value.slice(0, 120) })}
                  />
                </InvoiceField>
                <InvoiceField label="Project invoice label">
                  <Input
                    aria-label="Project invoice label"
                    value={selectedInvoice.projectIdLabel}
                    onChange={(event) => updateField({ projectIdLabel: event.target.value.slice(0, 160) })}
                  />
                </InvoiceField>
                <InvoiceField label={`${customerName.trim() || "Customer"} PO number`}>
                  <Input
                    aria-label="Customer PO number"
                    value={selectedInvoice.clientPoNumber ?? ""}
                    onChange={(event) => updateField({ clientPoNumber: event.target.value.slice(0, 80) })}
                  />
                </InvoiceField>
                <InvoiceField label="Customer address" className="sm:col-span-2 lg:col-span-4">
                  <textarea
                    aria-label="Customer address"
                    value={selectedInvoice.customerAddress ?? ""}
                    maxLength={800}
                    rows={4}
                    placeholder="Customer name and billing address"
                    onChange={(event) => updateField({ customerAddress: event.target.value })}
                    className="flex min-h-24 w-full resize-y rounded-md border border-[#d4d4d8] bg-white px-3 py-2 text-sm text-[#18181b] outline-none transition placeholder:text-[#a1a1aa] focus:border-[#a1a1aa] focus:ring-2 focus:ring-[#18181b]/10 dark:border-[#3f3f46] dark:bg-[#09090b] dark:text-[#f4f4f5] dark:focus:border-[#71717a]"
                  />
                </InvoiceField>
                <InvoiceField label="Invoice note" className="sm:col-span-2 lg:col-span-4">
                  <Input
                    aria-label="Invoice note"
                    value={selectedInvoice.note}
                    maxLength={ESTIMATE_NOTE_MAX_LENGTH}
                    placeholder="Optional customer-facing note"
                    onChange={(event) => updateField({ note: event.target.value })}
                  />
                </InvoiceField>
              </div>

              <div>
                <div className="grid grid-cols-[minmax(0,1fr)_150px] border-b border-[#ececef] bg-[#fafafa] px-4 py-2 text-[9px] font-bold uppercase tracking-[0.35px] text-[#71717a] dark:border-[#27272a] dark:bg-[#18181b] dark:text-[#a1a1aa]">
                  <span>Invoice line</span>
                  <span className="text-right">Amount</span>
                </div>
                {lineGroups.map((group) => {
                  const lines = invoiceLineDefinitions.filter((line) => line.group === group.id)
                  return (
                    <div key={group.id}>
                      <div className="border-b border-[#ececef] bg-[#f4f4f5] px-4 py-1.5 text-[10px] font-extrabold uppercase tracking-[0.3px] text-[#52525b] dark:border-[#27272a] dark:bg-[#18181b] dark:text-[#d4d4d8]">
                        {group.label}
                      </div>
                      {lines.map((line) => {
                        const discount = line.key === "eventDiscount"
                        return (
                          <div key={line.key} className="grid min-h-11 grid-cols-[minmax(0,1fr)_150px] items-center border-b border-[#ececef] px-4 py-1.5 last:border-b-0 dark:border-[#27272a]">
                            <label htmlFor={`invoice-line-${line.key}`} className="pr-3 text-xs font-semibold text-[#27272a] dark:text-[#e4e4e7]">
                              {line.label}
                            </label>
                            <div className="flex items-center rounded-md border border-[#e4e4e7] bg-white px-2 focus-within:ring-2 focus-within:ring-[#18181b]/10 dark:border-[#3f3f46] dark:bg-[#09090b]">
                              <span className="text-xs font-semibold text-[#a1a1aa]">
                                {discount ? "−" : ""}{currency === "GBP" ? "£" : "$"}
                              </span>
                              <input
                                id={`invoice-line-${line.key}`}
                                aria-label={line.label}
                                inputMode="decimal"
                                value={discount ? Math.abs(selectedInvoice.lines[line.key]) : selectedInvoice.lines[line.key]}
                                onChange={(event) => {
                                  const amount = parseInvoiceAmount(event.target.value)
                                  updateField({
                                    lines: {
                                      ...selectedInvoice.lines,
                                      [line.key]: discount ? -amount : amount,
                                    },
                                  })
                                }}
                                className="h-8 min-w-0 flex-1 bg-transparent px-1 text-right text-xs font-bold tabular-nums text-[#18181b] outline-none dark:text-[#f4f4f5]"
                              />
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )
                })}
                <div className="flex items-center justify-between border-t-2 border-[#18181b] bg-[#f4f4f5] px-4 py-3 text-sm font-extrabold dark:border-[#f4f4f5] dark:bg-[#18181b]">
                  <span>Invoice total</span>
                  <span className="tabular-nums">{formatInvoiceMoney(invoiceTotal(selectedInvoice), currency)}</span>
                </div>
              </div>
              </section>
              <ClientInvoicePdfPreview
                key={selectedInvoice.id}
                input={pdfInput}
                inputError={customerBillToError}
              />
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}

function InvoiceSummaryMetric({
  label,
  value,
  currency,
  alert,
}: {
  label: string
  value: number
  currency: Currency
  alert?: boolean
}) {
  return (
    <div className="border-b border-[#e4e4e7] px-4 py-3 last:border-b-0 sm:border-b-0 sm:border-r sm:last:border-r-0 dark:border-[#27272a]">
      <div className="text-[9px] font-bold uppercase tracking-[0.35px] text-[#a1a1aa]">{label}</div>
      <div className={cn("mt-0.5 text-lg font-extrabold tabular-nums", alert ? "text-[#dc2626] dark:text-[#f87171]" : "text-[#18181b] dark:text-[#f4f4f5]")}>
        {formatInvoiceMoney(value, currency)}
      </div>
    </div>
  )
}

function InvoiceField({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={cn("min-w-0", className)}>
      <span className="mb-1 block text-[9px] font-bold uppercase tracking-[0.35px] text-[#71717a] dark:text-[#a1a1aa]">{label}</span>
      {children}
    </label>
  )
}
