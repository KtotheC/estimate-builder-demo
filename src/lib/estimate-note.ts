export const ESTIMATE_NOTE_MAX_LENGTH = 400

export function normalizeEstimateNote(value: unknown) {
  return typeof value === "string" ? value.slice(0, ESTIMATE_NOTE_MAX_LENGTH) : ""
}

export function displayedEstimateNote(value: unknown) {
  return normalizeEstimateNote(value).trim()
}
