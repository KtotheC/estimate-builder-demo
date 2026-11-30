"use client"

import Image from "next/image"
import * as React from "react"

import {
  buildCustomerAssetSchedule,
  customerAssetScheduleTotal,
  equipmentLineDisplayDetail,
} from "@/lib/customer-assets"
import {
  buildClientEstimateDocumentData,
  type ClientEstimateDocumentLine,
} from "@/lib/client-estimate-pdf"
import { displayedEstimateNote } from "@/lib/estimate-note"
import {
  estimateDocumentHeaderFields,
  estimateCompanyDetails,
  type EstimateMarket,
} from "@/lib/estimate-company-details"
import {
  type Currency,
  type EstimateTotals,
} from "@/lib/estimate-totals"
import { cn } from "@/lib/utils"

type PrintEstimateLine = ClientEstimateDocumentLine & {
  bold?: boolean
}

export function ClientEstimatePrintDocument({
  customerName,
  projectName,
  projectId,
  startDate,
  endDate,
  estimateProvidedFor,
  projectLocation,
  estimateNote,
  quotedBy,
  quoteCreated,
  ukQuoteNumber,
  showDemoClientFields,
  clientVendorId,
  clientPoNumber,
  totals,
  currency,
  market,
}: {
  customerName: string
  projectName: string
  projectId: string
  startDate: string
  endDate: string
  estimateProvidedFor: string
  projectLocation: string
  estimateNote: string
  quotedBy: string
  quoteCreated: string
  ukQuoteNumber: string
  showDemoClientFields: boolean
  clientVendorId: string
  clientPoNumber: string
  totals: EstimateTotals
  currency: Currency
  market: EstimateMarket
}) {
  const estimate = buildClientEstimateDocumentData(totals, customerName, {
    currency,
    aggregateEquipment: true,
  })
  const customerAssets = buildCustomerAssetSchedule(totals.areas.map((area) => area.area))
  const customerAssetsTotal = customerAssetScheduleTotal(customerAssets)
  const customerAssetLabel = customerName.trim() || "Customer"
  const documentNote = displayedEstimateNote(estimateNote)
  const company = estimateCompanyDetails(market, currency)
  const noteLineCount = documentNote ? Math.max(1, Math.ceil(documentNote.length / 130)) : 0
  const tableTopInches = documentNote ? 2.94 + noteLineCount * 0.15 + 0.08 : 2.95
  const metaFields = estimateDocumentHeaderFields({
    estimateProvidedFor,
    projectName,
    projectLocation,
    startDate,
    endDate,
    quotedBy,
    quoteCreated,
    ukQuoteNumber,
    market,
    currency,
  })
  const compactMeta = metaFields.length > 7

  return (
    <div className="hidden bg-white text-black print:block" data-testid="client-estimate-print-document">
      <article className="relative mx-auto h-[11in] w-[8.5in] overflow-hidden bg-white font-sans text-[8.5px] leading-tight text-black [print-color-adjust:exact]">
        <header>
          <div className="absolute left-[1.18in] top-[1.03in]">
            <Image
              src="/demo-logo.png"
              alt="Demo Event Services"
              width={248}
              height={160}
              priority
              className="h-auto w-[1.6in]"
            />
          </div>

          <div className="absolute left-0 top-[1.78in] w-[8.5in] text-center text-[12px] font-black">
            Project ID: {projectId || "-"}
          </div>

          <div
            className={cn(
              "absolute right-[0.74in] text-right text-[8px] leading-snug",
              market === "UK" ? "top-[0.62in]" : "top-[0.86in]"
            )}
          >
            {company.website ? (
              <div className="font-bold text-[#0645ad] underline">{company.website}</div>
            ) : null}
            {company.addressLines.map((line, index) => (
              <div
                key={line}
                className={cn(company.emphasizedLineIndexes.includes(index) && "font-bold")}
              >
                {line}
              </div>
            ))}
            {showDemoClientFields && (
              <>
                <div className="mt-3">
                  <span className="font-bold">Vendor ID No:</span> {clientVendorId || "-"}
                </div>
                <div>
                  <span className="font-bold">PO No:</span> {clientPoNumber || "TBD"}
                </div>
              </>
            )}
          </div>
        </header>

        <dl
          className={cn(
            "absolute left-[1.18in] top-[2.23in] grid w-[3.55in] grid-cols-[1.35in_1fr] gap-x-3 gap-y-0 font-bold",
            compactMeta ? "text-[8.5px] leading-none" : "text-[9px] leading-[1.1]"
          )}
        >
          {metaFields.map(([label, value]) => (
            <React.Fragment key={label}>
              <dt>{label}:</dt>
              <dd>{value || "-"}</dd>
            </React.Fragment>
          ))}
        </dl>

        {documentNote ? (
          <p className="absolute left-[1.18in] top-[2.94in] w-[6.58in] text-right text-[8.5px] leading-[1.6]">
            <span className="bg-[#fde047] [box-decoration-break:clone] px-0.5 text-black">{documentNote}</span>
          </p>
        ) : null}

        <section
          className="absolute left-[1.18in] w-[6.58in]"
          style={{ top: `${tableTopInches}in` }}
        >
          <table className="w-full border-collapse border-2 border-black text-[8.5px]">
            <colgroup>
              <col />
              <col className="w-[0.74in]" />
            </colgroup>
            <tbody>
              <tr>
                <th className="border border-black bg-[#f4f4f5] py-0.5 text-center text-[10px] font-black">{estimate.tableTitle}</th>
                <th className="border border-black bg-[#f4f4f5] py-0.5 text-center text-[10px] font-black">Price</th>
              </tr>

              <PrintFeeSection
                title={estimate.projectManagement.title}
                lines={estimate.projectManagement.lines}
                subtotal={estimate.projectManagement.subtotal}
                currency={currency}
              />
              <PrintFeeSection
                title={estimate.inventory.title}
                lines={estimate.inventory.lines}
                subtotal={estimate.inventory.subtotal}
                currency={currency}
              />
              <PrintFeeSection
                title={estimate.technicalSupport.title}
                lines={estimate.technicalSupport.lines}
                subtotal={estimate.technicalSupport.subtotal}
                currency={currency}
              />
              <PrintTotalRow label="Labor Total" amount={estimate.laborTotal} currency={currency} />

              {estimate.hardwareRentals.lines.length ? (
                <>
                  <PrintGroupHeader label={estimate.hardwareRentals.title} />
                  <PrintFeeSection
                    title=""
                    lines={estimate.hardwareRentals.lines}
                    subtotal={estimate.hardwareRentals.subtotal}
                    currency={currency}
                    compact
                  />
                </>
              ) : null}

              <PrintGroupHeader label={estimate.shippingSuppliesIsp.title} />
              <PrintFeeSection
                title=""
                lines={estimate.shippingSuppliesIsp.lines}
                subtotal={estimate.shippingSuppliesIsp.subtotal}
                currency={currency}
                compact
              />

              <PrintGroupHeader label={estimate.expenses.title} />
              <PrintFeeSection
                title=""
                lines={estimate.expenses.lines}
                subtotal={estimate.expenses.subtotal}
                currency={currency}
                compact
              />

              <tr aria-hidden="true" className="h-[12px]">
                <td className="border-x border-black" />
                <td className="border-x border-black" />
              </tr>
              <PrintGroupHeader label="Estimate Summary" emphasis />
              {estimate.summaryRows.map((row, index) => (
                <React.Fragment key={row.id}>
                  {row.group === "adjustment" && estimate.summaryRows[index - 1]?.group === "category" ? (
                    <tr aria-hidden="true" className="h-[7px]">
                      <td className="border-x border-b border-black" />
                      <td className="border-x border-b border-black" />
                    </tr>
                  ) : null}
                  <PrintSummaryRow
                    label={row.label}
                    amount={row.amount}
                    currency={currency}
                    zeroDash={row.zeroDash}
                    final={row.final}
                  />
                </React.Fragment>
              ))}
            </tbody>
          </table>

          {company.legalFooter ? (
            <footer className="mt-[0.38in] grid grid-cols-[max-content_1fr_max-content] items-center gap-4 whitespace-nowrap font-serif text-[6.5px] leading-none">
              <span>{company.legalFooter.registration}</span>
              <span className="text-center">{company.legalFooter.registeredOffice}</span>
              <span className="text-right">{company.legalFooter.vatNumber}</span>
            </footer>
          ) : null}
        </section>
      </article>

      {customerAssets.length ? (
        <article className="relative mx-auto h-[11in] w-[8.5in] break-before-page overflow-hidden bg-white font-sans text-black [print-color-adjust:exact]">
          <Image
            src="/demo-logo.png"
            alt="Demo Event Services"
            width={248}
            height={160}
            className="absolute left-[1.18in] top-[1.03in] h-auto w-[1.6in]"
          />
          <div className="absolute right-[0.74in] top-[0.72in] text-right text-[8px] font-bold">www.example.com</div>
          <div className="absolute left-0 top-[1.53in] w-[8.5in] text-center text-[11px] font-black">
            Project ID: {projectId || "-"}
          </div>

          <section className="absolute left-[1.18in] top-[2.16in] w-[6.58in]">
            <h1 className="pl-2 text-[20px] font-black leading-none">{customerAssetLabel} Assets</h1>
            <p className="mt-2 pl-2 text-[11px] font-semibold">
              {`${customerAssetLabel} owned equipment - not billed by us`}
            </p>
            <p className="mt-1 pl-2 text-[9px] text-[#52525b]">These assets are excluded from project totals.</p>

            <table className="mt-4 w-full table-fixed border-collapse border-2 border-black text-[9px]">
              <colgroup>
                <col className="w-[3.1in]" />
                <col />
                <col className="w-[1.05in]" />
              </colgroup>
              <thead>
                <tr className="h-[24px] bg-[#f4f4f5] text-left text-[9px] font-black">
                  <th className="border-b border-black px-2">Asset</th>
                  <th className="border-b border-black px-2">Detail</th>
                  <th className="border-b border-black px-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {customerAssets.flatMap((area) =>
                  area.items.map((item, itemIndex) => (
                    <tr key={`${area.areaId}-${item.id}-${itemIndex}`} className="h-[29px] border-b border-[#d4d4d8] align-middle">
                      <td className="px-2 font-bold">{item.name}</td>
                      <td className="px-2 text-[#52525b]">{equipmentLineDisplayDetail(item, currency)}</td>
                      <td className="px-2 tabular-nums"><PrintAmount amount={item.value} currency={currency} /></td>
                    </tr>
                  ))
                )}
                <tr className="h-[30px] bg-[#e5e5e5] font-black">
                  <td colSpan={2} className="px-2 text-right">{customerAssetLabel} Assets Total</td>
                  <td className="px-2 tabular-nums"><PrintAmount amount={customerAssetsTotal} currency={currency} /></td>
                </tr>
              </tbody>
            </table>
          </section>
        </article>
      ) : null}
    </div>
  )
}

function PrintGroupHeader({ label, emphasis }: { label: string; emphasis?: boolean }) {
  return (
    <tr>
      <td className={cn("border-x border-y border-black bg-[#e5e5e5] py-[2px] text-center text-[9px] font-black leading-none", emphasis && "py-[5px] text-[11px]")}>
        {label}
      </td>
      <td className="border-x border-y border-black bg-[#e5e5e5]" />
    </tr>
  )
}

function PrintFeeSection({
  title,
  lines,
  subtotal,
  currency,
  compact,
}: {
  title: string
  lines: PrintEstimateLine[]
  subtotal: number
  currency: Currency
  compact?: boolean
}) {
  return (
    <>
      {title && (
        <tr>
          <td className="border-x border-black px-1 pb-px pt-[3px] text-[8.5px] font-black leading-none">{title}</td>
          <td className="border-x border-black" />
        </tr>
      )}
      {lines.map((line, index) => (
        <PrintLineRow key={`${line.label}-${index}`} line={line} currency={currency} compact={compact} />
      ))}
      <PrintTotalRow label="Sub Total" amount={subtotal} currency={currency} />
      <tr aria-hidden="true">
        <td className="h-[2px] border-x border-black" />
        <td className="h-[2px] border-x border-black" />
      </tr>
    </>
  )
}

function PrintLineRow({ line, currency, compact }: { line: PrintEstimateLine; currency: Currency; compact?: boolean }) {
  return (
    <tr className="h-[12px]">
      <td className={cn("border-x border-black px-1 text-left leading-none", compact ? "py-0" : "py-px", line.bold && "font-bold")}>
        {line.label}
      </td>
      <td className="border-x border-black px-1 tabular-nums">
        <PrintAmount amount={line.amount} currency={currency} zeroDash={line.zeroDash} />
      </td>
    </tr>
  )
}

function PrintTotalRow({ label, amount, currency }: { label: string; amount: number; currency: Currency }) {
  return (
    <tr className="h-[14px]">
      <td className="border-x border-black px-1 py-px text-right font-black leading-none">{label}</td>
      <td className="border-x border-black px-1 py-px font-black leading-none tabular-nums underline decoration-2 underline-offset-2">
        <PrintAmount amount={amount} currency={currency} />
      </td>
    </tr>
  )
}

function PrintSummaryRow({
  label,
  amount,
  currency,
  zeroDash,
  final,
}: {
  label: string
  amount: number
  currency: Currency
  zeroDash?: boolean
  final?: boolean
}) {
  return (
    <tr className={cn("h-[15px]", final && "h-[17px] bg-[#e5e5e5]")}>
      <td className={cn("border-x border-black px-1 py-px leading-none", final && "font-black")}>{label}</td>
      <td className={cn("border-x border-black px-1 py-px leading-none tabular-nums", final && "font-black")}>
        <PrintAmount amount={amount} currency={currency} zeroDash={zeroDash} />
      </td>
    </tr>
  )
}

function PrintAmount({
  amount,
  currency,
  zeroDash,
}: {
  amount: number
  currency: Currency
  zeroDash?: boolean
}) {
  return (
    <span className="flex w-full items-baseline justify-between gap-1">
      <span>{currencySymbol(currency)}</span>
      <span>{printAmount(amount, currency, zeroDash)}</span>
    </span>
  )
}

function printAmount(value: number, currency: Currency, zeroDash = false) {
  if (zeroDash && Math.abs(value) < 0.005) return "-"
  // Accounting style: negatives (e.g. the customer event discount) render in parentheses.
  const formatted = new Intl.NumberFormat(currency === "GBP" ? "en-GB" : "en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(value))
  return value < 0 ? `(${formatted})` : formatted
}

function currencySymbol(currency: Currency) {
  return currency === "GBP" ? "£" : "$"
}
