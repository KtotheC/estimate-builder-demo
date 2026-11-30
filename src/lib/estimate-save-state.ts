export type SaveStateRecord = {
  id: string
  updatedAt: string
}

export type EstimateRecordSavePlan = {
  serialized: string
  shouldWrite: boolean
  shouldAnnounceCloudSync: boolean
}

export type ExternalRecordMergePlan = {
  action: "ignore" | "adopt" | "persist"
  serialized: string
}

export function jsonValuesEqual(left: unknown, right: unknown): boolean {
  if (left === right) return true
  if (Number.isNaN(left) && Number.isNaN(right)) return true
  if (!left || !right || typeof left !== "object" || typeof right !== "object") return false

  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false
    return left.every((item, index) => jsonValuesEqual(item, right[index]))
  }

  const leftRecord = left as Record<string, unknown>
  const rightRecord = right as Record<string, unknown>
  const leftKeys = Object.keys(leftRecord).filter((key) => leftRecord[key] !== undefined)
  const rightKeys = Object.keys(rightRecord).filter((key) => rightRecord[key] !== undefined)
  if (leftKeys.length !== rightKeys.length) return false

  return leftKeys.every(
    (key) => Object.hasOwn(rightRecord, key) && jsonValuesEqual(leftRecord[key], rightRecord[key])
  )
}

export function planEstimateRecordSave<T extends SaveStateRecord>(
  records: T[],
  lastSerialized: string | null,
  pushedAt: Record<string, string>,
  canSync: (record: T) => boolean
): EstimateRecordSavePlan {
  const serialized = JSON.stringify(records)
  if (serialized === lastSerialized || serializedValueEquals(records, lastSerialized)) {
    return {
      serialized,
      shouldWrite: false,
      shouldAnnounceCloudSync: false,
    }
  }

  return {
    serialized,
    shouldWrite: true,
    shouldAnnounceCloudSync: records.some(
      (record) => canSync(record) && pushedAt[record.id] !== record.updatedAt
    ),
  }
}

export function planExternalRecordMerge<T>(
  current: T[],
  incoming: T[],
  merged: T[]
): ExternalRecordMergePlan {
  const serialized = JSON.stringify(merged)
  if (jsonValuesEqual(current, merged)) return { action: "ignore", serialized }
  if (jsonValuesEqual(incoming, merged)) return { action: "adopt", serialized }
  return { action: "persist", serialized }
}

function serializedValueEquals(value: unknown, serialized: string | null) {
  if (serialized === null) return false
  try {
    return jsonValuesEqual(value, JSON.parse(serialized))
  } catch {
    return false
  }
}
