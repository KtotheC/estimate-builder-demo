export type DeleteOutcome = "deleted" | "absent" | "refused"

/**
 * Parse the result returned by the delete RPCs. Unknown values must fail closed so a
 * server-side contract change cannot be mistaken for a successful local-only deletion.
 */
export function readDeleteOutcome(rpcName: string, data: unknown): DeleteOutcome {
  if (data === "deleted" || data === "refused" || data === "absent") return data
  throw new Error(`${rpcName} returned an unrecognized outcome: ${JSON.stringify(data)}`)
}

/**
 * An absent server row is benign only when this browser never synced the record. Refused
 * deletes and missing rows for synced records must leave the local copy intact.
 */
export function deleteOutcomeAllowsLocalRemoval(
  outcome: DeleteOutcome,
  wasSynced: boolean
) {
  if (outcome === "refused") return false
  if (outcome === "absent" && wasSynced) return false
  return true
}
