const moneyDraftPattern = /^(?:\d+|\d*\.\d{0,2})?$/

function stripMoneyPresentation(value: string) {
  return value.replace(/[$£,\s]/g, "")
}

export function normalizeMoneyDraft(value: string) {
  const normalized = stripMoneyPresentation(value)
  return moneyDraftPattern.test(normalized) ? normalized : null
}

export function parseMoneyInput(value: string) {
  const parsed = Number(stripMoneyPresentation(value))
  if (!Number.isFinite(parsed)) return 0
  return Math.round(Math.max(0, parsed) * 100) / 100
}
