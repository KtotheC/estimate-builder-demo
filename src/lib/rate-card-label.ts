export function displayRateCardLabel(label: string) {
  return label.replace(/\s+(?:US|UK)\s*$/i, "").trim()
}
