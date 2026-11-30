import {
  manualPlanningCodes,
  planningTotal,
  type Area,
  type Currency,
  type EstimateTotals,
  type PlanningCode,
  type PriceBook,
} from "@/lib/estimate-totals"
import { AreaIdentity, money, planningLabels } from "@/components/workspace/workspace-foundation"

export function PlanningView({
  areas,
  priceBook,
  totals,
  onAdjust,
  locked,
  currency,
}: {
  areas: Area[]
  priceBook: PriceBook
  totals: EstimateTotals
  onAdjust: (areaId: string, code: PlanningCode, delta: number) => void
  locked: boolean
  currency: Currency
}) {
  const planningAmount = areas.reduce((sum, area) => sum + planningTotal(area, priceBook), 0)
  const reconciliationAmount = totals.postEventRecon
  const combinedAmount = planningAmount + reconciliationAmount
  return (
    <div>
      <div className="mb-0.5 text-sm font-bold">Planning days · by area</div>
      <div className="mb-3.5 text-xs text-[#71717a]">
        Enter planning and reconciliation days by area. Each day uses the admin-controlled rate card.
      </div>
      <div className="max-w-[1100px] overflow-x-auto rounded-[10px] border border-[#e4e4e7] bg-white">
        <div className="min-w-[960px]">
          <div className="flex border-b border-[#e4e4e7] bg-[#fafafa]">
            <div className="w-[150px] shrink-0 px-3.5 py-3 text-[9px] font-semibold uppercase tracking-[0.4px] text-[#71717a]">
              Area
            </div>
            {manualPlanningCodes.map((code) => (
              <div key={code} className="flex-1 px-1 py-3 text-center text-[11px] font-semibold text-[#27272a]">
                {planningLabels[code]}
                <span className="ml-1 text-[10px] font-medium text-[#a1a1aa]">{money(priceBook.planningRates[code], currency)}/day</span>
              </div>
            ))}
            <div className="w-[100px] shrink-0 px-3.5 py-3 text-right text-[11px] font-semibold">Total</div>
          </div>
          {areas.map((area) => {
            const areaTotals = totals.areas.find((item) => item.areaId === area.id)
            const reconciliation = areaTotals?.postEventRecon ?? 0
            const areaTotal = planningTotal(area, priceBook) + reconciliation
            return (
              <div key={area.id} className="flex items-center border-b border-[#f4f4f6]">
                <div className="w-[150px] shrink-0 px-3.5 py-2.5 text-xs font-semibold">
                  <AreaIdentity area={area} compact />
                </div>
                {manualPlanningCodes.map((code) => (
                  <div key={code} className="flex flex-1 justify-center px-1 py-2">
                    <Stepper
                      value={area.planning[code]}
                      disabled={locked}
                      onDec={() => onAdjust(area.id, code, -1)}
                      onInc={() => onAdjust(area.id, code, 1)}
                    />
                  </div>
                ))}
                <div className="w-[100px] shrink-0 px-3.5 py-2.5 text-right text-[11px] font-semibold text-[#52525b]">
                  {money(areaTotal, currency)}
                </div>
              </div>
            )
          })}
          <div className="flex items-center bg-[#fafafa]">
            <div className="w-[260px] shrink-0 px-3.5 py-3">
              <div className="text-xs font-bold">Planning + reconciliation</div>
              <div className="mt-0.5 text-[9px] text-[#a1a1aa]">
                {money(planningAmount, currency)} planning + {money(reconciliationAmount, currency)} reconciliation
              </div>
            </div>
            <div className="flex-1" />
            <div className="w-[100px] shrink-0 px-3.5 py-3 text-right text-[13px] font-extrabold">{money(combinedAmount, currency)}</div>
          </div>
        </div>
      </div>
    </div>
  )
}

export function Stepper({ value, disabled, onDec, onInc }: { value: number; disabled?: boolean; onDec: () => void; onInc: () => void }) {
  return (
    <div className="inline-flex overflow-hidden rounded-[7px] border border-[#e4e4e7]">
      <button
        type="button"
        disabled={disabled}
        onClick={onDec}
        className="h-7 w-6 bg-[#fafafa] text-[13px] font-semibold text-[#71717a] disabled:cursor-not-allowed disabled:opacity-50"
      >
        −
      </button>
      <span className="flex h-7 w-[26px] items-center justify-center text-xs font-semibold">{value}</span>
      <button
        type="button"
        disabled={disabled}
        onClick={onInc}
        className="h-7 w-6 bg-[#fafafa] text-[13px] font-semibold text-[#4f46e5] disabled:cursor-not-allowed disabled:opacity-50"
      >
        +
      </button>
    </div>
  )
}
