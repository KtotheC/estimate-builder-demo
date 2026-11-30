export type EquipmentAssetOwner = "vendor" | "customer"

export type EquipmentRateOption = {
  id: string
  name: string
  category: string
  unitPrice: number
  sortOrder: number
  assetOwner: EquipmentAssetOwner
}

export type EquipmentGroupId = string

export type EquipmentGroup = {
  id: EquipmentGroupId
  label: string
  description: string
}

export const EQUIPMENT_GROUPS: EquipmentGroup[] = [
  { id: "print", label: "Printers & office", description: "Print and office rentals." },
  { id: "wireless", label: "Wi-Fi & controllers", description: "Wireless access points and controllers." },
  { id: "switching", label: "Network switches", description: "Access and aggregation switches." },
  { id: "server-racks", label: "Server racks", description: "Server rack rental tiers and bundles." },
  { id: "security", label: "Firewalls & security", description: "Firewall and security appliance kits." },
  { id: "sd-wan", label: "SD-WAN appliances", description: "SD-WAN rental kits, appliances and branch routers." },
  { id: "specialty", label: "Specialty kits", description: "Specialized event technology kits." },
  { id: "other", label: "Other rentals", description: "Unclassified rental equipment." },
]

export function equipmentGroupForName(name: string): EquipmentGroup {
  const normalized = name.toLowerCase()
  const groupId: EquipmentGroupId = (() => {
    if (normalized.includes("printer") || normalized.includes("print")) return "print"
    if (normalized.includes("sd-wan") || normalized.includes("branch router")) return "sd-wan"
    if (normalized.includes("rack")) return "server-racks"
    if (normalized.includes("wifi") || normalized.includes("wi-fi") || normalized.includes("wireless") || normalized.includes("controller")) return "wireless"
    if (normalized.includes("switch")) return "switching"
    if (normalized.includes("firewall")) return "security"
    if (normalized.includes("encoder") || normalized.includes("streaming")) return "specialty"
    return "other"
  })()

  return EQUIPMENT_GROUPS.find((group) => group.id === groupId) ?? EQUIPMENT_GROUPS[EQUIPMENT_GROUPS.length - 1]
}

export function equipmentCategoryForRate(item: { name: string; category?: string | null }) {
  return item.category?.trim() || equipmentGroupForName(item.name).label
}

export function groupedEquipmentRates<T extends { name: string; category?: string | null; sortOrder: number }>(items: T[]) {
  const grouped = new Map<string, T[]>()
  for (const item of items.toSorted((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))) {
    const category = equipmentCategoryForRate(item)
    grouped.set(category, [...(grouped.get(category) ?? []), item])
  }

  const knownOrder = new Map(EQUIPMENT_GROUPS.map((group, index) => [group.label, index]))
  return [...grouped.entries()]
    .map(([category, categoryItems], insertionIndex) => {
      const known = EQUIPMENT_GROUPS.find((group) => group.label === category)
      return {
        id: category,
        label: category,
        description: known?.description ?? "Custom equipment category.",
        items: categoryItems,
        order: knownOrder.get(category) ?? EQUIPMENT_GROUPS.length + insertionIndex,
      }
    })
    .toSorted((a, b) => a.order - b.order || a.label.localeCompare(b.label))
}

export function equipmentRatesWithoutGroup<
  T extends { name: string; category?: string | null; assetOwner: EquipmentAssetOwner },
>(items: T[], groupId: EquipmentGroupId, assetOwner: EquipmentAssetOwner) {
  return items.filter((item) => (
    item.assetOwner !== assetOwner || equipmentCategoryForRate(item) !== groupId
  ))
}

export function renameEquipmentCategory<
  T extends { name: string; category: string; assetOwner: EquipmentAssetOwner },
>(items: T[], currentCategory: string, nextCategory: string, assetOwner: EquipmentAssetOwner) {
  const normalizedCategory = nextCategory.trim()
  if (!normalizedCategory) return items
  return items.map((item) => (
    item.assetOwner === assetOwner && equipmentCategoryForRate(item) === currentCategory
      ? { ...item, category: normalizedCategory }
      : item
  ))
}

export function equipmentRateForNewCategory(
  id: string,
  category: string,
  assetOwner: EquipmentAssetOwner,
  sortOrder: number
): EquipmentRateOption {
  return {
    id,
    name: assetOwner === "customer" ? "New customer asset" : "New rental item",
    category: category.trim() || "Other rentals",
    unitPrice: 0,
    sortOrder,
    assetOwner,
  }
}

export function nextEquipmentSortOrder<
  T extends { name: string; category?: string | null; sortOrder: number; assetOwner: EquipmentAssetOwner },
>(items: T[], category: string, assetOwner: EquipmentAssetOwner) {
  const categoryOrders = items
    .filter((item) => item.assetOwner === assetOwner && equipmentCategoryForRate(item) === category)
    .map((item) => item.sortOrder)
  return (categoryOrders.length ? Math.max(...categoryOrders) : 0) + 10
}

export function reassignEquipmentCategory<
  T extends { id: string; name: string; category: string; sortOrder: number; assetOwner: EquipmentAssetOwner },
>(items: T[], itemId: string, nextCategory: string) {
  const item = items.find((candidate) => candidate.id === itemId)
  const category = nextCategory.trim()
  if (!item || !category || equipmentCategoryForRate(item) === category) return items
  const sortOrder = nextEquipmentSortOrder(items, category, item.assetOwner)
  return items.map((candidate) => candidate.id === itemId ? { ...candidate, category, sortOrder } : candidate)
}

export function moveEquipmentRateWithinCategory<
  T extends { id: string; name: string; category?: string | null; sortOrder: number; assetOwner: EquipmentAssetOwner },
>(items: T[], itemId: string, direction: "up" | "down") {
  const item = items.find((candidate) => candidate.id === itemId)
  if (!item) return items
  const category = equipmentCategoryForRate(item)
  const ordered = items
    .filter((candidate) => candidate.assetOwner === item.assetOwner && equipmentCategoryForRate(candidate) === category)
    .toSorted((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
  const currentIndex = ordered.findIndex((candidate) => candidate.id === itemId)
  const targetIndex = direction === "up" ? currentIndex - 1 : currentIndex + 1
  if (currentIndex < 0 || targetIndex < 0 || targetIndex >= ordered.length) return items

  const reordered = [...ordered]
  ;[reordered[currentIndex], reordered[targetIndex]] = [reordered[targetIndex], reordered[currentIndex]]
  const orderById = new Map(reordered.map((candidate, index) => [candidate.id, (index + 1) * 10]))
  return items.map((candidate) => {
    const sortOrder = orderById.get(candidate.id)
    return sortOrder === undefined ? candidate : { ...candidate, sortOrder }
  })
}

const DEFAULT_EQUIPMENT_RATE_ROWS: Array<Omit<EquipmentRateOption, "category">> = [
  { id: "color-printer-11x17", name: "Color Printer (11x17)", unitPrice: 650, sortOrder: 10, assetOwner: "vendor" },
  { id: "wifi-access-point", name: "Wi-Fi Access Point", unitPrice: 400, sortOrder: 20, assetOwner: "vendor" },
  { id: "switch-10-port", name: "10-port Switch", unitPrice: 120, sortOrder: 30, assetOwner: "vendor" },
  { id: "switch-24-port", name: "24-port Switch", unitPrice: 260, sortOrder: 40, assetOwner: "vendor" },
  { id: "switch-48-port", name: "48-port Switch", unitPrice: 300, sortOrder: 50, assetOwner: "vendor" },
  { id: "fibre-aggregation-switch", name: "Fibre Aggregation Switch", unitPrice: 450, sortOrder: 60, assetOwner: "vendor" },
  { id: "copper-aggregation-switch", name: "Copper Aggregation Switch", unitPrice: 300, sortOrder: 70, assetOwner: "vendor" },
  { id: "server-rack-large", name: "Server Rack (Large)", unitPrice: 24000, sortOrder: 80, assetOwner: "vendor" },
  { id: "server-rack-medium", name: "Server Rack (Medium)", unitPrice: 16000, sortOrder: 90, assetOwner: "vendor" },
  { id: "server-rack-small", name: "Server Rack (Small)", unitPrice: 12000, sortOrder: 100, assetOwner: "vendor" },
  { id: "edge-rack-large", name: "Edge Rack (Large)", unitPrice: 6000, sortOrder: 110, assetOwner: "vendor" },
  { id: "edge-rack-small", name: "Edge Rack (Small)", unitPrice: 3500, sortOrder: 120, assetOwner: "vendor" },
  { id: "wifi-controller", name: "Wi-Fi Controller", unitPrice: 2500, sortOrder: 130, assetOwner: "vendor" },
  { id: "firewall-kit", name: "Firewall Kit", unitPrice: 3000, sortOrder: 140, assetOwner: "vendor" },
  { id: "sd-wan-appliance-pair", name: "SD-WAN Appliance Pair", unitPrice: 2800, sortOrder: 150, assetOwner: "vendor" },
  { id: "sd-wan-appliance-medium", name: "SD-WAN Appliance (Medium)", unitPrice: 900, sortOrder: 160, assetOwner: "vendor" },
  { id: "sd-wan-appliance-small", name: "SD-WAN Appliance (Small)", unitPrice: 450, sortOrder: 170, assetOwner: "vendor" },
  { id: "branch-router", name: "Branch Router", unitPrice: 200, sortOrder: 180, assetOwner: "vendor" },
  { id: "branch-router-wifi", name: "Branch Router (Wi-Fi)", unitPrice: 200, sortOrder: 190, assetOwner: "vendor" },
  { id: "streaming-encoder-kit", name: "Streaming Encoder Kit", unitPrice: 6500, sortOrder: 200, assetOwner: "vendor" },
  { id: "stackable-switch-rental", name: "Stackable Switch Rental", unitPrice: 700, sortOrder: 210, assetOwner: "vendor" },
]

export const DEFAULT_EQUIPMENT_RATES: EquipmentRateOption[] = DEFAULT_EQUIPMENT_RATE_ROWS.map((item) => ({
  ...item,
  category: equipmentGroupForName(item.name).label,
}))
