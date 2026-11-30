"use client"

import * as React from "react"
import { FileDown } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  breakdownMoney,
  money,
} from "@/components/workspace/workspace-foundation"
import {
  breakdownRowTotal,
  buildEstimateBreakdownData,
  isEmptyBreakdownRow,
  visibleBreakdownRows,
  type BreakdownTone,
} from "@/lib/estimate-breakdown"
import {
  type EstimateTotals,
  type PriceBook,
} from "@/lib/estimate-totals"
import { cn } from "@/lib/utils"

export function EstimateBreakdownView({
  customerName,
  priceBook,
  totals,
  exportingPdf,
  onExportPdf,
}: {
  customerName: string
  priceBook: PriceBook
  totals: EstimateTotals
  exportingPdf: boolean
  onExportPdf: () => void
}) {
  const currency = priceBook.currency
  const [showEmptyWorkbookRows, setShowEmptyWorkbookRows] = React.useState(false)
  const breakdown = buildEstimateBreakdownData(totals, customerName)
  const areas = breakdown.areas
  const activeWorkbookRows = visibleBreakdownRows(breakdown)
  const hiddenEmptyRowCount = breakdown.rows.filter((row) => isEmptyBreakdownRow(row, areas)).length
  const workbookRows = showEmptyWorkbookRows ? breakdown.rows : activeWorkbookRows

  return (
    <div>
      <div className="mb-3.5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-0.5 text-sm font-bold">Estimate breakdown</div>
          <div className="max-w-2xl text-xs text-[#71717a]">
            Workbook audit by area with final totals preserved.
          </div>
        </div>
        <div className="flex flex-wrap items-start justify-end gap-2">
          <Button onClick={onExportPdf} disabled={exportingPdf}>
            <FileDown data-icon="inline-start" />
            {exportingPdf ? "Creating PDF" : "Download PDF"}
          </Button>
          {hiddenEmptyRowCount > 0 ? (
            <button
              type="button"
              aria-pressed={showEmptyWorkbookRows}
              onClick={() => setShowEmptyWorkbookRows((current) => !current)}
              className="h-9 rounded-[9px] border border-[#e4e4e7] bg-white px-3 text-[11px] font-bold text-[#3f3f46] transition hover:bg-[#f4f4f5]"
            >
              {showEmptyWorkbookRows
                ? "Hide empty rows"
                : `Show ${hiddenEmptyRowCount} empty row${hiddenEmptyRowCount === 1 ? "" : "s"}`}
            </button>
          ) : null}
          <div className="grid grid-cols-3 overflow-hidden rounded-[10px] border border-[#e4e4e7] bg-white text-right">
            <BreakdownStat label="Vendor total" value={money(totals.vendorTotal, currency)} />
            <BreakdownStat label="Shipping, supplies & circuits" value={money(totals.miscellaneousTotal, currency)} />
            <BreakdownStat label="Event total" value={money(totals.eventTotal, currency)} strong />
          </div>
        </div>
      </div>

      <div className="overflow-x-auto rounded-[10px] border border-[#d4d4d8] bg-white">
        <table className="min-w-[980px] border-separate border-spacing-0 text-[11px]">
          <thead>
            <tr>
              <th className="sticky left-0 z-20 w-[230px] border-b border-r border-[#d4d4d8] bg-[#fafafa] px-3 py-2 text-left text-[9px] font-semibold uppercase tracking-[0.4px] text-[#71717a]">
                Workbook rows
              </th>
              <th className="w-[138px] border-b border-r border-[#d4d4d8] bg-[#fafafa] px-3 py-2 text-right text-[9px] font-semibold uppercase tracking-[0.4px] text-[#71717a]">
                Estimate total
              </th>
              {areas.map((area) => (
                <th key={area.id} className="w-[126px] border-b border-r border-[#e4e4e7] bg-[#fafafa] px-3 py-2 text-right text-[10px] font-bold text-[#3f3f46] last:border-r-0">
                  <div className="flex min-w-0 flex-col items-end gap-0.5">
                    <span className="rounded border border-[#d4d4d8] bg-white px-1.5 py-0.5 text-[8px] font-extrabold uppercase tracking-[0.25px] text-[#71717a]">
                      {area.code || "NO CODE"}
                    </span>
                    <span className="max-w-[94px] truncate">{area.name}</span>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {workbookRows.map((row) => {
              if (row.section) {
                return (
                  <tr key={row.id}>
                    <th className="sticky left-0 z-10 border-b border-r border-[#d4d4d8] bg-[#e5e7eb] px-3 py-1.5 text-left text-[10px] font-extrabold uppercase tracking-[0.35px] text-[#18181b]">
                      {row.label.replace(/:$/, "")}
                    </th>
                    <td colSpan={areas.length + 1} className="border-b border-[#d4d4d8] bg-[#f4f4f5] px-3 py-1.5" />
                  </tr>
                )
              }
              const rowTotal = breakdownRowTotal(row, areas)
              return (
                <tr key={row.id} className={cn(row.tone === "vendor" && "border-t-2 border-[#18181b]", row.tone === "event" && "border-t-2 border-[#18181b]")}>
                  <th
                    className={cn(
                      "sticky left-0 z-10 border-b border-r border-[#d4d4d8] px-3 py-1.5 text-left text-[11px] font-bold",
                      row.section && "italic",
                      breakdownToneClass(row.tone)
                    )}
                  >
                    {row.label}
                  </th>
                  <td className={cn("border-b border-r border-[#d4d4d8] px-3 py-1.5 text-right font-extrabold tabular-nums", row.tone === "event" && "bg-[#18181b] text-white", row.section && "bg-[#e5e7eb]")}>
                    {rowTotal === null ? "" : breakdownMoney(rowTotal, currency)}
                  </td>
                  {areas.map((area) => {
                    const value = row.values?.[area.id] ?? null
                    return (
                      <td
                        key={area.id}
                        className={cn(
                          "border-b border-r border-[#e4e4e7] px-3 py-1.5 text-right font-semibold tabular-nums last:border-r-0",
                          value === null || Math.abs(value) < 0.005 ? "bg-[#f4f4f5] text-[#a1a1aa]" : "bg-white text-[#27272a]",
                          row.section && "bg-[#e5e7eb]",
                          row.tone === "event" && value !== null && Math.abs(value) >= 0.005 && "bg-[#f6f6f7] font-extrabold text-[#18181b]"
                        )}
                      >
                        {value === null ? "" : breakdownMoney(value, currency)}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function BreakdownStat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("min-w-[112px] border-r border-[#e4e4e7] px-3 py-2 last:border-r-0", strong && "bg-[#18181b] text-white")}>
      <div className={cn("text-[9px] font-semibold uppercase tracking-[0.4px] text-[#a1a1aa]", strong && "text-white/60")}>{label}</div>
      <div className="mt-0.5 text-sm font-extrabold tabular-nums">{value}</div>
    </div>
  )
}

function breakdownToneClass(tone: BreakdownTone) {
  switch (tone) {
    case "section":
      return "bg-[#f4f4f5] text-[#18181b]"
    case "pre":
      return "border-l-4 border-l-[#d97706] bg-white text-[#27272a]"
    case "onsite":
      return "border-l-4 border-l-[#16a34a] bg-white text-[#27272a]"
    case "post":
      return "border-l-4 border-l-[#0284c7] bg-white text-[#27272a]"
    case "expense":
      return "border-l-4 border-l-[#f97316] bg-white text-[#27272a]"
    case "tax":
      return "border-l-4 border-l-[#7c3aed] bg-white text-[#27272a]"
    case "vendor":
      return "bg-[#eef2f7] text-[#18181b]"
    case "miscellaneous":
      return "bg-[#f8fafc] text-[#27272a]"
    case "event":
      return "bg-[#18181b] text-white"
  }
}
