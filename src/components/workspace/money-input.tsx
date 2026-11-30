import * as React from "react"

import type { Currency } from "@/lib/estimate-totals"
import { normalizeMoneyDraft, parseMoneyInput } from "@/lib/money-input"

export function MoneyInput({
  value,
  unit,
  currency,
  disabled,
  ariaLabel,
  onChange,
}: {
  value: number
  unit?: string
  currency: Currency
  disabled?: boolean
  ariaLabel?: string
  onChange: (value: string) => void
}) {
  const [draftValue, setDraftValue] = React.useState(() => String(value))
  const draftValueRef = React.useRef(draftValue)
  const emittedValueRef = React.useRef(value)
  const focusValueRef = React.useRef(value)
  const editingRef = React.useRef(false)
  const dirtyRef = React.useRef(false)

  React.useEffect(() => {
    emittedValueRef.current = value
    if (editingRef.current && dirtyRef.current) return
    const nextValue = String(value)
    draftValueRef.current = nextValue
    setDraftValue(nextValue)
  }, [value])

  function updateDraft(nextValue: string) {
    draftValueRef.current = nextValue
    setDraftValue(nextValue)
  }

  function emitValue(nextValue: number) {
    if (nextValue === emittedValueRef.current) return
    emittedValueRef.current = nextValue
    onChange(String(nextValue))
  }

  function commitDraft() {
    editingRef.current = false
    dirtyRef.current = false
    const nextValue = parseMoneyInput(draftValueRef.current)
    updateDraft(String(nextValue))
    emitValue(nextValue)
  }

  return (
    <div className="flex items-center gap-1">
      <div className="flex items-center rounded-md border border-[#e4e4e7] bg-white px-2">
        <span className="text-xs font-semibold text-[#a1a1aa]">{currency === "GBP" ? "£" : "$"}</span>
        <input
          value={draftValue}
          disabled={disabled}
          aria-label={ariaLabel}
          inputMode="decimal"
          onFocus={() => {
            focusValueRef.current = value
            editingRef.current = true
            dirtyRef.current = false
          }}
          onChange={(event) => {
            const nextDraft = normalizeMoneyDraft(event.target.value)
            if (nextDraft === null) return
            dirtyRef.current = true
            updateDraft(nextDraft)
            emitValue(parseMoneyInput(nextDraft))
          }}
          onBlur={commitDraft}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.currentTarget.blur()
              return
            }
            if (event.key === "Escape") {
              const focusValue = focusValueRef.current
              dirtyRef.current = false
              updateDraft(String(focusValue))
              emitValue(focusValue)
              event.currentTarget.blur()
            }
          }}
          className="w-[54px] bg-transparent px-0.5 py-1.5 text-right text-xs font-semibold outline-none disabled:text-[#a1a1aa]"
        />
      </div>
      {unit && <span className="w-10 text-[10px] text-[#a1a1aa]">{unit}</span>}
    </div>
  )
}
