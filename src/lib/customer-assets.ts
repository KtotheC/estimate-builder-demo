import { roundCurrency, type Area, type Currency, type EquipmentLine } from "@/lib/estimate-totals"

export type CustomerAssetAreaSchedule = {
  areaId: string
  areaName: string
  areaCode: string
  items: EquipmentLine[]
  total: number
}

export function buildCustomerAssetSchedule(areas: Area[]): CustomerAssetAreaSchedule[] {
  return areas.flatMap((area) => {
    if (!area.customerEquipment.length) return []
    const items = area.customerEquipment.map((item) => ({ ...item }))
    return [{
      areaId: area.id,
      areaName: area.name,
      areaCode: area.code,
      items,
      total: roundCurrency(items.reduce((sum, item) => sum + item.value, 0)),
    }]
  })
}

export function customerAssetScheduleTotal(schedule: CustomerAssetAreaSchedule[]) {
  return roundCurrency(schedule.reduce((sum, area) => sum + area.total, 0))
}

export function equipmentLineDisplayDetail(item: EquipmentLine, currency: Currency) {
  const quantity = finiteNonNegative(item.quantity)
  const unitPrice = finiteNonNegative(item.unitPrice)
  if (quantity !== null && unitPrice !== null) {
    return `${formatQuantity(quantity)} @ ${formatUnitPrice(unitPrice, currency)}`
  }

  const detail = item.detail.trim()
  if (!detail) return "-"
  const symbol = currency === "GBP" ? "£" : "$"
  return detail.replace(/(@\s*)[$£]/, `$1${symbol}`)
}

function finiteNonNegative(value: number | undefined) {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : null
}

function formatQuantity(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, "")
}

function formatUnitPrice(value: number, currency: Currency) {
  const symbol = currency === "GBP" ? "£" : "$"
  const amount = new Intl.NumberFormat(currency === "GBP" ? "en-GB" : "en-US", {
    maximumFractionDigits: 2,
  }).format(value)
  return `${symbol}${amount}`
}
