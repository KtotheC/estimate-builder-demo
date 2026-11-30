import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const { buildCustomerAssetSchedule, customerAssetScheduleTotal, equipmentLineDisplayDetail } = loadModule()

test("customer asset schedules preserve area grouping and stay outside estimate totals", () => {
  const schedule = buildCustomerAssetSchedule([
    area("main", "Main", "MAIN", [asset("switch", 1200), asset("rack", 3000)]),
    area("empty", "Empty", "EMPTY", []),
    area("expo", "Expo", "EXPO", [asset("ap", 800)]),
  ])

  assert.equal(schedule.length, 2)
  assert.equal(schedule[0].areaCode, "MAIN")
  assert.equal(schedule[0].items.length, 2)
  assert.equal(schedule[0].total, 4200)
  assert.equal(schedule[1].areaName, "Expo")
  assert.equal(customerAssetScheduleTotal(schedule), 5000)
})

test("customer asset details use the selected estimate currency", () => {
  const pricedAsset = {
    id: "surface-pro",
    name: "Surface Pro",
    detail: "1000 @ $100",
    quantity: 1000,
    unitPrice: 100,
    value: 100000,
  }

  assert.equal(equipmentLineDisplayDetail(pricedAsset, "GBP"), "1000 @ £100")
  assert.equal(equipmentLineDisplayDetail(pricedAsset, "USD"), "1000 @ $100")
  assert.equal(
    equipmentLineDisplayDetail({ ...pricedAsset, quantity: undefined, unitPrice: undefined }, "GBP"),
    "1000 @ £100"
  )
})

function area(id, name, code, customerEquipment) {
  return {
    id,
    name,
    code,
    open: true,
    positions: [],
    planning: { pre: 0, pm: 0, inv: 0, recon: 0 },
    equipment: [],
    customerEquipment,
    miscellaneous: { shipping: 0, isp: 0, supplies: 0 },
  }
}

function asset(id, value) {
  return { id, name: id, detail: "1 each", value }
}

function loadModule() {
  const totalsSource = readFileSync(new URL("../src/lib/estimate-totals.ts", import.meta.url), "utf8")
  const moduleSource = readFileSync(new URL("../src/lib/customer-assets.ts", import.meta.url), "utf8")
  const compile = (source) => ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const totalsModule = { exports: {} }
  new vm.Script(compile(totalsSource)).runInContext(vm.createContext({ console, module: totalsModule, exports: totalsModule.exports }))
  const compiledModule = { exports: {} }
  const context = vm.createContext({
    console,
    module: compiledModule,
    exports: compiledModule.exports,
    require(specifier) {
      if (specifier === "@/lib/estimate-totals") return totalsModule.exports
      throw new Error(`Unexpected dependency: ${specifier}`)
    },
  })
  new vm.Script(compile(moduleSource)).runInContext(context)
  return compiledModule.exports
}
