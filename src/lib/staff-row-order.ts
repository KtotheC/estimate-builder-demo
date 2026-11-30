export type RowDropPlacement = "before" | "after"

export function reorderedRowIndexes(
  rowCount: number,
  sourceRowIndex: number,
  targetRowIndex: number,
  placement: RowDropPlacement
) {
  const order = Array.from({ length: Math.max(0, rowCount) }, (_, index) => index)
  if (
    sourceRowIndex < 0 ||
    targetRowIndex < 0 ||
    sourceRowIndex >= order.length ||
    targetRowIndex >= order.length ||
    sourceRowIndex === targetRowIndex
  ) {
    return order
  }

  const [movedRow] = order.splice(sourceRowIndex, 1)
  const targetPosition = order.indexOf(targetRowIndex)
  order.splice(placement === "after" ? targetPosition + 1 : targetPosition, 0, movedRow)
  return order
}

export function reorderRows<T>(rows: T[], order: number[]) {
  if (order.length !== rows.length) return rows
  return order.map((originalIndex) => rows[originalIndex])
}

export function reorderRowCodes<T extends string>(areaCodes: Record<string, T>, order: number[]) {
  const newIndexByOldIndex = new Map(order.map((oldIndex, newIndex) => [oldIndex, newIndex]))
  const nextCodes: Record<string, T> = {}

  for (const [key, code] of Object.entries(areaCodes)) {
    const [rowPart, dayPart] = key.split("_")
    const oldRowIndex = Number.parseInt(rowPart ?? "", 10)
    const dayIndex = Number.parseInt(dayPart ?? "", 10)
    const newRowIndex = newIndexByOldIndex.get(oldRowIndex)
    if (newRowIndex === undefined || !Number.isFinite(dayIndex)) continue
    nextCodes[`${newRowIndex}_${dayIndex}`] = code
  }

  return nextCodes
}
