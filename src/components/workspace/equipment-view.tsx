import { Plus, Search, Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  AreaIdentity,
  equipmentCatalogItemForLine,
  equipmentLineQuantity,
  equipmentLineUnitPrice,
  formatQuantity,
  money,
} from "@/components/workspace/workspace-foundation"
import { groupedEquipmentRates, type EquipmentAssetOwner, type EquipmentRateOption } from "@/lib/equipment-catalog"
import { equipmentTotal, type Area, type Currency } from "@/lib/estimate-totals"

export function EquipmentPickerSheet({
  area,
  open,
  catalog,
  currency,
  assetOwner,
  customerName,
  query,
  onQuery,
  onSelect,
  onOpenChange,
}: {
  area: Area | null
  open: boolean
  catalog: EquipmentRateOption[]
  currency: Currency
  assetOwner: EquipmentAssetOwner
  customerName: string
  query: string
  onQuery: (query: string) => void
  onSelect: (rate: EquipmentRateOption) => void
  onOpenChange: (open: boolean) => void
}) {
  const normalizedQuery = query.trim().toLowerCase()
  const visibleCatalog = normalizedQuery
    ? catalog.filter((item) => item.name.toLowerCase().includes(normalizedQuery))
    : catalog
  const visibleGroups = groupedEquipmentRates(visibleCatalog)

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-[440px] sm:max-w-[500px]">
        <SheetHeader>
          <SheetTitle>{assetOwner === "customer" ? `Add ${customerName || "customer"} asset` : "Add rental equipment"}</SheetTitle>
          <SheetDescription>
            {area
              ? `Choose a ${assetOwner === "customer" ? `${customerName || "customer"}-owned asset` : "rate-card rental"} for ${area.code} · ${area.name}. Quantity is editable after adding.`
              : `Choose a ${assetOwner === "customer" ? `${customerName || "customer"}-owned asset` : "rate-card rental"}.`}
          </SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4">
          <div className="flex items-center gap-2 rounded-lg border border-[#e4e4e7] bg-white px-2">
            <Search className="text-[#a1a1aa]" />
            <input
              value={query}
              onChange={(event) => onQuery(event.target.value)}
              placeholder="Search printer, switch, rack, SD-WAN..."
              className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#a1a1aa]"
            />
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto rounded-[10px] border border-[#e4e4e7] bg-white">
            {visibleGroups.length ? (
              visibleGroups.map((group) => (
                <div key={group.id} className="border-b border-[#e4e4e7] last:border-b-0">
                  <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[#e4e4e7] bg-[#fafafa] px-3 py-2">
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-[0.5px] text-[#52525b]">{group.label}</div>
                    </div>
                    <div className="rounded-full border border-[#e4e4e7] bg-white px-2 py-0.5 text-[10px] font-bold text-[#71717a]">
                      {group.items.length}
                    </div>
                  </div>
                  <div className="divide-y divide-[#f4f4f6]">
                    {group.items.map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => onSelect(item)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="truncate text-xs font-bold text-[#27272a]">{item.name}</div>
                          <div className="mt-0.5 text-[10px] text-[#a1a1aa]">Admin-controlled rate</div>
                        </button>
                        <div className="shrink-0 text-right">
                          <div className="text-xs font-extrabold tabular-nums text-[#18181b]">{money(item.unitPrice, currency)}</div>
                          <div className="text-[9px] font-bold uppercase text-[#a1a1aa]">each</div>
                        </div>
                        <Button size="xs" variant="outline" onClick={() => onSelect(item)}>
                          Add
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            ) : (
              <div className="px-3 py-6 text-center text-xs text-[#71717a]">
                No matching equipment in this rate card.
              </div>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}

export function EquipmentView({
  areas,
  catalog,
  currency,
  locked,
  customerName,
  priceBookLabel,
  customerOwnedEquipmentEnabled,
  onPick,
  onQuantity,
  onRemove,
}: {
  areas: Area[]
  catalog: EquipmentRateOption[]
  currency: Currency
  locked: boolean
  customerName: string
  priceBookLabel: string
  customerOwnedEquipmentEnabled: boolean
  onPick: (assetOwner: EquipmentAssetOwner, areaId: string, itemId?: string) => void
  onQuantity: (assetOwner: EquipmentAssetOwner, areaId: string, itemId: string, quantity: string) => void
  onRemove: (assetOwner: EquipmentAssetOwner, areaId: string, itemId: string) => void
}) {
  const total = areas.reduce((sum, area) => sum + equipmentTotal(area), 0)
  const vendorCatalog = catalog.filter((item) => item.assetOwner === "vendor")
  const customerCatalog = catalog.filter((item) => item.assetOwner === "customer")
  const customerLabel = customerName.trim() || "Customer"
  return (
    <div>
      <div className="mb-3.5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-0.5 text-sm font-bold">Equipment · ECM by area</div>
          <div className="text-xs text-[#71717a]">Quantities from the customer equipment price list. Tax is set by area/city in Expenses.</div>
        </div>
        <div className="rounded-lg bg-[#18181b] px-3 py-2 text-right text-white">
          <div className="text-[9px] font-semibold uppercase text-white/60">Equipment total</div>
          <div className="text-sm font-extrabold">{money(total, currency)}</div>
        </div>
      </div>
      <EquipmentAreaList
        title="Rental Equipment"
        description="Rental equipment billed by us and included in estimate totals."
        assetOwner="vendor"
        areas={areas}
        catalog={vendorCatalog}
        currency={currency}
        locked={locked}
        onPick={onPick}
        onQuantity={onQuantity}
        onRemove={onRemove}
      />
      {customerOwnedEquipmentEnabled ? (
        <div className="mt-5">
          <EquipmentAreaList
            title={`${customerLabel} Owned Equipment`}
            description={`${customerLabel}-owned assets. These values are excluded from all estimate totals.`}
            emptyCatalogMessage={`No ${customerLabel}-owned equipment is configured for ${priceBookLabel}. Add it in Customers & pricing → Equipment, or switch this estimate to another rate card.`}
            assetOwner="customer"
            areas={areas}
            catalog={customerCatalog}
            currency={currency}
            locked={locked}
            onPick={onPick}
            onQuantity={onQuantity}
            onRemove={onRemove}
          />
        </div>
      ) : null}
    </div>
  )
}

function EquipmentAreaList({
  title,
  description,
  emptyCatalogMessage,
  assetOwner,
  areas,
  catalog,
  currency,
  locked,
  onPick,
  onQuantity,
  onRemove,
}: {
  title: string
  description: string
  emptyCatalogMessage?: string
  assetOwner: EquipmentAssetOwner
  areas: Area[]
  catalog: EquipmentRateOption[]
  currency: Currency
  locked: boolean
  onPick: (assetOwner: EquipmentAssetOwner, areaId: string, itemId?: string) => void
  onQuantity: (assetOwner: EquipmentAssetOwner, areaId: string, itemId: string, quantity: string) => void
  onRemove: (assetOwner: EquipmentAssetOwner, areaId: string, itemId: string) => void
}) {
  const equipmentForArea = (area: Area) => assetOwner === "customer" ? area.customerEquipment : area.equipment
  const total = areas.reduce((sum, area) => sum + equipmentForArea(area).reduce((lineSum, item) => lineSum + item.value, 0), 0)

  return (
    <section className="max-w-5xl overflow-hidden rounded-[10px] border border-[#e4e4e7] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e4e4e7] bg-[#fafafa] px-3.5 py-2.5">
        <div>
          <div className="text-xs font-extrabold text-[#27272a]">{title}</div>
          <div className="mt-0.5 text-[10px] text-[#71717a]">{description}</div>
        </div>
        <div className="text-right">
          <div className="text-[9px] font-semibold uppercase text-[#a1a1aa]">{assetOwner === "customer" ? "Asset schedule total" : "Section total"}</div>
          <div className="text-sm font-extrabold tabular-nums text-[#18181b]">{money(total, currency)}</div>
        </div>
      </div>
      <div className="overflow-x-auto">
        <div className="min-w-[720px]">
          {areas.map((area) => {
            const equipment = equipmentForArea(area)
            const areaTotal = equipment.reduce((sum, item) => sum + item.value, 0)
            return <div key={area.id} className="border-b border-[#e4e4e7] last:border-b-0">
            <div className="flex items-center justify-between bg-[#f4f4f8] px-3.5 py-2">
              <div className="text-xs font-bold">
                <AreaIdentity area={area} compact />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold text-[#52525b]">{money(areaTotal, currency)}</span>
                <Button size="xs" variant="outline" disabled={locked || !catalog.length} onClick={() => onPick(assetOwner, area.id)}>
                  <Plus data-icon="inline-start" />
                  Item
                </Button>
              </div>
            </div>
            {equipment.length ? (
              equipment.map((item) => {
                const catalogItem = equipmentCatalogItemForLine(item, catalog)
                const quantity = equipmentLineQuantity(item, catalog)
                const unitPrice = equipmentLineUnitPrice(item, catalog)
                return (
                  <div key={item.id} className="grid grid-cols-[minmax(220px,1fr)_88px_116px_116px_92px] items-center gap-2 border-b border-[#f4f4f6] px-3.5 py-2.5 last:border-b-0">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-[#27272a]">{catalogItem?.name ?? item.name}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-[#a1a1aa]">
                        <span>{catalogItem ? "Rate card item" : "Legacy item"}</span>
                        <span>·</span>
                        <button
                          type="button"
                          disabled={locked || !catalog.length}
                          onClick={() => onPick(assetOwner, area.id, item.id)}
                          className="font-bold text-[#2563eb] disabled:text-[#d4d4d8]"
                        >
                          Change
                        </button>
                      </div>
                    </div>
                    <Input
                      type="number"
                      min="0"
                      step="1"
                      value={formatQuantity(quantity)}
                      disabled={locked}
                      onChange={(event) => onQuantity(assetOwner, area.id, item.id, event.target.value)}
                      className="h-8 text-right text-xs font-bold tabular-nums"
                      aria-label={`${area.code} ${area.name} ${item.name} quantity`}
                    />
                    <div className="text-right text-xs font-semibold tabular-nums text-[#52525b]">{money(unitPrice, currency)}</div>
                    <div className="text-right text-xs font-extrabold tabular-nums text-[#18181b]">{money(item.value, currency)}</div>
                    <div className="flex justify-end gap-1">
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        disabled={locked}
                        onClick={() => onRemove(assetOwner, area.id, item.id)}
                        aria-label={`Remove ${item.name}`}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </div>
                )
              })
            ) : (
              <div className="px-3.5 py-3 text-[11px] text-[#a1a1aa]">
                {catalog.length
                  ? `No ${assetOwner === "customer" ? "customer-owned assets" : "equipment"} added for this area.`
                  : emptyCatalogMessage ?? `No rental equipment rates found for this rate card.`}
              </div>
            )}
          </div>
          })}
        </div>
      </div>
    </section>
  )
}

