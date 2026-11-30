"use client"

import * as React from "react"
import { ArrowLeft } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  customerName,
  equipmentCatalogForRateCard,
  equipmentLineQuantity,
  estimateTotalsForDraft,
  formatQuantity,
  formatShortDateTime,
  money,
  moneyPrecise,
  normalizeAreaCodeInput,
  priceBookForId,
  priceBookForMarket,
  safeMarket,
  type EstimateRecord,
  type EstimateVersion,
  type PricingOptions,
  type WorkspaceDraft,
} from "@/components/workspace/workspace-foundation"
import { formatDateRange } from "@/lib/dates"
import type { EquipmentRateOption } from "@/lib/equipment-catalog"
import {
  equipmentTotal,
  ispSupplierTotals,
  roundCurrency,
  type Area,
  type Currency,
  type EquipmentLine,
  type EstimateTotals,
} from "@/lib/estimate-totals"
import { cn } from "@/lib/utils"
import { displayRateCardLabel } from "@/lib/rate-card-label"

function EstimateIndexMetric({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("rounded-[10px] border border-[#e4e4e7] bg-white px-3 py-2.5", strong && "bg-[#18181b] text-white")}>
      <div className={cn("text-[9px] font-bold uppercase tracking-[0.4px] text-[#a1a1aa]", strong && "text-white/60")}>{label}</div>
      <div className="mt-1 text-lg font-extrabold tabular-nums">{value}</div>
    </div>
  )
}

type RevisionCompareRow = {
  id: string
  label: string
  current: string
  saved: string
  changed: boolean
}

type RevisionCompareSection = {
  id: string
  title: string
  rows: RevisionCompareRow[]
}

type EquipmentCompareItem = {
  name: string
  quantity: number
  value: number
}

function draftRateCardLabel(draft: WorkspaceDraft, pricingOptions: PricingOptions) {
  const market = safeMarket(draft.market)
  const priceBook = priceBookForMarket(draft.priceBookSnapshot ?? priceBookForId(draft.priceBookId, pricingOptions), market)
  return `${displayRateCardLabel(priceBook.label)} - ${market} - ${priceBook.currency}`
}

function compareText(value: string) {
  return value.trim() || "-"
}

function revisionCompareRow(id: string, label: string, current: string, saved: string): RevisionCompareRow {
  const currentValue = compareText(current)
  const savedValue = compareText(saved)
  return {
    id,
    label,
    current: currentValue,
    saved: savedValue,
    changed: currentValue !== savedValue,
  }
}

type CompareToken = {
  text: string
  key: string | null
}

function tokenizeCompareValue(value: string): CompareToken[] {
  const matches = value.match(/\s+|[A-Za-z0-9$£€]+(?:[.,:/-][A-Za-z0-9$£€]+)*|./g) ?? []
  return matches.map((text) => ({
    text,
    key: /[A-Za-z0-9$£€]/.test(text) ? text.toLowerCase() : null,
  }))
}

function highlightedTokenIndexes(value: string, compareTo: string) {
  const tokens = tokenizeCompareValue(value)
  const compareTokens = tokenizeCompareValue(compareTo)
  const source = tokens
    .map((token, tokenIndex) => ({ tokenIndex, key: token.key }))
    .filter((token): token is { tokenIndex: number; key: string } => Boolean(token.key))
  const target = compareTokens
    .map((token) => token.key)
    .filter((key): key is string => Boolean(key))

  if (!source.length || value === compareTo) return { tokens, changedIndexes: new Set<number>() }

  const lengths = Array.from({ length: source.length + 1 }, () => Array<number>(target.length + 1).fill(0))
  for (let sourceIndex = source.length - 1; sourceIndex >= 0; sourceIndex -= 1) {
    for (let targetIndex = target.length - 1; targetIndex >= 0; targetIndex -= 1) {
      lengths[sourceIndex][targetIndex] = source[sourceIndex].key === target[targetIndex]
        ? lengths[sourceIndex + 1][targetIndex + 1] + 1
        : Math.max(lengths[sourceIndex + 1][targetIndex], lengths[sourceIndex][targetIndex + 1])
    }
  }

  const matchedIndexes = new Set<number>()
  let sourceIndex = 0
  let targetIndex = 0
  while (sourceIndex < source.length && targetIndex < target.length) {
    if (source[sourceIndex].key === target[targetIndex]) {
      matchedIndexes.add(source[sourceIndex].tokenIndex)
      sourceIndex += 1
      targetIndex += 1
    } else if (lengths[sourceIndex + 1][targetIndex] >= lengths[sourceIndex][targetIndex + 1]) {
      sourceIndex += 1
    } else {
      targetIndex += 1
    }
  }

  const changedIndexes = new Set(source.map((token) => token.tokenIndex).filter((tokenIndex) => !matchedIndexes.has(tokenIndex)))
  return { tokens, changedIndexes }
}

function HighlightedCompareText({
  value,
  compareTo,
  tone,
}: {
  value: string
  compareTo: string
  tone: "current" | "saved"
}) {
  const { tokens, changedIndexes } = highlightedTokenIndexes(value, compareTo)
  return (
    <span className="break-words">
      {tokens.map((token, index) =>
        changedIndexes.has(index) ? (
          <mark
            key={`${token.text}-${index}`}
            className={cn(
              "rounded px-0.5 font-extrabold",
              tone === "current"
                ? "bg-[#fef3c7] text-[#92400e] ring-1 ring-[#f59e0b]/30"
                : "bg-[#fee2e2] text-[#991b1b] ring-1 ring-[#ef4444]/25"
            )}
          >
            {token.text}
          </mark>
        ) : (
          <React.Fragment key={`${token.text}-${index}`}>{token.text}</React.Fragment>
        )
      )}
    </span>
  )
}

function draftAreaOrderLabel(draft: WorkspaceDraft) {
  return draft.areas.map((area) => `${area.code || "NO CODE"} ${area.name}`).join(", ") || "No areas"
}

function areaCompareKey(area: Area) {
  const code = normalizeAreaCodeInput(area.code)
  if (code) return `code:${code}`
  const name = area.name.trim().toLowerCase()
  if (name) return `name:${name}`
  return `id:${area.id}`
}

function areaCompareLabel(area: Area | undefined) {
  if (!area) return "Unknown area"
  const code = normalizeAreaCodeInput(area.code)
  return code ? `${code} - ${area.name || "Unnamed area"}` : area.name || "Unnamed area"
}

function orderedAreaCompareKeys(currentDraft: WorkspaceDraft, savedDraft: WorkspaceDraft) {
  const keys: string[] = []
  const seen = new Set<string>()
  for (const area of [...currentDraft.areas, ...savedDraft.areas]) {
    const key = areaCompareKey(area)
    if (seen.has(key)) continue
    seen.add(key)
    keys.push(key)
  }
  return keys
}

function areaMapByCompareKey(areas: Area[]) {
  const map = new Map<string, Area>()
  for (const area of areas) map.set(areaCompareKey(area), area)
  return map
}

function areaTotalsMapByCompareKey(totals: EstimateTotals) {
  const map = new Map<string, EstimateTotals["areas"][number]>()
  for (const areaTotals of totals.areas) map.set(areaCompareKey(areaTotals.area), areaTotals)
  return map
}

function areaStructureSummary(area: Area | undefined) {
  if (!area) return "Not present"
  const positionCount = area.positions.length
  const equipmentCount = area.equipment.length
  return `${areaCompareLabel(area)} - ${positionCount} position${positionCount === 1 ? "" : "s"}, ${equipmentCount} equipment line${equipmentCount === 1 ? "" : "s"}`
}

function roleMixSummary(area: Area | undefined) {
  if (!area || !area.positions.length) return "No positions"
  const counts = new Map<string, number>()
  for (const position of area.positions) {
    const name = position.name.trim() || "Unnamed role"
    const label = position.staffingLabel?.trim()
    const groupedName = label ? `${label}: ${name}` : name
    counts.set(groupedName, (counts.get(groupedName) ?? 0) + 1)
  }
  return Array.from(counts.entries())
    .map(([name, count]) => `${name}${count > 1 ? ` x${count}` : ""}`)
    .join(", ")
}

function areaLaborSummary(areaTotals: EstimateTotals["areas"][number] | undefined, currency: Currency) {
  if (!areaTotals) return "Not present"
  return `${roleMixSummary(areaTotals.area)} - Staff ${money(areaTotals.staffLabor, currency)}, planning ${money(areaTotals.planningTotal, currency)}, recon ${money(areaTotals.postEventRecon, currency)}, total ${money(areaTotals.laborTotal, currency)}`
}

function areaExpenseSummary(areaTotals: EstimateTotals["areas"][number] | undefined, currency: Currency) {
  if (!areaTotals) return "Not present"
  const expense = areaTotals.expense
  const miscellaneousDetails = [
    expense.businessOccupationRate > 0 ? `B&O ${moneyPrecise(expense.businessOccupation, currency)}` : null,
    expense.miscFlat ? `flat ${money(expense.miscFlat, currency)}` : null,
  ].filter((detail): detail is string => Boolean(detail))
  const miscellaneousNote = miscellaneousDetails.length ? ` (incl. ${miscellaneousDetails.join(", ")})` : ""
  return `${expense.techs} tech${expense.techs === 1 ? "" : "s"}, ${expense.days} day${expense.days === 1 ? "" : "s"}, ${expense.nights} night${expense.nights === 1 ? "" : "s"} - Travel ${money(expense.transport, currency)}, meals ${money(expense.meals, currency)}, lodging ${money(expense.lodging, currency)}, miscellaneous ${money(expense.misc, currency)}${miscellaneousNote}, total ${money(expense.total, currency)}`
}

function areaMiscellaneousSummary(areaTotals: EstimateTotals["areas"][number] | undefined, currency: Currency) {
  if (!areaTotals) return "Not present"
  const suppliers = ispSupplierTotals([areaTotals.area]).map((item) => item.supplier || "Supplier not named")
  const supplierText = suppliers.length ? ` (${suppliers.join(", ")})` : ""
  return `Shipping ${money(areaTotals.shipping, currency)}, ISP ${money(areaTotals.isp, currency)}${supplierText}, supplies ${money(areaTotals.supplies, currency)}, total ${money(areaTotals.miscellaneousTotal, currency)}`
}

function equipmentCompareItemKey(item: EquipmentLine) {
  if (item.catalogItemId) return `catalog:${item.catalogItemId}`
  const name = item.name.trim().toLowerCase()
  return `name:${name || item.id}`
}

function equipmentCompareMapsByArea(draft: WorkspaceDraft, catalog: EquipmentRateOption[]) {
  const byArea = new Map<string, Map<string, EquipmentCompareItem>>()
  for (const area of draft.areas) {
    const itemMap = new Map<string, EquipmentCompareItem>()
    for (const item of area.equipment) {
      const key = equipmentCompareItemKey(item)
      const existing = itemMap.get(key)
      const quantity = equipmentLineQuantity(item, catalog)
      if (existing) {
        existing.quantity = roundCurrency(existing.quantity + quantity)
        existing.value = roundCurrency(existing.value + item.value)
      } else {
        itemMap.set(key, {
          name: item.name.trim() || "Unnamed item",
          quantity,
          value: item.value,
        })
      }
    }
    byArea.set(areaCompareKey(area), itemMap)
  }
  return byArea
}

function equipmentAreaSummary(area: Area | undefined, currency: Currency) {
  if (!area) return "Not present"
  const quantity = area.equipment.length
  return `${quantity} line${quantity === 1 ? "" : "s"} - ${money(equipmentTotal(area), currency)}`
}

function equipmentItemSummary(item: EquipmentCompareItem | undefined, currency: Currency) {
  if (!item) return "Not present"
  return `Qty ${formatQuantity(item.quantity)} - ${money(item.value, currency)}`
}

function orderedEquipmentItemKeys(
  currentItems: Map<string, EquipmentCompareItem> | undefined,
  savedItems: Map<string, EquipmentCompareItem> | undefined
) {
  const keys: string[] = []
  const seen = new Set<string>()
  for (const source of [currentItems, savedItems]) {
    if (!source) continue
    for (const key of source.keys()) {
      if (seen.has(key)) continue
      seen.add(key)
      keys.push(key)
    }
  }
  return keys
}

function estimateLockStateLabel(draft: WorkspaceDraft) {
  if (draft.status === "sent") return "Sent to client"
  return draft.snapshotLocked ? "Review locked" : "Open draft"
}

function revisionCompareSections(record: EstimateRecord, version: EstimateVersion, pricingOptions: PricingOptions): RevisionCompareSection[] {
  const currentDraft = record.draft
  const savedDraft = version.draft
  const currentMarket = safeMarket(currentDraft.market)
  const savedMarket = safeMarket(savedDraft.market)
  const currentPriceBook = priceBookForMarket(currentDraft.priceBookSnapshot ?? priceBookForId(currentDraft.priceBookId, pricingOptions), currentMarket)
  const savedPriceBook = priceBookForMarket(savedDraft.priceBookSnapshot ?? priceBookForId(savedDraft.priceBookId, pricingOptions), savedMarket)
  const currentTotals = estimateTotalsForDraft(currentDraft, pricingOptions)
  const savedTotals = estimateTotalsForDraft(savedDraft, pricingOptions)
  const areaKeys = orderedAreaCompareKeys(currentDraft, savedDraft)
  const currentAreas = areaMapByCompareKey(currentDraft.areas)
  const savedAreas = areaMapByCompareKey(savedDraft.areas)
  const currentAreaTotals = areaTotalsMapByCompareKey(currentTotals)
  const savedAreaTotals = areaTotalsMapByCompareKey(savedTotals)
  const currentEquipmentCatalog = equipmentCatalogForRateCard(currentDraft.customerId, currentDraft.priceBookId, currentMarket)
  const savedEquipmentCatalog = equipmentCatalogForRateCard(savedDraft.customerId, savedDraft.priceBookId, savedMarket)
  const currentEquipment = equipmentCompareMapsByArea(currentDraft, currentEquipmentCatalog)
  const savedEquipment = equipmentCompareMapsByArea(savedDraft, savedEquipmentCatalog)

  const setupRows = [
    revisionCompareRow("project-name", "Project name", currentDraft.projectName, savedDraft.projectName),
    revisionCompareRow("project-id", "Project ID", currentDraft.projectId, savedDraft.projectId),
    revisionCompareRow("recipient", "Provided for", currentDraft.estimateProvidedFor, savedDraft.estimateProvidedFor),
    revisionCompareRow("location", "Location", currentDraft.projectLocation, savedDraft.projectLocation),
    revisionCompareRow("dates", "Event dates", formatDateRange(currentDraft.startDate, currentDraft.endDate), formatDateRange(savedDraft.startDate, savedDraft.endDate)),
    ...(currentMarket === "UK" || savedMarket === "UK" || currentDraft.ukQuoteNumber || savedDraft.ukQuoteNumber
      ? [revisionCompareRow("uk-quote-number", "Quote No.", currentDraft.ukQuoteNumber, savedDraft.ukQuoteNumber)]
      : []),
    revisionCompareRow("customer", "Customer", customerName(currentDraft.customerId, pricingOptions), customerName(savedDraft.customerId, pricingOptions)),
    revisionCompareRow("rate-card", "Rate card", draftRateCardLabel(currentDraft, pricingOptions), draftRateCardLabel(savedDraft, pricingOptions)),
    revisionCompareRow("lock-state", "Lock state", estimateLockStateLabel(currentDraft), estimateLockStateLabel(savedDraft)),
  ]

  const areaRows = [
    revisionCompareRow("area-order", "Area order", draftAreaOrderLabel(currentDraft), draftAreaOrderLabel(savedDraft)),
    revisionCompareRow("area-count", "Area count", String(currentDraft.areas.length), String(savedDraft.areas.length)),
    ...areaKeys.map((key) =>
      revisionCompareRow(
        `area-${key}`,
        areaCompareLabel(currentAreas.get(key) ?? savedAreas.get(key)),
        areaStructureSummary(currentAreas.get(key)),
        areaStructureSummary(savedAreas.get(key))
      )
    ),
  ]

  const laborRows = areaKeys.map((key) =>
    revisionCompareRow(
      `labor-${key}`,
      areaCompareLabel(currentAreas.get(key) ?? savedAreas.get(key)),
      areaLaborSummary(currentAreaTotals.get(key), currentPriceBook.currency),
      areaLaborSummary(savedAreaTotals.get(key), savedPriceBook.currency)
    )
  )

  const expenseRows = areaKeys.map((key) =>
    revisionCompareRow(
      `expense-${key}`,
      areaCompareLabel(currentAreas.get(key) ?? savedAreas.get(key)),
      areaExpenseSummary(currentAreaTotals.get(key), currentPriceBook.currency),
      areaExpenseSummary(savedAreaTotals.get(key), savedPriceBook.currency)
    )
  )

  const miscellaneousRows = areaKeys.map((key) =>
    revisionCompareRow(
      `misc-${key}`,
      areaCompareLabel(currentAreas.get(key) ?? savedAreas.get(key)),
      areaMiscellaneousSummary(currentAreaTotals.get(key), currentPriceBook.currency),
      areaMiscellaneousSummary(savedAreaTotals.get(key), savedPriceBook.currency)
    )
  )

  const equipmentRows = areaKeys.flatMap((key) => {
    const currentArea = currentAreas.get(key)
    const savedArea = savedAreas.get(key)
    const label = areaCompareLabel(currentArea ?? savedArea)
    const currentItems = currentEquipment.get(key)
    const savedItems = savedEquipment.get(key)
    return [
      revisionCompareRow(
        `equipment-total-${key}`,
        `${label} total`,
        equipmentAreaSummary(currentArea, currentPriceBook.currency),
        equipmentAreaSummary(savedArea, savedPriceBook.currency)
      ),
      ...orderedEquipmentItemKeys(currentItems, savedItems).map((itemKey) => {
        const currentItem = currentItems?.get(itemKey)
        const savedItem = savedItems?.get(itemKey)
        return revisionCompareRow(
          `equipment-${key}-${itemKey}`,
          `${label} / ${(currentItem ?? savedItem)?.name ?? "Equipment item"}`,
          equipmentItemSummary(currentItem, currentPriceBook.currency),
          equipmentItemSummary(savedItem, savedPriceBook.currency)
        )
      }),
    ]
  })

  const totalRows = [
    revisionCompareRow("labor-total", "Staff labor", money(currentTotals.labor, currentPriceBook.currency), money(savedTotals.labor, savedPriceBook.currency)),
    revisionCompareRow("planning-total", "Planning", money(currentTotals.planning, currentPriceBook.currency), money(savedTotals.planning, savedPriceBook.currency)),
    revisionCompareRow("recon-total", "Post-event recon", money(currentTotals.postEventRecon, currentPriceBook.currency), money(savedTotals.postEventRecon, savedPriceBook.currency)),
    revisionCompareRow("expenses-total", "Expenses", money(currentTotals.expenses, currentPriceBook.currency), money(savedTotals.expenses, savedPriceBook.currency)),
    revisionCompareRow("equipment-total", "Equipment", money(currentTotals.equipment, currentPriceBook.currency), money(savedTotals.equipment, savedPriceBook.currency)),
    ...(currentTotals.taxesEnabled || savedTotals.taxesEnabled
      ? [revisionCompareRow(
          "tax-total",
          "Labor + equipment tax",
          money(currentTotals.tax - currentTotals.shippingTax, currentPriceBook.currency),
          money(savedTotals.tax - savedTotals.shippingTax, savedPriceBook.currency),
        )]
      : []),
    revisionCompareRow("shipping-total", "Shipping", money(currentTotals.shipping, currentPriceBook.currency), money(savedTotals.shipping, savedPriceBook.currency)),
    revisionCompareRow("isp-total", "ISP", money(currentTotals.isp, currentPriceBook.currency), money(savedTotals.isp, savedPriceBook.currency)),
    revisionCompareRow("supplies-total", "Supplies", money(currentTotals.supplies, currentPriceBook.currency), money(savedTotals.supplies, savedPriceBook.currency)),
    revisionCompareRow("vendor-total", "Vendor total", money(currentTotals.vendorTotal, currentPriceBook.currency), money(savedTotals.vendorTotal, savedPriceBook.currency)),
    revisionCompareRow("event-discount", "Customer event discount", money(-currentTotals.eventDiscount, currentPriceBook.currency), money(-savedTotals.eventDiscount, savedPriceBook.currency)),
    ...(currentTotals.taxesEnabled || savedTotals.taxesEnabled
      ? [
          revisionCompareRow("shipping-tax", "Shipping Tax (CA Only)", money(currentTotals.shippingTax, currentPriceBook.currency), money(savedTotals.shippingTax, savedPriceBook.currency)),
          revisionCompareRow("overall-project-tax", "Overall project tax (WA only)", money(currentTotals.overallProjectTax, currentPriceBook.currency), money(savedTotals.overallProjectTax, savedPriceBook.currency)),
        ]
      : []),
    revisionCompareRow("event-total", "Event total", money(currentTotals.eventTotal, currentPriceBook.currency), money(savedTotals.eventTotal, savedPriceBook.currency)),
  ]

  return [
    { id: "setup", title: "Setup", rows: setupRows },
    { id: "areas", title: "Areas", rows: areaRows },
    { id: "labor", title: "Labor by area", rows: laborRows },
    { id: "expenses", title: "Expenses by area", rows: expenseRows },
    { id: "miscellaneous", title: "Shipping, supplies & circuits by area", rows: miscellaneousRows },
    { id: "equipment", title: "Equipment by area", rows: equipmentRows },
    { id: "totals", title: "Totals", rows: totalRows },
  ]
}

export function VersionHistoryPanel({
  record,
  pricingOptions,
  onCompare,
  onRestore,
}: {
  record: EstimateRecord | null
  pricingOptions: PricingOptions
  onCompare: (recordId: string, versionId: string) => void
  onRestore: (recordId: string, versionId: string) => void
}) {
  return (
    <div className="overflow-hidden rounded-[10px] border border-[#e4e4e7] bg-white">
      <div className="border-b border-[#f4f4f6] bg-[#fafafa] px-4 py-3">
        <div className="text-xs font-bold">Revision history</div>
        <div className="mt-0.5 text-[11px] text-[#71717a]">
          {record ? `${record.optionName} - ${record.draft.projectId || "New project"}${record.draft.projectName ? ` - ${record.draft.projectName}` : ""}` : "Select an option to view saved revisions."}
        </div>
      </div>
      <div className="divide-y divide-[#f4f4f6]">
        {record?.versions.length ? (
          [...record.versions].reverse().map((version) => {
            const market = safeMarket(version.draft.market)
            const priceBook = priceBookForMarket(version.draft.priceBookSnapshot ?? priceBookForId(version.draft.priceBookId, pricingOptions), market)
            return (
              <div key={version.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div>
                  <div className="text-xs font-bold">v{version.version}</div>
                  <div className="mt-0.5 text-[11px] text-[#71717a]">
                    {formatShortDateTime(version.createdAt)} · {version.status === "sent" ? "Sent version" : version.snapshotLocked ? "Locked version" : "Draft version"} · {market}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right text-xs font-extrabold tabular-nums">{money(version.eventTotal, priceBook.currency)}</div>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => onCompare(record.id, version.id)}
                  >
                    Compare
                  </Button>
                  <Button size="xs" variant="outline" onClick={() => onRestore(record.id, version.id)}>
                    Restore as draft
                  </Button>
                </div>
              </div>
            )
          })
        ) : (
          <div className="px-4 py-6 text-xs text-[#71717a]">
            No saved revisions yet. Use <span className="font-semibold text-[#3f3f46]">Review & lock</span> in Builder to save the first formal checkpoint. Restoring a saved revision creates an editable draft.
          </div>
        )}
      </div>
    </div>
  )
}

export function RevisionComparePage({
  record,
  version,
  pricingOptions,
  onBack,
  onOpen,
  onRestore,
}: {
  record: EstimateRecord | null
  version: EstimateVersion | null
  pricingOptions: PricingOptions
  onBack: () => void
  onOpen: (recordId: string) => void
  onRestore: (recordId: string, versionId: string) => void
}) {
  if (!record || !version) {
    return (
      <section className="flex min-h-screen flex-col">
        <header className="border-b border-[#ececef] bg-white px-[22px] py-4">
          <Button size="sm" variant="outline" onClick={onBack}>
            <ArrowLeft data-icon="inline-start" />
            Back to projects
          </Button>
        </header>
        <div className="flex flex-1 items-center justify-center px-6">
          <div className="rounded-[10px] border border-[#d4d4d8] bg-white px-5 py-6 text-center">
            <div className="text-sm font-bold text-[#18181b]">No revision selected</div>
            <div className="mt-1 text-xs text-[#71717a]">Choose Compare from a saved revision to review differences.</div>
          </div>
        </div>
      </section>
    )
  }

  const sections = revisionCompareSections(record, version, pricingOptions)
  const changedRows = sections.flatMap((section) => section.rows.filter((row) => row.changed))
  const changedSections = sections.filter((section) => section.rows.some((row) => row.changed))
  const currentMarket = safeMarket(record.draft.market)
  const savedMarket = safeMarket(version.draft.market)
  const currentPriceBook = priceBookForMarket(record.draft.priceBookSnapshot ?? priceBookForId(record.draft.priceBookId, pricingOptions), currentMarket)
  const savedPriceBook = priceBookForMarket(version.draft.priceBookSnapshot ?? priceBookForId(version.draft.priceBookId, pricingOptions), savedMarket)
  const currentTotals = estimateTotalsForDraft(record.draft, pricingOptions)
  const savedTotals = estimateTotalsForDraft(version.draft, pricingOptions)

  return (
    <section className="flex min-h-screen flex-col">
      <header className="border-b border-[#ececef] bg-white px-[22px] py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#52525b] hover:text-[#18181b]"
            >
              <ArrowLeft className="size-3.5" />
              Projects
            </button>
            <div className="text-[11px] text-[#a1a1aa]">Revision compare</div>
            <h1 className="mt-0.5 text-lg font-bold text-[#18181b]">
              {record.draft.projectId || "New project"} - {record.optionName}
            </h1>
            <div className="mt-1 text-xs text-[#71717a]">
              Current draft compared with saved v{version.version} from {formatShortDateTime(version.createdAt)}.
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => onOpen(record.id)}>
              Open builder
            </Button>
            <Button size="sm" variant="outline" onClick={() => onRestore(record.id, version.id)}>
              Restore as draft
            </Button>
          </div>
        </div>
      </header>

      <div className="min-w-0 flex-1 px-[22px] py-[18px]">
        <div className="mb-4 grid gap-2 lg:grid-cols-4">
          <EstimateIndexMetric label="Differences" value={String(changedRows.length)} strong />
          <EstimateIndexMetric label="Groups changed" value={String(changedSections.length)} />
          <EstimateIndexMetric label="Current draft" value={money(currentTotals.eventTotal, currentPriceBook.currency)} />
          <EstimateIndexMetric label={`Saved v${version.version}`} value={money(savedTotals.eventTotal, savedPriceBook.currency)} />
        </div>

        <div className="mb-4 rounded-[10px] border border-[#d4d4d8] bg-white px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-[#18181b]">Changed rows only</div>
              <div className="mt-0.5 text-xs text-[#71717a]">
                Differences are grouped by the way PMs review the estimate: setup, areas, labor, expenses, equipment, and totals.
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-1.5">
              {sections.map((section) => {
                const count = section.rows.filter((row) => row.changed).length
                return (
                  <span
                    key={section.id}
                    className={cn(
                      "rounded-full border px-2 py-1 text-[10px] font-bold",
                      count
                        ? "border-[#fed7aa] bg-[#fff7ed] text-[#9a3412]"
                        : "border-[#e4e4e7] bg-[#fafafa] text-[#a1a1aa]"
                    )}
                  >
                    {section.title}: {count}
                  </span>
                )
              })}
            </div>
          </div>
        </div>

        {changedSections.length ? (
          <div className="grid gap-4">
            {changedSections.map((section) => {
              const rows = section.rows.filter((row) => row.changed)
              return (
                <div key={section.id} className="overflow-hidden rounded-[10px] border border-[#d4d4d8] bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e4e4e7] bg-[#fafafa] px-4 py-3">
                    <div className="text-sm font-bold text-[#18181b]">{section.title}</div>
                    <div className="text-[10px] font-bold uppercase tracking-[0.4px] text-[#a1a1aa]">
                      {rows.length} difference{rows.length === 1 ? "" : "s"}
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <div className="min-w-[1040px]">
                      <div className="grid grid-cols-[220px_minmax(0,1fr)_minmax(0,1fr)] border-b border-[#e4e4e7] bg-white text-[10px] font-bold uppercase tracking-[0.4px] text-[#71717a]">
                        <div className="px-4 py-2.5">Field</div>
                        <div className="px-4 py-2.5">Current draft</div>
                        <div className="px-4 py-2.5">Saved v{version.version}</div>
                      </div>
                      {rows.map((row) => (
                        <div
                          key={row.id}
                          className="grid grid-cols-[220px_minmax(0,1fr)_minmax(0,1fr)] border-b border-[#f4f4f6] last:border-b-0"
                        >
                          <div className="bg-[#fff7ed] px-4 py-3 text-xs font-bold leading-5 text-[#3f3f46]">{row.label}</div>
                          <div className="min-w-0 border-l border-[#f4f4f6] bg-[#fffaf3] px-4 py-3 text-xs font-semibold leading-5 text-[#18181b]">
                            <HighlightedCompareText value={row.current} compareTo={row.saved} tone="current" />
                          </div>
                          <div className="min-w-0 border-l border-[#f4f4f6] px-4 py-3 text-xs leading-5 text-[#52525b]">
                            <HighlightedCompareText value={row.saved} compareTo={row.current} tone="saved" />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="rounded-[10px] border border-[#d4d4d8] bg-white px-4 py-10 text-center">
            <div className="text-sm font-bold text-[#18181b]">No differences</div>
            <div className="mt-1 text-xs text-[#71717a]">The current draft matches saved v{version.version}.</div>
          </div>
        )}
      </div>
    </section>
  )
}
