export type OptionalColumnQueryError = {
  code?: string | null
  message?: string | null
  details?: string | null
  hint?: string | null
}

type OptionalColumnQueryResult<Row> = {
  data: Row[] | null
  error: OptionalColumnQueryError | null
}

type OptionalColumnQueryOptions<Row extends Record<string, unknown>> = {
  requiredColumns: readonly string[]
  optionalColumns: readonly string[]
  query: (columns: readonly string[]) => PromiseLike<OptionalColumnQueryResult<Row>>
}

export function isMissingOptionalColumnError(
  error: OptionalColumnQueryError,
  column: string,
) {
  if (error.code !== "42703" && error.code !== "PGRST204") return false
  const message = [error.message, error.details, error.hint].filter(Boolean).join(" ")
  return message.includes(column)
}

export async function queryWithOptionalColumns<Row extends Record<string, unknown>>({
  requiredColumns,
  optionalColumns,
  query,
}: OptionalColumnQueryOptions<Row>): Promise<Row[]> {
  const activeOptionalColumns = [...optionalColumns]
  const removedOptionalColumns = new Set<string>()

  while (true) {
    const result = await query([...requiredColumns, ...activeOptionalColumns])
    if (!result.error) {
      return (result.data ?? []).map((row) => {
        const normalized: Record<string, unknown> = { ...row }
        for (const column of removedOptionalColumns) normalized[column] = null
        return normalized as Row
      })
    }

    const missingColumn = activeOptionalColumns.find((column) =>
      isMissingOptionalColumnError(result.error!, column)
    )
    if (!missingColumn) throw result.error

    activeOptionalColumns.splice(activeOptionalColumns.indexOf(missingColumn), 1)
    removedOptionalColumns.add(missingColumn)
  }
}
