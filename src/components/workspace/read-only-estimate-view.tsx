"use client"

import * as React from "react"
import { ArrowLeft, FileDown, Tag } from "lucide-react"

import { Button } from "@/components/ui/button"
import { EstimateBreakdownView } from "@/components/workspace/breakdown-view"
import { equipmentLineDisplayDetail } from "@/lib/customer-assets"
import {
  DEMO_CLIENT_CUSTOMER_ID,
  AreaIdentity,
  codeStyle,
  customerName,
  estimateTotalsForDraft,
  formatShortDateTime,
  isRecord,
  money,
  priceBookForId,
  priceBookForMarket,
  safeDraft,
  safeEstimateVersions,
  safeMarket,
  staffGridRoleName,
  type EstimateStatus,
  type EstimateVersion,
  type PricingOptions,
  type ReadOnlyEstimateTab,
  type WorkspaceDraft,
} from "@/components/workspace/workspace-foundation"
import type { AdminEstimateOverview } from "@/lib/admin-estimate-overview"
import {
  buildClientEstimateDocumentData,
  downloadClientEstimatePdf,
  type ClientEstimateDocumentLine,
  type ClientEstimateDocumentSection,
} from "@/lib/client-estimate-pdf"
import { buildDateColumns, formatDateRange, normalizeDateRange, type DateColumn } from "@/lib/dates"
import {
  areaLabor,
  codeKey,
  manualPlanningCodes,
  normalizeIspCircuits,
  roleTotal,
  type Area,
  type Currency,
  type EquipmentLine,
  type EstimateTotals,
  type PriceBook,
} from "@/lib/estimate-totals"
import { isDemoClientCustomer } from "@/lib/project-options"
import { cn } from "@/lib/utils"

export function ReadOnlyEstimateView({
  estimate,
  pricingOptions,
  onBack,
}: {
  estimate: AdminEstimateOverview
  pricingOptions: PricingOptions
  onBack: () => void
}) {
  const document = React.useMemo(
    () => (isRecord(estimate.estimateDocument) ? estimate.estimateDocument : {}),
    [estimate.estimateDocument]
  )
  const currentDraft = React.useMemo(() => safeDraft(document.draft), [document])
  const versions = React.useMemo(
    () => safeEstimateVersions(document.versions).sort((left, right) => right.version - left.version),
    [document]
  )
  const [selectedVersionId, setSelectedVersionId] = React.useState<string | null>(null)
  const [tab, setTab] = React.useState<ReadOnlyEstimateTab>("staff")
  const [pdfExporting, setPdfExporting] = React.useState(false)
  const selectedVersion = versions.find((version) => version.id === selectedVersionId) ?? null
  const draft = selectedVersion?.draft ?? currentDraft

  if (!draft) {
    return (
      <section className="min-h-screen bg-[#f4f4f5] px-[22px] py-5 dark:bg-[#09090b]">
        <Button size="sm" variant="outline" onClick={onBack}>
          <ArrowLeft data-icon="inline-start" />
          All estimates
        </Button>
        <div className="mt-4 rounded-lg border border-[#fecaca] bg-[#fef2f2] p-4 text-sm text-[#991b1b]">
          This saved estimate could not be read.
        </div>
      </section>
    )
  }

  const market = safeMarket(draft.market)
  const dateRange = normalizeDateRange(draft.startDate, draft.endDate)
  const dates = buildDateColumns(dateRange.startDate, dateRange.endDate)
  const priceBook = priceBookForMarket(draft.priceBookSnapshot ?? priceBookForId(draft.priceBookId, pricingOptions), market)
  const totals = estimateTotalsForDraft(draft, pricingOptions)
  const customer = pricingOptions.customers.find((item) => item.id === draft.customerId) ?? null
  const customerLabel = customerName(draft.customerId, pricingOptions)
  const customerDocument = buildClientEstimateDocumentData(totals, customerLabel, {
    currency: priceBook.currency,
    aggregateEquipment: true,
  })
  const revisionLabel = selectedVersion ? `Revision v${selectedVersion.version}` : "Current estimate"
  const tabs: Array<{ value: ReadOnlyEstimateTab; label: string }> = [
    { value: "staff", label: "Staff & dates" },
    { value: "planning", label: "Planning" },
    { value: "expenses", label: "Expenses" },
    { value: "equipment", label: "Equipment" },
    { value: "miscellaneous", label: "Shipping / ISP / Supplies" },
    { value: "breakdown", label: "Breakdown" },
    { value: "estimate", label: "Estimate" },
    { value: "revisions", label: `Revisions (${versions.length})` },
  ]

  async function exportPdf() {
    if (pdfExporting || !draft) return
    setPdfExporting(true)
    try {
      await downloadClientEstimatePdf({
        customerName: customerLabel,
        projectName: draft.projectName,
        projectId: draft.projectId,
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
        estimateProvidedFor: draft.estimateProvidedFor,
        projectLocation: draft.projectLocation,
        quotedBy: draft.quotedBy,
        quoteCreated: draft.quoteCreated,
        ukQuoteNumber: draft.ukQuoteNumber,
        estimateNote: draft.estimateNote,
        includeDemoClientFields: isDemoClientCustomer(customer, DEMO_CLIENT_CUSTOMER_ID),
        clientVendorId: draft.clientVendorId,
        clientPoNumber: draft.clientPoNumber,
        totals,
        currency: priceBook.currency,
        market,
        aggregateEquipment: true,
      })
    } finally {
      setPdfExporting(false)
    }
  }

  return (
    <section className="min-h-screen bg-[#f4f4f5] text-[#18181b] dark:bg-[#09090b] dark:text-[#f4f4f5]">
      <header className="border-b border-[#d4d4d8] bg-white px-[22px] pb-0 pt-4 dark:border-[#27272a] dark:bg-[#131316]">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4">
          <div className="min-w-0">
            <Button size="sm" variant="ghost" className="-ml-2 mb-2" onClick={onBack}>
              <ArrowLeft data-icon="inline-start" />
              All estimates
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-extrabold">
                {draft.projectId || estimate.projectCode} - {draft.projectName || estimate.projectName}
              </h1>
              <span className="rounded-full border border-[#c7d2fe] bg-[#eef2ff] px-2 py-0.5 text-[10px] font-extrabold uppercase text-[#4338ca] dark:border-[#4338ca] dark:bg-[#1e1b4b] dark:text-[#c7d2fe]">
                Read only
              </span>
              <EstimateStatusPill status={draft.status} locked={draft.snapshotLocked} />
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#71717a] dark:text-[#a1a1aa]">
              <span>{estimate.ownerName}</span>
              <span>{estimate.optionName}</span>
              <span>{customerName(draft.customerId, pricingOptions)} - {market}</span>
              {market === "UK" && draft.ukQuoteNumber.trim() ? (
                <span>Quote No: {draft.ukQuoteNumber.trim()}</span>
              ) : null}
              <span>{formatDateRange(dateRange.startDate, dateRange.endDate)} - {dates.length} days</span>
              <span>{revisionLabel}</span>
            </div>
          </div>
          <div className="flex items-stretch gap-2">
            <div className="min-w-[150px] rounded-lg border border-[#d4d4d8] bg-[#fafafa] px-3 py-2 text-right dark:border-[#3f3f46] dark:bg-[#18181b]">
              <div className="text-[9px] font-bold uppercase tracking-[0.45px] text-[#a1a1aa]">Event total</div>
              <div className="mt-0.5 text-lg font-extrabold tabular-nums">{money(totals.eventTotal, priceBook.currency)}</div>
            </div>
            <Button variant="outline" onClick={() => void exportPdf()} disabled={pdfExporting}>
              <FileDown data-icon="inline-start" />
              {pdfExporting ? "Creating PDF" : "Download PDF"}
            </Button>
          </div>
        </div>
        {draft.estimateNote.trim() ? (
          <div className="mb-3 rounded-lg border border-[#d4d4d8] bg-white px-4 py-3 text-xs dark:border-[#27272a] dark:bg-[#131316]">
            <div className="mb-1 text-[9px] font-bold uppercase tracking-[0.4px] text-[#71717a]">Estimate note</div>
            <div className="whitespace-pre-wrap font-medium"><span className="bg-[#fde047] [box-decoration-break:clone] px-0.5 text-black">{draft.estimateNote.trim()}</span></div>
          </div>
        ) : null}
        <nav className="flex min-w-0 gap-1 overflow-x-auto" aria-label="Read-only estimate sections">
          {tabs.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={tab === item.value}
              onClick={() => setTab(item.value)}
              className={cn(
                "h-9 shrink-0 border-b-2 px-3 text-[11px] font-bold transition",
                tab === item.value
                  ? "border-[#18181b] text-[#18181b] dark:border-white dark:text-white"
                  : "border-transparent text-[#71717a] hover:text-[#27272a] dark:hover:text-[#e4e4e7]"
              )}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      <div className="px-[22px] py-5">
        {tab === "breakdown" ? (
          <EstimateBreakdownView
            customerName={customerLabel}
            priceBook={priceBook}
            totals={totals}
            exportingPdf={pdfExporting}
            onExportPdf={() => void exportPdf()}
          />
        ) : tab === "estimate" ? (
          <ReadOnlyClientEstimateDocument data={customerDocument} currency={priceBook.currency} />
        ) : tab === "staff" ? (
          <ReadOnlyStaffGrid draft={draft} dates={dates} currency={priceBook.currency} />
        ) : tab === "planning" ? (
          <ReadOnlyPlanning draft={draft} totals={totals} priceBook={priceBook} />
        ) : tab === "expenses" ? (
          <ReadOnlyExpenses totals={totals} currency={priceBook.currency} />
        ) : tab === "equipment" ? (
          <ReadOnlyEquipment areas={draft.areas} currency={priceBook.currency} customerName={customerLabel} />
        ) : tab === "miscellaneous" ? (
          <ReadOnlyMiscellaneous totals={totals} currency={priceBook.currency} />
        ) : (
          <ReadOnlyRevisionList
            currentDraft={currentDraft}
            versions={versions}
            selectedVersionId={selectedVersionId}
            currency={priceBook.currency}
            onSelect={setSelectedVersionId}
          />
        )}
      </div>
    </section>
  )
}

function ReadOnlyClientEstimateDocument({
  data,
  currency,
}: {
  data: ReturnType<typeof buildClientEstimateDocumentData>
  currency: Currency
}) {
  return (
    <section className="mx-auto w-full max-w-[960px]">
      <div className="mb-3.5">
        <div className="text-sm font-bold">Estimate document</div>
      </div>
      <div className="overflow-x-auto rounded-lg border border-[#d4d4d8] bg-white dark:border-[#3f3f46] dark:bg-[#131316]">
        <table className="w-full min-w-[720px] table-fixed border-collapse text-[13px]">
          <colgroup>
            <col />
            <col className="w-[180px]" />
          </colgroup>
          <thead>
            <tr className="bg-[#f4f4f5] dark:bg-[#202024]">
              <th className="border-b border-r border-[#d4d4d8] px-4 py-2.5 text-center text-sm font-extrabold dark:border-[#3f3f46]">
                {data.tableTitle}
              </th>
              <th className="border-b border-[#d4d4d8] px-4 py-2.5 text-center text-sm font-extrabold dark:border-[#3f3f46]">
                Price
              </th>
            </tr>
          </thead>
          <tbody>
            <ReadOnlyDocumentSection section={data.projectManagement} currency={currency} />
            <ReadOnlyDocumentSection section={data.inventory} currency={currency} />
            <ReadOnlyDocumentSection section={data.technicalSupport} currency={currency} />
            <ReadOnlyDocumentTotalRow label="Labor Total" amount={data.laborTotal} currency={currency} />

            {data.hardwareRentals.lines.length ? (
              <>
                <ReadOnlyDocumentGroupHeader label={data.hardwareRentals.title} />
                <ReadOnlyDocumentSection section={data.hardwareRentals} currency={currency} hideTitle />
              </>
            ) : null}

            <ReadOnlyDocumentGroupHeader label={data.shippingSuppliesIsp.title} />
            <ReadOnlyDocumentSection section={data.shippingSuppliesIsp} currency={currency} hideTitle />

            <ReadOnlyDocumentGroupHeader label={data.expenses.title} />
            <ReadOnlyDocumentSection section={data.expenses} currency={currency} hideTitle />

            <tr aria-hidden="true">
              <th className="border-r border-[#d4d4d8] py-1.5 dark:border-[#3f3f46]" />
              <td />
            </tr>
            <ReadOnlyDocumentGroupHeader label="Estimate Summary" emphasis />
            {data.summaryRows.map((row, index) => (
              <React.Fragment key={row.id}>
                {row.group === "adjustment" && data.summaryRows[index - 1]?.group === "category" ? (
                  <tr aria-hidden="true">
                    <th className="border-b border-r border-[#a1a1aa] pt-1.5 dark:border-[#52525b]" />
                    <td className="border-b border-[#a1a1aa] pt-1.5 dark:border-[#52525b]" />
                  </tr>
                ) : null}
                <ReadOnlyDocumentSummaryRow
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
      </div>
    </section>
  )
}

function ReadOnlyDocumentSection({
  section,
  currency,
  hideTitle = false,
}: {
  section: ClientEstimateDocumentSection
  currency: Currency
  hideTitle?: boolean
}) {
  return (
    <>
      {!hideTitle ? (
        <tr>
          <th className="border-r border-[#d4d4d8] px-4 pb-1 pt-3 text-left text-sm font-extrabold dark:border-[#3f3f46]">
            {section.title}
          </th>
          <td className="border-[#d4d4d8] dark:border-[#3f3f46]" />
        </tr>
      ) : null}
      {section.lines.map((line, index) => (
        <ReadOnlyDocumentLineRow key={`${line.label}-${index}`} line={line} currency={currency} />
      ))}
      <ReadOnlyDocumentTotalRow label="Sub Total" amount={section.subtotal} currency={currency} />
      <tr aria-hidden="true">
        <td className="h-2 border-r border-[#d4d4d8] dark:border-[#3f3f46]" />
        <td className="h-2" />
      </tr>
    </>
  )
}

function ReadOnlyDocumentGroupHeader({ label, emphasis }: { label: string; emphasis?: boolean }) {
  return (
    <tr className="bg-[#e5e7eb] dark:bg-[#27272a]">
      <th className={cn("border-y border-r border-[#a1a1aa] px-4 py-1.5 text-center text-sm font-extrabold dark:border-[#52525b]", emphasis && "py-2.5")}>{label}</th>
      <td className="border-y border-[#a1a1aa] dark:border-[#52525b]" />
    </tr>
  )
}

function ReadOnlyDocumentLineRow({
  line,
  currency,
}: {
  line: ClientEstimateDocumentLine
  currency: Currency
}) {
  return (
    <tr>
      <td className="border-r border-[#d4d4d8] px-4 py-1.5 dark:border-[#3f3f46]">{line.label}</td>
      <td className="px-4 py-1.5 text-right font-semibold tabular-nums">
        <ReadOnlyDocumentAmount amount={line.amount} currency={currency} zeroDash={line.zeroDash} />
      </td>
    </tr>
  )
}

function ReadOnlyDocumentTotalRow({ label, amount, currency }: { label: string; amount: number; currency: Currency }) {
  return (
    <tr>
      <th className="border-r border-[#d4d4d8] px-4 py-2 text-right font-extrabold dark:border-[#3f3f46]">{label}</th>
      <td className="px-4 py-2 text-right font-extrabold tabular-nums underline decoration-2 underline-offset-4">
        <ReadOnlyDocumentAmount amount={amount} currency={currency} />
      </td>
    </tr>
  )
}

function ReadOnlyDocumentSummaryRow({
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
    <tr className={final ? "bg-[#e5e7eb] dark:bg-[#27272a]" : undefined}>
      <th className={cn("border-r border-[#d4d4d8] px-4 py-2 text-left dark:border-[#3f3f46]", final ? "font-extrabold" : "font-medium")}>{label}</th>
      <td className={cn("px-4 py-2 text-right tabular-nums", final ? "font-extrabold" : "font-medium")}>
        <ReadOnlyDocumentAmount amount={amount} currency={currency} zeroDash={zeroDash} />
      </td>
    </tr>
  )
}

function ReadOnlyDocumentAmount({ amount, currency, zeroDash }: { amount: number; currency: Currency; zeroDash?: boolean }) {
  if (zeroDash && Math.abs(amount) < 0.005) return <>{currency === "GBP" ? "£" : "$"} -</>
  return <>{money(amount, currency)}</>
}

function ReadOnlyStaffGrid({ draft, dates, currency }: { draft: WorkspaceDraft; dates: DateColumn[]; currency: Currency }) {
  const gridWidth = 260 + dates.length * 48 + 96
  return (
    <ReadOnlySection title="Staff & dates" description="Captured staffing assignments and day rates for this estimate.">
      <div className="overflow-x-auto rounded-lg border border-[#d4d4d8] bg-white dark:border-[#27272a] dark:bg-[#131316]">
        <div style={{ minWidth: gridWidth }}>
          <div className="flex border-b border-[#d4d4d8] bg-[#fafafa] dark:border-[#27272a] dark:bg-[#18181b]">
            <div className="w-[260px] shrink-0 px-3 py-2 text-[9px] font-bold uppercase tracking-[0.4px] text-[#71717a]">Position</div>
            {dates.map((date) => (
              <div
                key={date.iso}
                className="w-12 shrink-0 border-l border-[#ececef] py-1.5 text-center dark:border-[#27272a]"
                style={date.isWeekend ? { backgroundColor: "var(--estimate-weekend-header-bg, #f1f5f9)" } : undefined}
              >
                <div className="text-[8px] text-[#a1a1aa]">{date.dow}</div>
                <div className="text-[10px] font-bold">{date.monthDay}</div>
              </div>
            ))}
            <div className="w-24 shrink-0 border-l border-[#ececef] px-3 py-2 text-right text-[9px] font-bold uppercase tracking-[0.4px] text-[#71717a] dark:border-[#27272a]">Total</div>
          </div>
          {draft.areas.map((area) => {
            const areaCodes = draft.codes[area.id] ?? {}
            return (
              <div key={area.id}>
                <div className="flex items-center justify-between border-b border-[#d4d4d8] bg-[#f4f4f8] px-3 py-2 dark:border-[#27272a] dark:bg-[#202024]">
                  <div className="text-xs font-extrabold"><AreaIdentity area={area} /></div>
                  <div className="text-xs font-extrabold tabular-nums">{money(areaLabor(area, areaCodes, dates.length), currency)}</div>
                </div>
                {area.positions.length ? area.positions.map((role, rowIndex) => {
                  const total = roleTotal(area, areaCodes, rowIndex, dates.length)
                  return (
                    <div
                      key={`${area.id}-${role.id}-${rowIndex}`}
                      data-staffing-label={role.staffingLabel || undefined}
                      className="flex border-b border-[#ececef] last:border-b-0 dark:border-[#27272a]"
                      style={role.staffingLabel ? { backgroundColor: "var(--estimate-labeled-row-bg, #eff6ff)" } : undefined}
                    >
                      <div
                        className="w-[260px] shrink-0 border-l-[3px] px-3 py-2"
                        style={{ borderLeftColor: role.staffingLabel ? "var(--estimate-label-accent, #60a5fa)" : "transparent" }}
                      >
                        <div className="flex items-center gap-1.5 text-[11px] font-bold">
                          <span className="truncate">{staffGridRoleName(role.name)}</span>
                          {role.staffingLabel ? (
                            <span
                              className="inline-flex max-w-[105px] shrink-0 items-center gap-1 truncate rounded-full border px-1.5 py-0.5 text-[8px] font-extrabold uppercase tracking-[0.25px]"
                              title={`Staffing subgroup: ${role.staffingLabel}`}
                              style={{
                                backgroundColor: "var(--estimate-label-pill-bg, #dbeafe)",
                                borderColor: "var(--estimate-label-pill-border, #93c5fd)",
                                color: "var(--estimate-label-pill-text, #1e3a8a)",
                              }}
                            >
                              <Tag className="size-2.5" aria-hidden="true" />
                              <span className="truncate">{role.staffingLabel}</span>
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-0.5 text-[9px] text-[#a1a1aa]">
                          TR {money(role.trRate ?? role.rate, currency)} - OS {money(role.osRate ?? role.rate, currency)}
                        </div>
                      </div>
                      {dates.map((date, dayIndex) => {
                        const code = areaCodes[codeKey(rowIndex, dayIndex)]
                        return (
                          <div
                            key={date.iso}
                            title={code ? `${role.name} - ${date.longLabel} - ${codeStyle[code].label}` : `${role.name} - ${date.longLabel}`}
                            className="flex w-12 shrink-0 items-center justify-center border-l border-[#ececef] text-[9px] font-extrabold dark:border-[#27272a]"
                            style={code
                              ? { backgroundColor: codeStyle[code].bg, color: codeStyle[code].text }
                              : role.staffingLabel && date.isWeekend
                                ? { backgroundColor: "var(--estimate-labeled-weekend-cell-bg, #e7f0fb)" }
                              : date.isWeekend
                                ? { backgroundColor: "var(--estimate-weekend-cell-bg, #f8fafc)" }
                                : undefined}
                          >
                            {code ?? ""}
                          </div>
                        )
                      })}
                      <div className="flex w-24 shrink-0 items-center justify-end border-l border-[#ececef] px-3 text-[11px] font-extrabold tabular-nums dark:border-[#27272a]">
                        {total ? money(total, currency) : "-"}
                      </div>
                    </div>
                  )
                }) : (
                  <div className="border-b border-[#ececef] px-3 py-3 text-[11px] text-[#a1a1aa] dark:border-[#27272a]">No positions added.</div>
                )}
              </div>
            )
          })}
          {!draft.areas.length ? <div className="px-4 py-12 text-center text-xs text-[#71717a]">No staffing areas added.</div> : null}
        </div>
      </div>
    </ReadOnlySection>
  )
}

function ReadOnlyPlanning({ draft, totals, priceBook }: { draft: WorkspaceDraft; totals: EstimateTotals; priceBook: PriceBook }) {
  return (
    <ReadOnlySection title="Planning" description="Captured planning and reconciliation days by area.">
      <ReadOnlyTable headings={["Area", "Pre-event", "Project mgmt", "Inventory", "Recon", "Total"]}>
        {draft.areas.map((area) => {
          const areaTotals = totals.areas.find((item) => item.areaId === area.id)
          return (
            <tr key={area.id}>
              <ReadOnlyLabelCell><AreaIdentity area={area} compact /></ReadOnlyLabelCell>
              {manualPlanningCodes.map((code) => (
                <ReadOnlyValueCell key={code}>
                  <div>{area.planning[code]} day{area.planning[code] === 1 ? "" : "s"}</div>
                  <div className="text-[9px] font-medium text-[#a1a1aa]">{money(area.planning[code] * priceBook.planningRates[code], priceBook.currency)}</div>
                </ReadOnlyValueCell>
              ))}
              <ReadOnlyValueCell strong>{money((areaTotals?.planningTotal ?? 0) + (areaTotals?.postEventRecon ?? 0), priceBook.currency)}</ReadOnlyValueCell>
            </tr>
          )
        })}
      </ReadOnlyTable>
    </ReadOnlySection>
  )
}

function ReadOnlyExpenses({ totals, currency }: { totals: EstimateTotals; currency: Currency }) {
  return (
    <ReadOnlySection title="Expenses" description="Staffing-derived logistics quantities and captured expense rates by area.">
      <ReadOnlyTable headings={["Area", "Techs", "Meal days", "Hotel nights", "Transport", "Meals", "Lodging", "Miscellaneous", "Total"]} minWidth="980px">
        {totals.expenseBreakdown.map((item) => (
          <tr key={item.area.id}>
            <ReadOnlyLabelCell><AreaIdentity area={item.area} compact /></ReadOnlyLabelCell>
            <ReadOnlyValueCell>{item.techs}</ReadOnlyValueCell>
            <ReadOnlyValueCell>{item.days}</ReadOnlyValueCell>
            <ReadOnlyValueCell>{item.nights}</ReadOnlyValueCell>
            <ReadOnlyValueCell>{money(item.transport, currency)}</ReadOnlyValueCell>
            <ReadOnlyValueCell>{money(item.meals, currency)}</ReadOnlyValueCell>
            <ReadOnlyValueCell>{money(item.lodging, currency)}</ReadOnlyValueCell>
            <ReadOnlyValueCell>{money(item.misc, currency)}</ReadOnlyValueCell>
            <ReadOnlyValueCell strong>{money(item.total, currency)}</ReadOnlyValueCell>
          </tr>
        ))}
      </ReadOnlyTable>
    </ReadOnlySection>
  )
}

function ReadOnlyEquipment({ areas, currency, customerName }: { areas: Area[]; currency: Currency; customerName: string }) {
  const vendorLines = areas.flatMap((area) => area.equipment.map((item) => ({ area, item })))
  const customerLines = areas.flatMap((area) => area.customerEquipment.map((item) => ({ area, item })))
  const customerLabel = customerName.trim() || "Customer"
  return (
    <>
      <ReadOnlyEquipmentSection
        title="Rental Equipment"
        description="Captured Rental quantities and pricing by area."
        lines={vendorLines}
        currency={currency}
      />
      {customerLines.length ? (
        <ReadOnlyEquipmentSection
          title={`${customerLabel} Owned Equipment`}
          description={`Captured ${customerLabel}-owned assets by area. These values are excluded from estimate totals.`}
          lines={customerLines}
          currency={currency}
        />
      ) : null}
    </>
  )
}

function ReadOnlyEquipmentSection({
  title,
  description,
  lines,
  currency,
}: {
  title: string
  description: string
  lines: Array<{ area: Area; item: EquipmentLine }>
  currency: Currency
}) {
  return (
    <ReadOnlySection title={title} description={description}>
      <ReadOnlyTable headings={["Area", "Equipment", "Quantity", "Unit price", "Total"]}>
        {lines.map(({ area, item }) => {
          const quantity = Math.max(0, item.quantity ?? (item.unitPrice ? item.value / item.unitPrice : item.value ? 1 : 0))
          const unitPrice = item.unitPrice ?? (quantity ? item.value / quantity : 0)
          return (
            <tr key={`${area.id}-${item.id}`}>
              <ReadOnlyLabelCell><AreaIdentity area={area} compact /></ReadOnlyLabelCell>
              <ReadOnlyLabelCell>{item.name}<div className="text-[9px] font-medium text-[#a1a1aa]">{equipmentLineDisplayDetail(item, currency)}</div></ReadOnlyLabelCell>
              <ReadOnlyValueCell>{quantity}</ReadOnlyValueCell>
              <ReadOnlyValueCell>{money(unitPrice, currency)}</ReadOnlyValueCell>
              <ReadOnlyValueCell strong>{money(item.value, currency)}</ReadOnlyValueCell>
            </tr>
          )
        })}
        {!lines.length ? <ReadOnlyEmptyRow colSpan={5}>No equipment added.</ReadOnlyEmptyRow> : null}
      </ReadOnlyTable>
    </ReadOnlySection>
  )
}

function ReadOnlyMiscellaneous({ totals, currency }: { totals: EstimateTotals; currency: Currency }) {
  return (
    <ReadOnlySection
      title="Shipping, supplies & circuits"
      description={totals.taxesEnabled
        ? "Manual client-facing charges by area. B&O is included in the Expenses table's Miscellaneous line."
        : "Manual client-facing charges by area."}
    >
      <ReadOnlyTable headings={["Area", "Shipping", "ISP Circuits", "Supplies", "Total"]}>
        {totals.miscellaneousBreakdown.map((item) => {
          const suppliers = normalizeIspCircuits(item.area.ispCircuits, item.isp)
            .map((circuit) => circuit.supplier.trim())
            .filter(Boolean)
          return (
            <tr key={item.area.id}>
              <ReadOnlyLabelCell><AreaIdentity area={item.area} compact /></ReadOnlyLabelCell>
              <ReadOnlyValueCell>{money(item.shipping, currency)}</ReadOnlyValueCell>
              <ReadOnlyValueCell>
                <div>{money(item.isp, currency)}</div>
                {suppliers.length ? <div className="max-w-[220px] text-[9px] font-medium text-[#a1a1aa]">{suppliers.join(", ")}</div> : null}
              </ReadOnlyValueCell>
              <ReadOnlyValueCell>{money(item.supplies, currency)}</ReadOnlyValueCell>
              <ReadOnlyValueCell strong>{money(item.total, currency)}</ReadOnlyValueCell>
            </tr>
          )
        })}
      </ReadOnlyTable>
    </ReadOnlySection>
  )
}

function ReadOnlyRevisionList({
  currentDraft,
  versions,
  selectedVersionId,
  currency,
  onSelect,
}: {
  currentDraft: WorkspaceDraft | null
  versions: EstimateVersion[]
  selectedVersionId: string | null
  currency: Currency
  onSelect: (versionId: string | null) => void
}) {
  return (
    <ReadOnlySection title="Revision history" description="Inspect a saved revision without restoring it or changing the PM's working estimate.">
      <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3">
        <button
          type="button"
          aria-pressed={selectedVersionId === null}
          onClick={() => onSelect(null)}
          className={cn(
            "rounded-lg border bg-white p-3 text-left transition dark:bg-[#131316]",
            selectedVersionId === null ? "border-[#6366f1] ring-2 ring-[#c7d2fe] dark:ring-[#312e81]" : "border-[#d4d4d8] hover:border-[#a1a1aa] dark:border-[#27272a]"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold">Current estimate</span>
            {currentDraft ? <EstimateStatusPill status={currentDraft.status} locked={currentDraft.snapshotLocked} /> : null}
          </div>
          <div className="mt-3 text-lg font-extrabold tabular-nums">{currentDraft ? money(estimateTotalsForDraft(currentDraft).eventTotal, currency) : "-"}</div>
          <div className="mt-1 text-[10px] text-[#71717a]">Latest saved working document</div>
        </button>
        {versions.map((version) => (
          <button
            key={version.id}
            type="button"
            aria-pressed={selectedVersionId === version.id}
            onClick={() => onSelect(version.id)}
            className={cn(
              "rounded-lg border bg-white p-3 text-left transition dark:bg-[#131316]",
              selectedVersionId === version.id ? "border-[#6366f1] ring-2 ring-[#c7d2fe] dark:ring-[#312e81]" : "border-[#d4d4d8] hover:border-[#a1a1aa] dark:border-[#27272a]"
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold">Revision v{version.version}</span>
              <EstimateStatusPill status={version.status} locked={version.snapshotLocked} />
            </div>
            <div className="mt-3 text-lg font-extrabold tabular-nums">{money(version.eventTotal, currency)}</div>
            <div className="mt-1 text-[10px] text-[#71717a]">Saved {formatShortDateTime(version.createdAt)}</div>
          </button>
        ))}
        {!versions.length ? <div className="rounded-lg border border-dashed border-[#d4d4d8] p-4 text-xs text-[#71717a] dark:border-[#3f3f46]">No saved revisions yet.</div> : null}
      </div>
    </ReadOnlySection>
  )
}

function ReadOnlySection({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-3.5">
        <h2 className="text-sm font-extrabold">{title}</h2>
        <p className="mt-0.5 text-xs text-[#71717a] dark:text-[#a1a1aa]">{description}</p>
      </div>
      {children}
    </div>
  )
}

function ReadOnlyTable({ headings, minWidth = "760px", children }: { headings: string[]; minWidth?: string; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-[#d4d4d8] bg-white dark:border-[#27272a] dark:bg-[#131316]">
      <table className="w-full border-collapse text-xs" style={{ minWidth }}>
        <thead className="bg-[#fafafa] text-[9px] font-bold uppercase tracking-[0.4px] text-[#71717a] dark:bg-[#18181b]">
          <tr>{headings.map((heading, index) => <th key={heading} className={cn("border-b border-[#d4d4d8] px-3 py-2 dark:border-[#27272a]", index ? "text-right" : "text-left")}>{heading}</th>)}</tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

function ReadOnlyLabelCell({ children }: { children: React.ReactNode }) {
  return <td className="border-b border-[#ececef] px-3 py-2.5 text-left font-bold dark:border-[#27272a]">{children}</td>
}

function ReadOnlyValueCell({ children, strong = false }: { children: React.ReactNode; strong?: boolean }) {
  return <td className={cn("border-b border-[#ececef] px-3 py-2.5 text-right tabular-nums dark:border-[#27272a]", strong ? "font-extrabold" : "font-semibold text-[#52525b] dark:text-[#d4d4d8]")}>{children}</td>
}

function ReadOnlyEmptyRow({ colSpan, children }: { colSpan: number; children: React.ReactNode }) {
  return <tr><td colSpan={colSpan} className="px-3 py-10 text-center text-xs text-[#71717a]">{children}</td></tr>
}

function EstimateStatusPill({ status, locked }: { status: EstimateStatus; locked: boolean }) {
  const label = status === "sent" ? "Sent to client" : locked ? "Review locked" : "Draft"
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase",
        status === "sent"
          ? "border-[#bfdbfe] bg-[#eff6ff] text-[#1d4ed8]"
          : locked
            ? "border-[#bbf7d0] bg-[#f0fdf4] text-[#15803d]"
            : "border-[#fde68a] bg-[#fef9c3] text-[#a16207]"
      )}
    >
      {label}
    </span>
  )
}
