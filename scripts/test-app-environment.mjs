import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"

import ts from "typescript"

const { appBannerState, appEnvironmentName } = loadModule()

test("missing Supabase env gets the demo-mode banner", () => {
  const banner = appBannerState(false, false)

  assert.equal(appEnvironmentName(false, false), "local")
  assert.equal(banner.kind, "offline")
  assert.equal(banner.role, "status")
  assert.equal(banner.ariaLabel, "Demo mode")
  assert.equal(banner.message, "Demo mode: sample data only, saved in this browser")
})

test("configured production Supabase gets no banner", () => {
  assert.equal(appEnvironmentName(true, false), "production")
  assert.equal(appBannerState(true, false), null)
})

test("configured staging Supabase keeps the staging banner", () => {
  const banner = appBannerState(true, true)

  assert.equal(appEnvironmentName(true, true), "staging")
  assert.equal(banner.kind, "staging")
  assert.equal(banner.role, "status")
})

function loadModule() {
  const source = readFileSync(new URL("../src/lib/app-environment.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const compiledModule = { exports: {} }
  const context = vm.createContext({ console, exports: compiledModule.exports, module: compiledModule })
  new vm.Script(outputText, { filename: "app-environment.cjs" }).runInContext(context)
  return compiledModule.exports
}
