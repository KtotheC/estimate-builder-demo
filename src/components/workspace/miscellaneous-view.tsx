import { Plus, Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { MoneyInput } from "@/components/workspace/money-input"
import { AreaIdentity, money } from "@/components/workspace/workspace-foundation"
import {
  miscellaneousKeys,
  normalizeIspCircuits,
  normalizeMiscellaneousAmounts,
  type Area,
  type Currency,
  type EstimateTotals,
  type MiscellaneousKey,
} from "@/lib/estimate-totals"

const miscellaneousLabels: Record<MiscellaneousKey, { title: string; subtitle: string }> = {
  shipping: { title: "Shipping", subtitle: "Manual shipping amount" },
  isp: { title: "ISP Circuits", subtitle: "Manual connectivity amount" },
  supplies: { title: "Supplies", subtitle: "Manual area supplies" },
}

export function MiscellaneousView({
  areas,
  totals,
  currency,
  locked,
  onAmount,
  onAddCircuit,
  onCircuit,
  onRemoveCircuit,
}: {
  areas: Area[]
  totals: EstimateTotals
  currency: Currency
  locked: boolean
  onAmount: (areaId: string, key: MiscellaneousKey, value: string) => void
  onAddCircuit: (areaId: string) => void
  onCircuit: (areaId: string, circuitId: string, field: "supplier" | "amount", value: string) => void
  onRemoveCircuit: (areaId: string, circuitId: string) => void
}) {
  return (
    <div>
      <div className="mb-3.5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-0.5 text-sm font-bold">Additional charges by area</div>
          <div className="max-w-2xl text-xs text-[#71717a]">
            {totals.taxesEnabled
              ? "Enter client-facing shipping, connectivity, and supply charges by area. B&O remains in the Miscellaneous line on the Expenses tab."
              : "Enter client-facing shipping, connectivity, and supply charges by area."}
          </div>
        </div>
        <div className="rounded-lg bg-[#18181b] px-3 py-2 text-right text-white">
          <div className="text-[9px] font-semibold uppercase text-white/60">Additional charges</div>
          <div className="text-sm font-extrabold">{money(totals.miscellaneousTotal, currency)}</div>
        </div>
      </div>

      <div className="max-w-6xl overflow-x-auto rounded-[10px] border border-[#e4e4e7] bg-white">
        <table className="w-full min-w-[980px] border-separate border-spacing-0 text-xs">
          <thead>
            <tr className="bg-[#fafafa] text-[9px] uppercase tracking-[0.4px] text-[#71717a]">
              <th className="border-b border-[#e4e4e7] px-3 py-2 text-left font-semibold">Area</th>
              {miscellaneousKeys.map((key) => (
                <th key={key} className="border-b border-[#e4e4e7] px-3 py-2 text-right font-semibold">
                  <div>{miscellaneousLabels[key].title}</div>
                  <div className="mt-0.5 normal-case tracking-normal text-[#a1a1aa]">{miscellaneousLabels[key].subtitle}</div>
                </th>
              ))}
              <th className="border-b border-[#e4e4e7] px-3 py-2 text-right font-semibold">Area total</th>
            </tr>
          </thead>
          <tbody>
            {areas.map((area) => {
              const amounts = normalizeMiscellaneousAmounts(area.miscellaneous)
              const circuits = normalizeIspCircuits(area.ispCircuits, amounts.isp)
              const areaTotal = totals.miscellaneousBreakdown.find((item) => item.area.id === area.id)?.total ?? 0
              return (
                <tr key={area.id}>
                  <td className="border-b border-[#f4f4f6] px-3 py-3 text-xs font-bold text-[#27272a]">
                    <AreaIdentity area={area} compact />
                  </td>
                  {miscellaneousKeys.map((key) => {
                    if (key !== "isp") {
                      return (
                        <td key={key} className="border-b border-[#f4f4f6] px-3 py-3 align-top">
                          <div className="flex justify-end">
                            <MoneyInput
                              value={amounts[key]}
                              currency={currency}
                              disabled={locked}
                              onChange={(value) => onAmount(area.id, key, value)}
                            />
                          </div>
                        </td>
                      )
                    }

                    return (
                      <td key={key} className="w-[390px] border-b border-[#f4f4f6] px-3 py-3 align-top">
                        <div className="space-y-2">
                          {circuits.map((circuit) => (
                            <div key={circuit.id} className="grid grid-cols-[minmax(150px,1fr)_auto_28px] items-center gap-2">
                              <Input
                                value={circuit.supplier}
                                maxLength={120}
                                disabled={locked}
                                onChange={(event) => onCircuit(area.id, circuit.id, "supplier", event.target.value)}
                                placeholder="Supplier name"
                                className="h-8 text-xs"
                                aria-label={`${area.code} ISP circuit supplier`}
                              />
                              <MoneyInput
                                value={circuit.amount}
                                currency={currency}
                                disabled={locked}
                                onChange={(value) => onCircuit(area.id, circuit.id, "amount", value)}
                              />
                              <Button
                                size="icon-sm"
                                variant="ghost"
                                disabled={locked}
                                onClick={() => onRemoveCircuit(area.id, circuit.id)}
                                aria-label={`Remove ${circuit.supplier.trim() || "ISP"} circuit from ${area.name}`}
                              >
                                <Trash2 />
                              </Button>
                            </div>
                          ))}
                          <div className="flex items-center justify-between gap-2">
                            {!circuits.length ? <span className="text-[10px] text-[#a1a1aa]">No circuits added.</span> : <span />}
                            <Button size="xs" variant="outline" disabled={locked} onClick={() => onAddCircuit(area.id)}>
                              <Plus data-icon="inline-start" />
                              Circuit
                            </Button>
                          </div>
                        </div>
                      </td>
                    )
                  })}
                  <td className="border-b border-[#f4f4f6] px-3 py-3 text-right text-sm font-extrabold tabular-nums text-[#18181b]">
                    {money(areaTotal, currency)}
                  </td>
                </tr>
              )
            })}
            {!areas.length ? (
              <tr>
                <td colSpan={5} className="px-3 py-10 text-center text-xs text-[#71717a]">
                  Add an area before entering shipping, ISP, and supply charges.
                </td>
              </tr>
            ) : null}
            <tr className="bg-[#fafafa]">
              <td className="px-3 py-3 text-xs font-extrabold">Total</td>
              <td className="px-3 py-3 text-right text-xs font-bold tabular-nums">{money(totals.shipping, currency)}</td>
              <td className="px-3 py-3 text-right text-xs font-bold tabular-nums">{money(totals.isp, currency)}</td>
              <td className="px-3 py-3 text-right text-xs font-bold tabular-nums">{money(totals.supplies, currency)}</td>
              <td className="px-3 py-3 text-right text-sm font-extrabold tabular-nums">{money(totals.miscellaneousTotal, currency)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}
