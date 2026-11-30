import * as React from "react"

import { Button } from "@/components/ui/button"
import { MoneyInput } from "@/components/workspace/money-input"
import {
  AreaIdentity,
  money,
  moneyPrecise,
  type ExpenseMode,
} from "@/components/workspace/workspace-foundation"
import {
  expenseRateKeys,
  type Area,
  type Currency,
  type ExpenseBreakdown,
  type ExpenseRates,
  type TaxBreakdown,
  type TaxRates,
} from "@/lib/estimate-totals"
import { cn } from "@/lib/utils"

export function ExpensesView({
  mode,
  ratesAll,
  breakdown,
  taxBreakdown,
  overrideCount,
  overrideAreaCount,
  baseNotice,
  onMode,
  onAllRate,
  onAreaRate,
  onAreaMiscFlat,
  onClearOverrides,
  taxBulkRates,
  overallProjectTaxRate,
  taxesEnabled,
  onTaxBulkRate,
  onApplyTaxRate,
  onAreaTaxRate,
  onOverallProjectTaxRate,
  locked,
  currency,
}: {
  mode: ExpenseMode
  ratesAll: ExpenseRates
  breakdown: ExpenseBreakdown[]
  taxBreakdown: TaxBreakdown[]
  overrideCount: number
  overrideAreaCount: number
  baseNotice: string | null
  onMode: (mode: ExpenseMode) => void
  onAllRate: (key: keyof ExpenseRates, value: string) => void
  onAreaRate: (areaId: string, key: keyof ExpenseRates, value: string) => void
  onAreaMiscFlat: (areaId: string, value: string) => void
  onClearOverrides: () => void
  taxBulkRates: TaxRates
  overallProjectTaxRate: number
  taxesEnabled: boolean
  onTaxBulkRate: (key: keyof TaxRates, value: string) => void
  onApplyTaxRate: (key: keyof TaxRates) => void
  onAreaTaxRate: (areaId: string, key: keyof TaxRates, value: string) => void
  onOverallProjectTaxRate: (value: string) => void
  locked: boolean
  currency: Currency
}) {
  const total = breakdown.reduce((sum, item) => sum + item.total, 0)
  return (
    <div className="min-w-0">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-sm font-bold">Expenses</div>
          <div className="mt-0.5 max-w-xl text-xs text-[#71717a]">Base rates apply to all areas. Area overrides stay custom.</div>
        </div>
        <div className="rounded-[10px] border border-[#d4d4d8] bg-white p-1 shadow-[0_2px_8px_rgba(24,24,27,.06)]">
          <div className="mb-1 px-1.5 text-[9px] font-bold uppercase tracking-[0.35px] text-[#71717a]">Expense mode</div>
          <div className="flex gap-1">
            <SegmentButton active={mode === "all"} disabled={locked} onClick={() => onMode("all")}>
              Base rates
            </SegmentButton>
            <SegmentButton active={mode === "area"} disabled={locked} onClick={() => onMode("area")}>
              Area overrides
            </SegmentButton>
          </div>
        </div>
      </div>

      <div className="grid min-w-0 gap-5">
        {mode === "all" ? (
          <div className="grid min-w-0 items-start gap-4 min-[1700px]:grid-cols-[340px_minmax(0,1fr)]">
            <ExpenseRateCard
              rates={ratesAll}
              overrideCount={overrideCount}
              overrideAreaCount={overrideAreaCount}
              baseNotice={baseNotice}
              onChange={onAllRate}
              onReviewOverrides={() => onMode("area")}
              onClearOverrides={onClearOverrides}
              locked={locked}
              currency={currency}
            />
            <ExpenseBreakdownTable breakdown={breakdown} total={total} currency={currency} />
          </div>
        ) : (
          <AreaExpenseTable
            breakdown={breakdown}
            ratesAll={ratesAll}
            onAreaRate={onAreaRate}
            onAreaMiscFlat={onAreaMiscFlat}
            locked={locked}
            total={total}
            currency={currency}
          />
        )}
        {taxesEnabled ? (
          <TaxByAreaTable
            breakdown={taxBreakdown}
            taxBulkRates={taxBulkRates}
            overallProjectTaxRate={overallProjectTaxRate}
            onTaxBulkRate={onTaxBulkRate}
            onApplyTaxRate={onApplyTaxRate}
            onAreaTaxRate={onAreaTaxRate}
            onOverallProjectTaxRate={onOverallProjectTaxRate}
            locked={locked}
            currency={currency}
          />
        ) : null}
      </div>
    </div>
  )
}
function SegmentButton({
  active,
  disabled,
  onClick,
  children,
}: {
  active: boolean
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "min-w-[132px] rounded-[7px] px-3.5 py-2 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-60",
        active
          ? "bg-[#18181b] text-white shadow-[0_6px_16px_rgba(24,24,27,.18)]"
          : "bg-[#f4f4f5] text-[#52525b] hover:bg-[#e4e4e7]"
      )}
    >
      {children}
    </button>
  )
}

function ExpenseRateCard({
  rates,
  overrideCount,
  overrideAreaCount,
  baseNotice,
  onChange,
  onReviewOverrides,
  onClearOverrides,
  locked,
  currency,
}: {
  rates: ExpenseRates
  overrideCount: number
  overrideAreaCount: number
  baseNotice: string | null
  onChange: (key: keyof ExpenseRates, value: string) => void
  onReviewOverrides: () => void
  onClearOverrides: () => void
  locked: boolean
  currency: Currency
}) {
  const rows: Array<{ key: keyof ExpenseRates; title: string; subtitle: string; unit: string }> = [
    { key: "transport", title: "Transportation", subtitle: "Flat, per tech", unit: "/ tech" },
    { key: "meals", title: "Meals", subtitle: "Per tech, per staffed day", unit: "/ day" },
    { key: "lodging", title: "Lodging", subtitle: "Hotel rate, per calculated night", unit: "/ night" },
    { key: "misc", title: "Miscellaneous", subtitle: "One-time, per tech", unit: "/ tech" },
  ]
  return (
    <div className="w-full overflow-hidden rounded-[10px] border border-[#e4e4e7] bg-white">
      <div className="border-b border-[#e4e4e7] bg-[#fafafa] px-4 py-3">
        <div className="text-[11px] font-bold uppercase tracking-[0.35px] text-[#52525b]">Base expense rates</div>
        <div className="mt-0.5 text-[11px] text-[#71717a]">Applies to every area. Custom overrides are preserved.</div>
      </div>
      {baseNotice ? (
        <div className="border-b border-[#bfdbfe] bg-[#eff6ff] px-4 py-2.5 text-[11px] font-semibold text-[#1d4ed8]">
          {baseNotice}
        </div>
      ) : null}
      {overrideCount > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#fed7aa] bg-[#fff7ed] px-4 py-2">
          <div className="flex min-w-0 items-center gap-2 text-[11px] font-semibold text-[#9a3412]">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#ea580c]" />
            <span>
              {overrideCount} custom {overrideCount === 1 ? "field" : "fields"} across {overrideAreaCount}{" "}
              {overrideAreaCount === 1 ? "area" : "areas"}
            </span>
          </div>
          <div className="flex shrink-0 gap-1.5">
            <Button size="xs" variant="outline" disabled={locked} onClick={onReviewOverrides}>
              View
            </Button>
            <Button size="xs" variant="outline" disabled={locked} onClick={onClearOverrides}>
              Reset all
            </Button>
          </div>
        </div>
      ) : null}
      {rows.map((row) => (
        <div key={row.key} className="flex items-center justify-between border-b border-[#f4f4f6] px-4 py-3">
          <div>
            <div className="text-xs font-semibold text-[#27272a]">{row.title}</div>
            <div className="text-[10px] text-[#a1a1aa]">{row.subtitle}</div>
          </div>
          <MoneyInput
            value={rates[row.key]}
            unit={row.unit}
            currency={currency}
            disabled={locked}
            onChange={(value) => onChange(row.key, value)}
          />
        </div>
      ))}
    </div>
  )
}

function PercentInput({
  value,
  disabled,
  onChange,
}: {
  value: number
  disabled?: boolean
  onChange: (value: string) => void
}) {
  return (
    <div className="flex items-center rounded-md border border-[#e4e4e7] bg-white px-2">
      <input
        type="number"
        min={0}
        max={100}
        step={0.01}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="w-[52px] bg-transparent py-1.5 text-right text-xs font-semibold outline-none disabled:text-[#a1a1aa]"
      />
      <span className="pl-1 text-xs font-semibold text-[#a1a1aa]">%</span>
    </div>
  )
}

function TaxByAreaTable({
  breakdown,
  taxBulkRates,
  overallProjectTaxRate,
  onTaxBulkRate,
  onApplyTaxRate,
  onAreaTaxRate,
  onOverallProjectTaxRate,
  locked,
  currency,
}: {
  breakdown: TaxBreakdown[]
  taxBulkRates: TaxRates
  overallProjectTaxRate: number
  onTaxBulkRate: (key: keyof TaxRates, value: string) => void
  onApplyTaxRate: (key: keyof TaxRates) => void
  onAreaTaxRate: (areaId: string, key: keyof TaxRates, value: string) => void
  onOverallProjectTaxRate: (value: string) => void
  locked: boolean
  currency: Currency
}) {
  const totals = breakdown.reduce(
    (sum, item) => ({
      laborBase: sum.laborBase + item.laborBase,
      laborTax: sum.laborTax + item.laborTax,
      equipmentBase: sum.equipmentBase + item.equipmentBase,
      equipmentTax: sum.equipmentTax + item.equipmentTax,
      shippingBase: sum.shippingBase + item.shippingBase,
      shippingTax: sum.shippingTax + item.shippingTax,
      total: sum.total + item.total,
    }),
    { laborBase: 0, laborTax: 0, equipmentBase: 0, equipmentTax: 0, shippingBase: 0, shippingTax: 0, total: 0 }
  )

  return (
    <div className="min-w-0 overflow-hidden rounded-[10px] border border-[#e4e4e7] bg-white">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#e4e4e7] bg-[#fafafa] px-4 py-3">
        <div>
          <div className="text-xs font-bold text-[#27272a]">Estimate taxes</div>
          <div className="mt-0.5 max-w-2xl text-[11px] text-[#71717a]">
            Apply labor and equipment rates to every area, then adjust individual cities below. Travel labor is excluded. Shipping and overall project taxes apply once to the estimate.
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <TaxRateControl
            label="Labor tax"
            value={taxBulkRates.labor}
            disabled={locked}
            actionLabel="Apply to all"
            onChange={(value) => onTaxBulkRate("labor", value)}
            onApply={() => onApplyTaxRate("labor")}
          />
          <TaxRateControl
            label="Equipment tax"
            value={taxBulkRates.equipment}
            disabled={locked}
            actionLabel="Apply to all"
            onChange={(value) => onTaxBulkRate("equipment", value)}
            onApply={() => onApplyTaxRate("equipment")}
          />
          <TaxRateControl
            label="Shipping Tax (CA Only)"
            value={taxBulkRates.shipping}
            disabled={locked}
            onChange={(value) => onTaxBulkRate("shipping", value)}
          />
          <TaxRateControl
            label="Overall Project Tax (WA Only)"
            value={overallProjectTaxRate}
            disabled={locked}
            onChange={onOverallProjectTaxRate}
          />
        </div>
      </div>

      <div className="min-w-0 overflow-x-auto">
        <table className="w-full min-w-[880px] table-fixed border-separate border-spacing-0 text-[11px]">
          <thead>
            <tr className="bg-[#fafafa]">
              <ExpenseHeaderCell align="left" rowSpan={2} className="w-[165px] align-middle">
                Area
              </ExpenseHeaderCell>
              <TaxGroupHeader label="Labor" note="Travel excluded" />
              <TaxGroupHeader label="Equipment" note="Rentals" className="border-l border-[#e4e4e7]" />
              <ExpenseHeaderCell rowSpan={2} className="w-[110px] align-middle">
                Area tax total
              </ExpenseHeaderCell>
            </tr>
            <tr className="bg-[#fafafa]">
              <ExpenseHeaderCell className="w-[110px]">Base</ExpenseHeaderCell>
              <ExpenseHeaderCell className="w-[100px]">Rate</ExpenseHeaderCell>
              <ExpenseHeaderCell className="w-[105px]">Tax</ExpenseHeaderCell>
              <ExpenseHeaderCell className="w-[110px] border-l border-[#e4e4e7]">Base</ExpenseHeaderCell>
              <ExpenseHeaderCell className="w-[100px]">Rate</ExpenseHeaderCell>
              <ExpenseHeaderCell className="w-[105px]">Tax</ExpenseHeaderCell>
            </tr>
          </thead>
          <tbody>
            {breakdown.map((item) => (
              <tr key={item.area.id}>
                <td className="border-b border-[#f4f4f6] px-3 py-3 text-xs font-bold text-[#27272a]">
                  <AreaIdentity area={item.area} compact />
                </td>
                <ExpenseMoneyCell>{money(item.laborBase, currency)}</ExpenseMoneyCell>
                <td className="border-b border-[#f4f4f6] px-2.5 py-2">
                  <div className="flex justify-end">
                    <PercentInput
                      value={item.laborRate}
                      disabled={locked}
                      onChange={(value) => onAreaTaxRate(item.area.id, "labor", value)}
                    />
                  </div>
                </td>
                <ExpenseMoneyCell>{moneyPrecise(item.laborTax, currency)}</ExpenseMoneyCell>
                <ExpenseMoneyCell className="border-l border-[#e4e4e7]">{money(item.equipmentBase, currency)}</ExpenseMoneyCell>
                <td className="border-b border-[#f4f4f6] px-2.5 py-2">
                  <div className="flex justify-end">
                    <PercentInput
                      value={item.equipmentRate}
                      disabled={locked}
                      onChange={(value) => onAreaTaxRate(item.area.id, "equipment", value)}
                    />
                  </div>
                </td>
                <ExpenseMoneyCell>{moneyPrecise(item.equipmentTax, currency)}</ExpenseMoneyCell>
                <td className="border-b border-[#f4f4f6] px-3 py-3 text-right text-xs font-extrabold tabular-nums text-[#18181b]">
                  {moneyPrecise(item.laborTax + item.equipmentTax, currency)}
                </td>
              </tr>
            ))}
            <tr className="bg-[#fafafa]">
              <td className="px-3 py-3 text-xs font-extrabold">Area tax total</td>
              <td className="px-2.5 py-3 text-right text-xs font-semibold tabular-nums text-[#71717a]">{money(totals.laborBase, currency)}</td>
              <td className="px-2.5 py-3 text-right text-[#a1a1aa]">—</td>
              <td className="px-2.5 py-3 text-right text-xs font-bold tabular-nums">{moneyPrecise(totals.laborTax, currency)}</td>
              <td className="border-l border-[#e4e4e7] px-2.5 py-3 text-right text-xs font-semibold tabular-nums text-[#71717a]">{money(totals.equipmentBase, currency)}</td>
              <td className="px-2.5 py-3 text-right text-[#a1a1aa]">—</td>
              <td className="px-2.5 py-3 text-right text-xs font-bold tabular-nums">{moneyPrecise(totals.equipmentTax, currency)}</td>
              <td className="px-3 py-3 text-right text-sm font-extrabold tabular-nums">{moneyPrecise(totals.laborTax + totals.equipmentTax, currency)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}

function TaxGroupHeader({
  label,
  note,
  className,
}: {
  label: string
  note: string
  className?: string
}) {
  return (
    <th colSpan={3} className={cn("border-b border-[#e4e4e7] px-3 py-2 text-center", className)}>
      <div className="text-[10px] font-bold uppercase tracking-[0.35px] text-[#3f3f46]">{label}</div>
      <div className="mt-0.5 text-[9px] font-medium normal-case tracking-normal text-[#a1a1aa]">{note}</div>
    </th>
  )
}

function TaxRateControl({
  label,
  value,
  disabled,
  actionLabel,
  onChange,
  onApply,
}: {
  label: string
  value: number
  disabled: boolean
  actionLabel?: string
  onChange: (value: string) => void
  onApply?: () => void
}) {
  return (
    <div className="flex min-w-[180px] items-center gap-2 rounded-[8px] border border-[#e4e4e7] bg-white px-3 py-2">
      <label className="flex min-w-0 flex-1 items-center justify-between gap-2">
        <span className="text-[10px] font-bold text-[#52525b]">{label}</span>
        <PercentInput value={value} disabled={disabled} onChange={onChange} />
      </label>
      {onApply ? (
        <Button
          size="xs"
          variant="outline"
          disabled={disabled}
          aria-label={actionLabel ? `${actionLabel} ${label.toLowerCase()}` : undefined}
          onClick={onApply}
        >
          {actionLabel}
        </Button>
      ) : null}
    </div>
  )
}

function ExpenseBreakdownTable({
  breakdown,
  total,
  currency,
}: {
  breakdown: Array<{
    area: Area
    techs: number
    days: number
    nights: number
    transport: number
    meals: number
    lodging: number
    miscPerTech: number
    miscFlat: number
    misc: number
    businessOccupation: number
    total: number
  }>
  total: number
  currency: Currency
}) {
  return (
    <div className="min-w-0 overflow-hidden rounded-[10px] border border-[#e4e4e7] bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#e4e4e7] bg-[#fafafa] px-4 py-3">
        <div>
          <div className="text-xs font-bold text-[#27272a]">Expense rollup</div>
          <div className="mt-0.5 text-[11px] text-[#71717a]">Techs, meal days, and hotel nights come from staffed dates.</div>
        </div>
        <div className="text-right">
          <div className="text-[9px] font-bold uppercase tracking-[0.35px] text-[#a1a1aa]">Expenses</div>
          <div className="text-base font-extrabold tabular-nums text-[#18181b]">{money(total, currency)}</div>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-separate border-spacing-0 text-[11px]">
          <thead>
            <tr className="bg-white">
              <ExpenseHeaderCell align="left" className="w-[120px]">Area</ExpenseHeaderCell>
              <ExpenseHeaderCell>Techs</ExpenseHeaderCell>
              <ExpenseHeaderCell>Meal days</ExpenseHeaderCell>
              <ExpenseHeaderCell>Hotel nights</ExpenseHeaderCell>
              <ExpenseHeaderCell>Transport</ExpenseHeaderCell>
              <ExpenseHeaderCell>Meals</ExpenseHeaderCell>
              <ExpenseHeaderCell>Lodging</ExpenseHeaderCell>
              <ExpenseHeaderCell>Miscellaneous</ExpenseHeaderCell>
              <ExpenseHeaderCell>Total</ExpenseHeaderCell>
            </tr>
          </thead>
          <tbody>
            {breakdown.map((item) => (
              <tr key={item.area.id} className="border-b border-[#f4f4f6]">
                <td className="border-b border-[#f4f4f6] px-3 py-3 text-xs font-bold text-[#27272a]">
                  <AreaIdentity area={item.area} compact />
                </td>
                <ExpenseQtyCell>{item.techs}</ExpenseQtyCell>
                <ExpenseQtyCell>{item.days}</ExpenseQtyCell>
                <ExpenseQtyCell>{item.nights}</ExpenseQtyCell>
                <ExpenseMoneyCell>{money(item.transport, currency)}</ExpenseMoneyCell>
                <ExpenseMoneyCell>{money(item.meals, currency)}</ExpenseMoneyCell>
                <ExpenseMoneyCell>{money(item.lodging, currency)}</ExpenseMoneyCell>
                <td className="border-b border-[#f4f4f6] px-3 py-3 text-right align-top">
                  <div className="text-xs font-semibold tabular-nums text-[#3f3f46]">{money(item.misc, currency)}</div>
                  {item.businessOccupation ? (
                    <div className="mt-0.5 text-[9px] font-semibold text-[#a1a1aa]">incl. B&O {moneyPrecise(item.businessOccupation, currency)}</div>
                  ) : null}
                  {item.miscFlat ? (
                    <div className="mt-0.5 text-[9px] font-semibold text-[#a1a1aa]">incl. flat {money(item.miscFlat, currency)}</div>
                  ) : null}
                </td>
                <td className="border-b border-[#f4f4f6] px-3 py-3 text-right text-xs font-extrabold tabular-nums text-[#18181b]">
                  {money(item.total, currency)}
                </td>
              </tr>
            ))}
            <tr className="bg-[#fafafa]">
              <td className="px-3 py-3 text-xs font-extrabold">Expenses total</td>
              <td colSpan={7} />
              <td className="px-3 py-3 text-right text-sm font-extrabold tabular-nums">{money(total, currency)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}

function ExpenseHeaderCell({
  children,
  align = "right",
  className,
  colSpan,
  rowSpan,
}: {
  children: React.ReactNode
  align?: "left" | "right"
  className?: string
  colSpan?: number
  rowSpan?: number
}) {
  return (
    <th
      colSpan={colSpan}
      rowSpan={rowSpan}
      className={cn(
        "border-b border-[#e4e4e7] px-2.5 py-2.5 text-[9px] font-semibold uppercase tracking-[0.35px] text-[#71717a]",
        align === "left" ? "text-left" : "text-right",
        className
      )}
    >
      {children}
    </th>
  )
}

function ExpenseQtyCell({ children }: { children: React.ReactNode }) {
  return (
    <td className="border-b border-[#f4f4f6] px-2.5 py-3 text-right text-[11px] font-bold tabular-nums text-[#52525b]">
      {children}
    </td>
  )
}

function ExpenseMoneyCell({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <td className={cn("border-b border-[#f4f4f6] px-2.5 py-3 text-right text-[11px] font-semibold tabular-nums text-[#52525b]", className)}>
      {children}
    </td>
  )
}

function AreaExpenseTable({
  breakdown,
  ratesAll,
  onAreaRate,
  onAreaMiscFlat,
  locked,
  total,
  currency,
}: {
  breakdown: ExpenseBreakdown[]
  ratesAll: ExpenseRates
  onAreaRate: (areaId: string, key: keyof ExpenseRates, value: string) => void
  onAreaMiscFlat: (areaId: string, value: string) => void
  locked: boolean
  total: number
  currency: Currency
}) {
  return (
    <div className="min-w-0">
      <div className="min-w-0 overflow-hidden rounded-[10px] border border-[#e4e4e7] bg-white">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#e4e4e7] bg-[#fafafa] px-4 py-3">
          <div>
            <div className="text-xs font-bold text-[#27272a]">Area expense overrides</div>
            <div className="mt-0.5 text-[11px] text-[#71717a]">Override base rates or add a one-time flat miscellaneous amount for an area.</div>
          </div>
          <div className="text-right">
            <div className="text-[9px] font-bold uppercase tracking-[0.35px] text-[#a1a1aa]">Expenses</div>
            <div className="text-base font-extrabold tabular-nums text-[#18181b]">{money(total, currency)}</div>
          </div>
        </div>
        <div className="min-w-0 overflow-x-auto">
          <div className="min-w-[1020px]">
            <div className="flex items-center border-b border-[#e4e4e7] bg-[#fafafa]">
              <div className="w-[140px] shrink-0 px-3.5 py-2.5 text-[9px] font-semibold uppercase tracking-[0.4px] text-[#71717a]">Area</div>
              <div className="w-[135px] shrink-0 py-2.5 text-center text-[9px] font-semibold uppercase tracking-[0.35px] text-[#71717a]">Grid qty.</div>
              {["Transport / tech", "Meals / day", "Lodging / night", "Miscellaneous / tech"].map((label) => (
                <div key={label} className="flex-1 px-1 py-2.5 text-center text-[10px] font-semibold">
                  {label}
                </div>
              ))}
              <div className="flex-1 px-1 py-2.5 text-center text-[10px] font-semibold">Flat miscellaneous / area</div>
              <div className="w-20 shrink-0 px-3.5 py-2.5 text-right text-[9px] font-semibold">Total</div>
            </div>
            {breakdown.map((item) => (
              <div key={item.area.id} className="flex items-center border-b border-[#f4f4f6]">
                <div className="w-[140px] shrink-0 px-3.5 py-2.5 text-xs font-semibold">
                  <AreaIdentity area={item.area} compact />
                </div>
                <div className="w-[135px] shrink-0 text-center text-[10px] font-semibold text-[#71717a]">
                  {item.techs} techs · {item.days} days · {item.nights} nights
                </div>
                {expenseRateKeys.map((key) => (
                  <AreaExpenseRateCell
                    key={key}
                    value={item.rates[key]}
                    baseValue={ratesAll[key]}
                    isCustom={item.overrideKeys.includes(key)}
                    locked={locked}
                    currency={currency}
                    onChange={(value) => onAreaRate(item.area.id, key, value)}
                    onReset={() => onAreaRate(item.area.id, key, String(ratesAll[key]))}
                  />
                ))}
                <AreaExpenseFlatMiscCell
                  areaName={item.area.name}
                  value={item.miscFlat}
                  locked={locked}
                  currency={currency}
                  onChange={(value) => onAreaMiscFlat(item.area.id, value)}
                />
                <div className="w-20 shrink-0 px-3.5 py-2.5 text-right text-[11px] font-bold">{money(item.total, currency)}</div>
              </div>
            ))}
            <div className="flex items-center bg-[#fafafa]">
              <div className="w-[140px] shrink-0 px-3.5 py-3 text-xs font-bold">Total</div>
              <div className="flex-1" />
              <div className="w-20 shrink-0 px-3.5 py-3 text-right text-[13px] font-extrabold">{money(total, currency)}</div>
            </div>
          </div>
        </div>
      </div>
      <div className="mt-2 text-[11px] text-[#a1a1aa]">
        Quantities come straight from the grid. Base cells follow future base-rate edits; custom cells stay fixed until reset.
      </div>
    </div>
  )
}

function AreaExpenseFlatMiscCell({
  areaName,
  value,
  locked,
  currency,
  onChange,
}: {
  areaName: string
  value: number
  locked: boolean
  currency: Currency
  onChange: (value: string) => void
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-1 py-2">
      <MoneyInput
        value={value}
        currency={currency}
        disabled={locked}
        ariaLabel={`${areaName} flat miscellaneous`}
        onChange={onChange}
      />
      <div className="mt-1 min-h-[18px] text-[9px] font-semibold text-[#71717a]">One-time</div>
    </div>
  )
}

function AreaExpenseRateCell({
  value,
  baseValue,
  isCustom,
  locked,
  currency,
  onChange,
  onReset,
}: {
  value: number
  baseValue: number
  isCustom: boolean
  locked: boolean
  currency: Currency
  onChange: (value: string) => void
  onReset: () => void
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-1 py-2">
      <MoneyInput value={value} currency={currency} disabled={locked} onChange={onChange} />
      <div className="mt-1 flex min-h-[18px] items-center justify-center gap-1.5 text-[9px] font-semibold">
        {isCustom ? (
          <>
            <span className="h-1.5 w-1.5 rounded-full bg-[#ea580c]" />
            <span className="tabular-nums text-[#c2410c]">{rateDeltaLabel(value, baseValue, currency)}</span>
            <button
              type="button"
              disabled={locked}
              onClick={onReset}
              className="rounded px-1 py-0.5 text-[#52525b] underline-offset-2 hover:text-[#18181b] hover:underline disabled:cursor-not-allowed disabled:opacity-40"
            >
              Use base
            </button>
          </>
        ) : null}
      </div>
    </div>
  )
}

function rateDeltaLabel(value: number, baseValue: number, currency: Currency) {
  const delta = value - baseValue
  if (Math.abs(delta) < 0.005) return "Matches base"
  const sign = delta > 0 ? "+" : "-"
  return `${sign}${money(Math.abs(delta), currency)} vs base`
}
