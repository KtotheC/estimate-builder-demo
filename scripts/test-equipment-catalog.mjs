import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const equipmentCatalog = loadEquipmentCatalog()
const {
  DEFAULT_EQUIPMENT_RATES,
  equipmentCategoryForRate,
  equipmentGroupForName,
  equipmentRateForNewCategory,
  equipmentRatesWithoutGroup,
  groupedEquipmentRates,
  moveEquipmentRateWithinCategory,
  nextEquipmentSortOrder,
  reassignEquipmentCategory,
  renameEquipmentCategory,
} = equipmentCatalog

test("equipment catalog items resolve into PM-friendly groups", () => {
  assert.equal(equipmentGroupForName("Color Printer (11x17)").id, "print")
  assert.equal(equipmentGroupForName("Wi-Fi Access Point").id, "wireless")
  assert.equal(equipmentGroupForName("48-port Switch").id, "switching")
  assert.equal(equipmentGroupForName("Server Rack (Large)").id, "server-racks")
  assert.equal(equipmentGroupForName("SD-WAN Appliance (Medium)").id, "sd-wan")
  assert.equal(equipmentGroupForName("Firewall Kit").id, "security")
  assert.equal(equipmentGroupForName("Streaming Encoder Kit").id, "specialty")
  assert.equal(equipmentGroupForName("Edge Rack (Small)").id, "server-racks")
  assert.equal(equipmentGroupForName("Branch Router (Wi-Fi)").id, "sd-wan")
  assert.equal(equipmentGroupForName("Wi-Fi Controller").id, "wireless")
  assert.equal(equipmentGroupForName("Stackable Switch Rental").id, "switching")
})

test("grouped equipment keeps every default rental item", () => {
  const groups = groupedEquipmentRates(DEFAULT_EQUIPMENT_RATES)
  const groupedItems = groups.flatMap((group) => group.items)

  assert.equal(groupedItems.length, DEFAULT_EQUIPMENT_RATES.length)
  assert.equal(JSON.stringify(groups.map((group) => group.id)), JSON.stringify([
    "Printers & office",
    "Wi-Fi & controllers",
    "Network switches",
    "Server racks",
    "Firewalls & security",
    "SD-WAN appliances",
    "Specialty kits",
  ]))
})

test("stored categories override the legacy name heuristic", () => {
  const groups = groupedEquipmentRates([
    { id: "custom", name: "Wi-Fi Access Point", category: "Venue kits", unitPrice: 100, sortOrder: 1, assetOwner: "vendor" },
  ])

  assert.equal(groups.length, 1)
  assert.equal(groups[0].id, "Venue kits")
  assert.equal(equipmentCategoryForRate({ name: "Wi-Fi Access Point" }), "Wi-Fi & controllers")
})

test("default rentals remain vendor-owned", () => {
  assert.ok(DEFAULT_EQUIPMENT_RATES.every((item) => item.assetOwner === "vendor"))
})

test("deleting an equipment group is scoped to one owner and one rate-card copy", () => {
  const rates = [
    ...DEFAULT_EQUIPMENT_RATES,
    { id: "customer-switch", name: "Customer Aggregation Switch", category: "Network switches", unitPrice: 2000, sortOrder: 220, assetOwner: "customer" },
  ]
  const remaining = equipmentRatesWithoutGroup(rates, "Network switches", "vendor")

  assert.equal(remaining.some((item) => item.id === "customer-switch"), true)
  assert.equal(
    remaining.some((item) => item.assetOwner === "vendor" && item.category === "Network switches"),
    false,
  )
  assert.equal(DEFAULT_EQUIPMENT_RATES.some((item) => equipmentGroupForName(item.name).id === "switching"), true)
})

test("category helpers add and rename a custom category without crossing owners", () => {
  const added = equipmentRateForNewCategory("new", "Venue kits", "vendor", 99)
  const rates = [
    added,
    { ...added, id: "customer", assetOwner: "customer" },
  ]
  const renamed = renameEquipmentCategory(rates, "Venue kits", "Show floor", "vendor")

  assert.equal(added.category, "Venue kits")
  assert.equal(renamed.find((item) => item.id === "new").category, "Show floor")
  assert.equal(renamed.find((item) => item.id === "customer").category, "Venue kits")
})

test("items can move between stored categories and append at the end", () => {
  const rates = [
    { id: "a", name: "A", category: "Source", unitPrice: 1, sortOrder: 10, assetOwner: "vendor" },
    { id: "b", name: "B", category: "Target", unitPrice: 1, sortOrder: 10, assetOwner: "vendor" },
    { id: "c", name: "C", category: "Target", unitPrice: 1, sortOrder: 20, assetOwner: "vendor" },
  ]
  const reassigned = reassignEquipmentCategory(rates, "a", "Target")

  assert.equal(nextEquipmentSortOrder(rates, "Target", "vendor"), 30)
  assert.equal(reassigned.find((item) => item.id === "a").category, "Target")
  assert.equal(reassigned.find((item) => item.id === "a").sortOrder, 30)
})

test("equipment items move only within their category", () => {
  const rates = [
    { id: "a", name: "A", category: "Venue kits", unitPrice: 1, sortOrder: 10, assetOwner: "vendor" },
    { id: "b", name: "B", category: "Venue kits", unitPrice: 1, sortOrder: 20, assetOwner: "vendor" },
    { id: "other", name: "Other", category: "Other rentals", unitPrice: 1, sortOrder: 5, assetOwner: "vendor" },
  ]
  const moved = moveEquipmentRateWithinCategory(rates, "b", "up")

  assert.equal(moved.find((item) => item.id === "b").sortOrder, 10)
  assert.equal(moved.find((item) => item.id === "a").sortOrder, 20)
  assert.equal(moved.find((item) => item.id === "other").sortOrder, 5)
  assert.equal(moveEquipmentRateWithinCategory(moved, "b", "up"), moved)
})

function loadEquipmentCatalog() {
  const source = readFileSync(new URL("../src/lib/equipment-catalog.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  })
  const compiledModule = { exports: {} }
  const context = vm.createContext({
    console,
    exports: compiledModule.exports,
    module: compiledModule,
  })

  new vm.Script(outputText, { filename: "equipment-catalog.cjs" }).runInContext(context)

  return compiledModule.exports
}
