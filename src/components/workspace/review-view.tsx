"use client"

import * as React from "react"
import { FileDown } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import {
  ClientEstimatePdfPreview,
  type ClientEstimatePdfPreviewHandle,
  type ClientEstimatePdfPreviewStatus,
} from "@/components/workspace/client-estimate-pdf-preview"
import {
  AreaIdentity,
  dayLabel,
  estimateStatus,
  money,
  type EstimateStatus,
} from "@/components/workspace/workspace-foundation"
import type { PdfEstimateInput } from "@/lib/client-estimate-pdf"
import { ESTIMATE_NOTE_MAX_LENGTH } from "@/lib/estimate-note"
import {
  UK_QUOTE_NUMBER_MAX_LENGTH,
  estimateCompanyDetails,
  type EstimateMarket,
} from "@/lib/estimate-company-details"
import {
  areaLabor,
  eventDiscountLabel,
  overallProjectTaxLabel,
  shippingTaxLabel,
  type Area,
  type EstimateTotals,
  type PriceBook,
  type WorkCode,
} from "@/lib/estimate-totals"
import { cn } from "@/lib/utils"
import { displayRateCardLabel } from "@/lib/rate-card-label"

const ALL_AREAS_SCOPE_VALUE = "__all_areas__"

export function ReviewView({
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
  status,
  customer,
  market,
  priceBook,
  dateRangeLabel,
  dayCount,
  snapshotLocked,
  dateWarning,
  auditWarnings,
  areas,
  scopeAreaId,
  totals,
  onProjectName,
  onProjectId,
  onDateRange,
  onEstimateProvidedFor,
  onProjectLocation,
  onEstimateNote,
  onQuotedBy,
  onQuoteCreated,
  onUkQuoteNumber,
  onMsVendorId,
  onMsPoNumber,
  onStatusChange,
  onScopeArea,
}: {
  clientProjectId: string | null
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
  status: EstimateStatus
  customer: string
  market: EstimateMarket
  priceBook: PriceBook
  dateRangeLabel: string
  dayCount: number
  snapshotLocked: boolean
  dateWarning: string | null
  auditWarnings: string[]
  areas: Area[]
  scopeAreaId: string | null
  totals: EstimateTotals
  onProjectName: (value: string) => void
  onProjectId: (value: string) => void
  onDateRange: (startDate: string, endDate: string) => void
  onEstimateProvidedFor: (value: string) => void
  onProjectLocation: (value: string) => void
  onEstimateNote: (value: string) => void
  onQuotedBy: (value: string) => void
  onQuoteCreated: (value: string) => void
  onUkQuoteNumber: (value: string) => void
  onMsVendorId: (value: string) => void
  onMsPoNumber: (value: string) => void
  onStatusChange: (status: EstimateStatus) => void
  onScopeArea: (areaId: string | null) => void
}) {
  const previewRef = React.useRef<ClientEstimatePdfPreviewHandle>(null)
  const [previewStatus, setPreviewStatus] = React.useState<ClientEstimatePdfPreviewStatus>({
    loading: true,
    ready: false,
    stale: false,
    error: null,
  })
  const selectedScopeArea = scopeAreaId ? areas.find((area) => area.id === scopeAreaId) ?? null : null
  const scopeValue = selectedScopeArea?.id ?? ALL_AREAS_SCOPE_VALUE
  const scopeLabel = selectedScopeArea
    ? `${selectedScopeArea.code || "NO CODE"} · ${selectedScopeArea.name}`
    : "All areas"
  const company = estimateCompanyDetails(market, priceBook.currency)
  const pdfInput = React.useMemo<PdfEstimateInput>(
    () => ({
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
      includeDemoClientFields: showDemoClientFields,
      customerName: customer,
      clientVendorId,
      clientPoNumber,
      totals,
      currency: priceBook.currency,
      market,
      areaCode: selectedScopeArea?.code || undefined,
      aggregateEquipment: !selectedScopeArea,
    }),
    [
      customer,
      endDate,
      estimateProvidedFor,
      estimateNote,
      clientPoNumber,
      clientVendorId,
      market,
      priceBook.currency,
      projectId,
      projectLocation,
      projectName,
      quoteCreated,
      quotedBy,
      ukQuoteNumber,
      selectedScopeArea,
      showDemoClientFields,
      startDate,
      totals,
    ]
  )
  const warningLines = [
    dateWarning,
    ...auditWarnings,
    !snapshotLocked ? "Estimate is still unlocked. Lock before sending externally." : null,
  ].filter((line): line is string => Boolean(line))

  function setEstimateScope(value: string | null) {
    const nextAreaId = value === ALL_AREAS_SCOPE_VALUE ? null : value
    if (nextAreaId === scopeAreaId) return
    setPreviewStatus({ loading: true, ready: false, stale: false, error: null })
    onScopeArea(nextAreaId)
  }

  return (
    <div>
      <div className="mb-3.5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-0.5 text-sm font-bold">Review estimate</div>
          <div className="text-xs text-[#71717a]">
            Confirm customer-facing header details, selected rate card, totals, and lock status before sharing.
          </div>
        </div>
        <div className="flex flex-wrap items-start justify-end gap-2">
          <Button
            onClick={() => previewRef.current?.download()}
            disabled={!previewStatus.ready || previewStatus.loading || previewStatus.stale}
          >
            <FileDown data-icon="inline-start" />
            {previewStatus.loading ? "Creating PDF" : "Download PDF"}
          </Button>
        </div>
      </div>

      <div className="grid max-w-6xl gap-3 xl:grid-cols-[1.15fr_.85fr]">
        <div className="overflow-hidden rounded-[10px] border border-[#e4e4e7] bg-white">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#f4f4f6] bg-[#fafafa] px-4 py-3">
            <div>
              <div className="text-xs font-bold">Estimate header</div>
              <div className="mt-0.5 text-[11px] text-[#71717a]">Matches the customer-facing workbook header.</div>
            </div>
            <div className="text-right text-[11px] font-semibold text-[#52525b]">
              <div>{company.website ?? company.addressLines[0]}</div>
              <div className={cn(snapshotLocked ? "text-[#15803d]" : "text-[#c2410c]")}>
                {snapshotLocked ? "Locked" : "Unlocked"}
              </div>
            </div>
          </div>

          <div className="grid gap-3 p-4 sm:grid-cols-2">
            <ReviewInputField
              label="Estimate provided for"
              value={estimateProvidedFor}
              disabled={snapshotLocked}
              onChange={onEstimateProvidedFor}
            />
            <ReviewInputField
              label="Project name"
              value={projectName}
              disabled={snapshotLocked}
              onChange={onProjectName}
            />
            <ReviewInputField
              label="Project location"
              value={projectLocation}
              disabled={snapshotLocked}
              onChange={onProjectLocation}
            />
            <ReviewInputField
              label="Project ID"
              value={projectId}
              disabled={snapshotLocked}
              onChange={onProjectId}
            />
            <ReviewInputField
              label="Project start date"
              type="date"
              value={startDate}
              disabled={snapshotLocked}
              onChange={(value) => onDateRange(value, endDate)}
            />
            <ReviewInputField
              label="Project end date"
              type="date"
              value={endDate}
              min={startDate}
              disabled={snapshotLocked}
              onChange={(value) => onDateRange(startDate, value)}
            />
            <ReviewInputField
              label="Quoted by"
              value={quotedBy}
              disabled={snapshotLocked}
              onChange={onQuotedBy}
            />
            <ReviewInputField
              label="Quote created"
              type="date"
              value={quoteCreated}
              disabled={snapshotLocked}
              onChange={onQuoteCreated}
            />
            {market === "UK" ? (
              <ReviewInputField
                label="Quote No."
                value={ukQuoteNumber}
                placeholder="e.g. Q10234"
                maxLength={UK_QUOTE_NUMBER_MAX_LENGTH}
                disabled={snapshotLocked}
                onChange={onUkQuoteNumber}
              />
            ) : null}
            <ReviewInputField
              label="Estimate note"
              value={estimateNote}
              placeholder="Optional customer-facing note"
              maxLength={ESTIMATE_NOTE_MAX_LENGTH}
              className="sm:col-span-2"
              disabled={snapshotLocked}
              onChange={onEstimateNote}
            />
            {showDemoClientFields && (
              <>
                <ReviewInputField
                  label="Vendor ID No."
                  value={clientVendorId}
                  disabled={snapshotLocked}
                  onChange={onMsVendorId}
                />
                <ReviewInputField
                  label="PO No."
                  value={clientPoNumber}
                  disabled={snapshotLocked}
                  onChange={onMsPoNumber}
                />
              </>
            )}
          </div>
        </div>

        <div className="overflow-hidden rounded-[10px] border border-[#e4e4e7] bg-white">
          <div className="border-b border-[#f4f4f6] bg-[#fafafa] px-4 py-3">
            <div className="text-xs font-bold">Project status</div>
            <div className="mt-0.5 text-[11px] text-[#71717a]">{customer} · {displayRateCardLabel(priceBook.label)} · {priceBook.currency}</div>
          </div>
          <div className="grid gap-2 p-4 text-xs">
            <label className="grid gap-1.5 border-b border-[#f4f4f6] pb-3">
              <span className="text-[10px] font-bold uppercase tracking-[0.35px] text-[#71717a]">Estimate status</span>
              <Select value={status} onValueChange={(value) => onStatusChange(estimateStatus(value))}>
                <SelectTrigger className="h-9 text-xs font-semibold">
                  <SelectValue>
                    {(value) => (value === "review" ? "Review locked" : value === "sent" ? "Sent to client" : "Draft - editable")}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent align="start">
                  <SelectItem value="draft">Draft - editable</SelectItem>
                  <SelectItem value="review">Review locked</SelectItem>
                  <SelectItem value="sent">Sent to client</SelectItem>
                </SelectContent>
              </Select>
            </label>
            <ReviewLine label="Event dates" value={`${dateRangeLabel} · ${dayLabel(dayCount)}`} />
            <ReviewLine label="Estimate scope" value={scopeLabel} />
            <ReviewLine
              label="Area codes"
              value={totals.areas.map(({ area }) => `${area.code || "NO CODE"} · ${area.name}`).join(", ")}
            />
            <ReviewLine label="Lock status" value={snapshotLocked ? "Locked" : "Unlocked"} />
          </div>
        </div>

        <div className="overflow-hidden rounded-[10px] border border-[#e4e4e7] bg-white xl:col-span-2">
          <div className="border-b border-[#f4f4f6] bg-[#fafafa] px-4 py-3 text-xs font-bold">Totals</div>
          <div className="grid grid-cols-2 gap-2 p-4">
            <ReviewMetric label="Staff labor" value={money(totals.labor, priceBook.currency)} />
            <ReviewMetric label="Planning" value={money(totals.planning, priceBook.currency)} />
            <ReviewMetric label="Post-event recon" value={money(totals.postEventRecon, priceBook.currency)} />
            <ReviewMetric label="Expenses" value={money(totals.expenses, priceBook.currency)} />
            <ReviewMetric label="Equipment" value={money(totals.equipment, priceBook.currency)} />
            {totals.taxesEnabled ? (
              <ReviewMetric
                label="Labor + equipment tax"
                value={money(totals.tax - totals.shippingTax, priceBook.currency)}
              />
            ) : null}
            <ReviewMetric label="Vendor total" value={money(totals.vendorTotal, priceBook.currency)} />
            <ReviewMetric label="Shipping, supplies & circuits" value={money(totals.miscellaneousTotal, priceBook.currency)} />
            {totals.shippingTax > 0 ? (
              <ReviewMetric
                label={shippingTaxLabel(totals.shippingTaxRate)}
                value={money(totals.shippingTax, priceBook.currency)}
              />
            ) : null}
            {totals.eventDiscount > 0 ? (
              <ReviewMetric
                label={eventDiscountLabel(customer, totals.eventDiscountRate)}
                value={money(-totals.eventDiscount, priceBook.currency)}
              />
            ) : null}
            {totals.overallProjectTax > 0 ? (
              <ReviewMetric
                label={overallProjectTaxLabel(totals.overallProjectTaxRate)}
                value={money(totals.overallProjectTax, priceBook.currency)}
              />
            ) : null}
            <ReviewMetric label="Event total" value={money(totals.eventTotal, priceBook.currency)} strong />
          </div>
        </div>
      </div>

      {auditWarnings.length === 0 && (
        <div className="mt-3 max-w-5xl rounded-lg border border-[#bbf7d0] bg-[#f0fdf4] px-4 py-3">
          <div className="text-xs font-bold text-[#15803d]">Totals audit passed</div>
          <div className="mt-0.5 text-xs text-[#166534]">
            Area totals, Vendor total, shipping, supplies, circuits, and event total are using the same calculation model.
          </div>
        </div>
      )}

      {warningLines.length > 0 && (
        <div className="mt-3 max-w-5xl rounded-lg border border-[#fed7aa] bg-[#fff7ed] px-4 py-3">
          <div className="mb-1 text-xs font-bold text-[#c2410c]">Warnings</div>
          <div className="text-xs leading-snug text-[#9a3412]">{warningLines.join(" ")}</div>
        </div>
      )}

      <section className="mt-3 flex max-w-6xl flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[#e4e4e7] bg-white px-4 py-3 dark:border-[#27272a] dark:bg-[#131316]">
        <div>
          <div className="text-xs font-bold text-[#27272a] dark:text-[#f4f4f5]">Estimate scope</div>
          <div className="mt-0.5 text-[11px] text-[#71717a] dark:text-[#a1a1aa]">
            Generate one complete project estimate or a standalone quote for a single area.
          </div>
        </div>
        <Select value={scopeValue} onValueChange={setEstimateScope}>
          <SelectTrigger aria-label="Estimate scope" className="h-9 w-full text-xs font-semibold sm:w-[280px]">
            <SelectValue>{() => scopeLabel}</SelectValue>
          </SelectTrigger>
          <SelectContent align="end">
            <SelectItem value={ALL_AREAS_SCOPE_VALUE}>All areas</SelectItem>
            {areas.map((area) => (
              <SelectItem key={area.id} value={area.id}>
                {area.code || "NO CODE"} · {area.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </section>

      <ClientEstimatePdfPreview
        ref={previewRef}
        input={pdfInput}
        autoRefreshKey={scopeValue}
        onStatusChange={setPreviewStatus}
      />
    </div>
  )
}

function ReviewInputField({
  label,
  value,
  type = "text",
  min,
  maxLength,
  placeholder,
  className,
  disabled,
  onChange,
}: {
  label: string
  value: string
  type?: "text" | "date"
  min?: string
  maxLength?: number
  placeholder?: string
  className?: string
  disabled: boolean
  onChange: (value: string) => void
}) {
  return (
    <label className={cn("grid gap-1.5", className)}>
      <span className="text-[10px] font-bold uppercase tracking-[0.35px] text-[#71717a]">{label}</span>
      <Input
        type={type}
        min={min}
        maxLength={maxLength}
        placeholder={placeholder}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="h-9 text-sm font-semibold"
      />
    </label>
  )
}

function ReviewLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 border-b border-[#f4f4f6] pb-2 last:border-b-0 last:pb-0">
      <span className="text-[#71717a]">{label}</span>
      <span className="text-right font-semibold text-[#18181b]">{value}</span>
    </div>
  )
}

function ReviewMetric({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("rounded-lg border border-[#e4e4e7] px-3 py-2", strong && "bg-[#18181b] text-white")}>
      <div className={cn("text-[9px] font-semibold uppercase text-[#a1a1aa]", strong && "text-white/60")}>{label}</div>
      <div className="mt-0.5 text-sm font-extrabold">{value}</div>
    </div>
  )
}

export function SummaryRail({
  customer,
  areas,
  codes,
  dayCount,
  priceBook,
  hiddenVersions,
  dateWarning,
  auditWarnings,
  areaCodeWarnings,
  totals,
  snapshotLocked,
}: {
  customer: string
  areas: Area[]
  codes: Record<string, Record<string, WorkCode>>
  dayCount: number
  priceBook: PriceBook
  hiddenVersions: number
  dateWarning: string | null
  auditWarnings: string[]
  areaCodeWarnings: string[]
  totals: EstimateTotals
  snapshotLocked: boolean
}) {
  const warningLines = [
    dateWarning,
    ...areaCodeWarnings,
    ...auditWarnings,
    hiddenVersions ? `${hiddenVersions} non-active rate card version is hidden from PMs.` : null,
  ].filter((line): line is string => Boolean(line))

  return (
    <aside className="hidden min-h-0 w-[262px] shrink-0 flex-col gap-3 overflow-y-auto border-l border-[#e4e4e7] bg-[#fafafa] p-4 2xl:flex">
      <div className="text-xs font-bold">Estimate summary</div>
      <div className="rounded-lg border border-[#e4e4e7] bg-white px-3 py-2.5">
        <RailLine label="Rate card" value={displayRateCardLabel(priceBook.label)} />
        <RailLine label="Status" value="Active" tone="success" />
        <RailLine label="Lock status" value={snapshotLocked ? "● Locked" : "● Unlocked"} tone={snapshotLocked ? "success" : "warning"} />
      </div>

      <div>
        <div className="mb-1 text-[9px] font-semibold uppercase tracking-[0.5px] text-[#a1a1aa]">Labor by area</div>
        {areas.map((area) => (
          <div key={area.id} className="flex justify-between py-0.5 text-[11px] text-[#3f3f46]">
            <span className="min-w-0">
              <AreaIdentity area={area} compact />
            </span>
            <span>{money(areaLabor(area, codes[area.id] ?? {}, dayCount), priceBook.currency)}</span>
          </div>
        ))}
      </div>

      <Separator />
      <div className="flex flex-col gap-1">
        <RailLine label="Staff labor" value={money(totals.labor, priceBook.currency)} muted />
        <RailLine label="Planning" value={money(totals.planning, priceBook.currency)} muted />
        <RailLine label="Post-event recon" value={money(totals.postEventRecon, priceBook.currency)} muted />
        <RailLine label="Expenses" value={money(totals.expenses, priceBook.currency)} muted />
        <RailLine label="Equipment" value={money(totals.equipment, priceBook.currency)} muted />
        {totals.taxesEnabled ? (
          <RailLine
            label="Labor + equipment tax"
            value={money(totals.tax - totals.shippingTax, priceBook.currency)}
            muted
          />
        ) : null}
        <RailLine label="Vendor total" value={money(totals.vendorTotal, priceBook.currency)} muted />
        <RailLine label="Shipping, supplies & circuits" value={money(totals.miscellaneousTotal, priceBook.currency)} muted />
        {totals.shippingTax > 0 ? (
          <RailLine
            label={shippingTaxLabel(totals.shippingTaxRate)}
            value={money(totals.shippingTax, priceBook.currency)}
            muted
          />
        ) : null}
        {totals.eventDiscount > 0 ? (
          <RailLine
            label={eventDiscountLabel(customer, totals.eventDiscountRate)}
            value={money(-totals.eventDiscount, priceBook.currency)}
            muted
          />
        ) : null}
        {totals.overallProjectTax > 0 ? (
          <RailLine
            label={overallProjectTaxLabel(totals.overallProjectTaxRate)}
            value={money(totals.overallProjectTax, priceBook.currency)}
            muted
          />
        ) : null}
      </div>

      <div className="flex items-baseline justify-between rounded-lg bg-[#18181b] px-3 py-2.5 text-white">
        <span className="text-[11px] font-semibold">Event total</span>
        <span className="text-[17px] font-extrabold">{money(totals.eventTotal, priceBook.currency)}</span>
      </div>

      {warningLines.length > 0 && (
        <div className="rounded-lg border border-[#fed7aa] bg-[#fff7ed] px-3 py-2.5">
          <div className="mb-1 text-[10px] font-bold text-[#c2410c]">Warning</div>
          <div className="text-[11px] leading-snug text-[#9a3412]">
            {warningLines.join(" ")}
          </div>
        </div>
      )}
    </aside>
  )
}

function RailLine({
  label,
  value,
  tone,
  muted,
}: {
  label: string
  value: string
  tone?: "success" | "warning"
  muted?: boolean
}) {
  return (
    <div className={cn("flex justify-between gap-3 py-0.5 text-[11px]", muted ? "text-[#71717a]" : "text-[#71717a]")}>
      <span>{label}</span>
      <span
        className={cn(
          "text-right font-semibold text-[#18181b]",
          tone === "success" && "text-[#15803d]",
          tone === "warning" && "text-[#c2410c]"
        )}
      >
        {value}
      </span>
    </div>
  )
}
