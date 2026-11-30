"use client"

import * as React from "react"
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Eraser,
  GripVertical,
  Pencil,
  Plus,
  Search,
  Tag,
  Trash2,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  areaPresets,
  codeStyle,
  demoClientPositionGroups,
  money,
  normalizeAreaCodeInput,
  roleRateKey,
  roleRateSummary,
  selectionBounds,
  staffGridRoleName,
  type AreaDropPlacement,
  type CodeDragState,
  type SelectionState,
} from "@/components/workspace/workspace-foundation"
import type { DateColumn } from "@/lib/dates"
import {
  areaLabor,
  codeKey,
  roleTotal,
  type Area,
  type Currency,
  type Role,
  type WorkCode,
} from "@/lib/estimate-totals"
import type { RowDropPlacement } from "@/lib/staff-row-order"
import {
  canonicalStaffingLabel,
  MAX_STAFFING_LABEL_LENGTH,
  staffingLabelOptions,
} from "@/lib/role-rates"
import { cn } from "@/lib/utils"

export function StaffGrid({
  areas,
  codes,
  bounds,
  selection,
  codeDrag,
  gridRef,
  chooserAllowedCodes,
  dates,
  areaDraftName,
  areaDraftCode,
  areaCodeIssues,
  locked,
  onToggleArea,
  onSetAllAreasOpen,
  onReorderArea,
  onMoveArea,
  onReorderPosition,
  onMovePosition,
  onAreaDraftName,
  onAreaDraftCode,
  onAreaName,
  onAreaCode,
  onCreateArea,
  onCreatePresetArea,
  onRemoveArea,
  onAddPosition,
  onPositionLabel,
  onClearPositionDates,
  onRemovePosition,
  onStartSelection,
  onSelectSingleCell,
  onExtendSelection,
  onStartCodeDrag,
  onEnterCodeDropTarget,
  onApplyCode,
  onCancel,
  currency,
}: {
  areas: Area[]
  codes: Record<string, Record<string, WorkCode>>
  bounds: ReturnType<typeof selectionBounds>
  selection: SelectionState
  codeDrag: CodeDragState
  gridRef: React.RefObject<HTMLDivElement | null>
  chooserAllowedCodes: WorkCode[]
  dates: DateColumn[]
  areaDraftName: string
  areaDraftCode: string
  areaCodeIssues: Record<string, string>
  locked: boolean
  onToggleArea: (areaId: string) => void
  onSetAllAreasOpen: (open: boolean) => void
  onReorderArea: (sourceAreaId: string, targetAreaId: string, placement: AreaDropPlacement) => void
  onMoveArea: (areaId: string, direction: -1 | 1) => void
  onReorderPosition: (areaId: string, sourceRowIndex: number, targetRowIndex: number, placement: RowDropPlacement) => void
  onMovePosition: (areaId: string, rowIndex: number, direction: -1 | 1) => void
  onAreaDraftName: (name: string) => void
  onAreaDraftCode: (code: string) => void
  onAreaName: (areaId: string, name: string) => void
  onAreaCode: (areaId: string, code: string) => void
  onCreateArea: () => void
  onCreatePresetArea: (preset: (typeof areaPresets)[number]) => void
  onRemoveArea: (areaId: string) => void
  onAddPosition: (areaId: string, rowIndex?: number) => void
  onPositionLabel: (areaId: string, rowIndex: number, label?: string) => void
  onClearPositionDates: (areaId: string, rowIndex: number) => void
  onRemovePosition: (areaId: string, rowIndex: number) => void
  onStartSelection: (areaId: string, row: number, day: number, event: React.MouseEvent) => void
  onSelectSingleCell: (areaId: string, row: number, day: number, event: React.MouseEvent) => void
  onExtendSelection: (areaId: string, row: number, day: number) => void
  onStartCodeDrag: (
    areaId: string,
    row: number,
    day: number,
    code: WorkCode,
    event: React.MouseEvent<HTMLDivElement>
  ) => void
  onEnterCodeDropTarget: (areaId: string, row: number, day: number) => void
  onApplyCode: (code: WorkCode | null) => void
  onCancel: () => void
  currency: Currency
}) {
  const [draggingAreaId, setDraggingAreaId] = React.useState<string | null>(null)
  const [areaDropTarget, setAreaDropTarget] = React.useState<{ areaId: string; placement: AreaDropPlacement } | null>(null)
  const [draggingPosition, setDraggingPosition] = React.useState<{ areaId: string; rowIndex: number } | null>(null)
  const [editingAreaId, setEditingAreaId] = React.useState<string | null>(null)
  const [editingAreaName, setEditingAreaName] = React.useState("")
  const [labelTarget, setLabelTarget] = React.useState<{ areaId: string; rowIndex: number } | null>(null)
  const [labelDraft, setLabelDraft] = React.useState("")
  const [positionDropTarget, setPositionDropTarget] = React.useState<{
    areaId: string
    rowIndex: number
    placement: RowDropPlacement
  } | null>(null)
  const draftCode = normalizeAreaCodeInput(areaDraftCode)
  const draftCodeTaken = Boolean(draftCode && areas.some((area) => normalizeAreaCodeInput(area.code) === draftCode))
  const draftCodeIssue = !draftCode ? "Area code required" : draftCodeTaken ? "Code already in use" : null
  const allAreasOpen = areas.length > 0 && areas.every((area) => area.open)
  const allAreasCollapsed = areas.length > 0 && areas.every((area) => !area.open)
  const reusableLabels = React.useMemo(() => staffingLabelOptions(areas), [areas])
  const labelArea = areas.find((area) => area.id === labelTarget?.areaId) ?? null
  const labelPosition = labelArea && typeof labelTarget?.rowIndex === "number"
    ? labelArea.positions[labelTarget.rowIndex] ?? null
    : null

  function startAreaNameEdit(area: Area) {
    if (locked) return
    setEditingAreaId(area.id)
    setEditingAreaName(area.name)
  }

  function finishAreaNameEdit(areaId: string) {
    const name = editingAreaName.trim()
    if (name) onAreaName(areaId, name)
    setEditingAreaId(null)
    setEditingAreaName("")
  }

  function cancelAreaNameEdit() {
    setEditingAreaId(null)
    setEditingAreaName("")
  }

  function showAreaStaffing(area: Area) {
    if (!area.open) onToggleArea(area.id)

    const focusStaffing = () => {
      const staffing = document.getElementById(`staffing-area-${area.id}`)
      if (!staffing) return false

      staffing.focus({ preventScroll: true })
      staffing.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        block: "nearest",
        inline: "nearest",
      })
      return true
    }

    window.requestAnimationFrame(() => {
      if (!focusStaffing()) window.requestAnimationFrame(focusStaffing)
    })
  }

  function startPositionLabelEdit(areaId: string, rowIndex: number, currentLabel?: string) {
    if (locked) return
    setLabelTarget({ areaId, rowIndex })
    setLabelDraft(currentLabel ?? "")
  }

  function closePositionLabelEdit() {
    setLabelTarget(null)
    setLabelDraft("")
  }

  function applyPositionLabel(value: string | undefined) {
    if (!labelTarget || locked) return
    onPositionLabel(
      labelTarget.areaId,
      labelTarget.rowIndex,
      canonicalStaffingLabel(value, reusableLabels)
    )
    closePositionLabelEdit()
  }

  function clearAreaDrag() {
    setDraggingAreaId(null)
    setAreaDropTarget(null)
  }

  function startAreaDrag(areaId: string, event: React.DragEvent<HTMLButtonElement>) {
    if (locked) {
      event.preventDefault()
      return
    }
    setDraggingAreaId(areaId)
    setAreaDropTarget({ areaId, placement: "before" })
    event.dataTransfer.effectAllowed = "move"
    event.dataTransfer.setData("text/plain", areaId)
  }

  function dropPlacementFromPointer(event: React.DragEvent<HTMLDivElement>): AreaDropPlacement {
    const rect = event.currentTarget.getBoundingClientRect()
    return event.clientY > rect.top + rect.height / 2 ? "after" : "before"
  }

  function enterAreaDropTarget(areaId: string, event: React.DragEvent<HTMLDivElement>) {
    if (locked || !draggingAreaId || draggingAreaId === areaId) return
    event.preventDefault()
    event.dataTransfer.dropEffect = "move"
    setAreaDropTarget({ areaId, placement: dropPlacementFromPointer(event) })
  }

  function dropArea(areaId: string, event: React.DragEvent<HTMLDivElement>) {
    if (locked) return
    event.preventDefault()
    const sourceAreaId = draggingAreaId ?? event.dataTransfer.getData("text/plain")
    const placement = areaDropTarget?.areaId === areaId ? areaDropTarget.placement : dropPlacementFromPointer(event)
    clearAreaDrag()
    if (!sourceAreaId || sourceAreaId === areaId) return
    onReorderArea(sourceAreaId, areaId, placement)
  }

  function clearPositionDrag() {
    setDraggingPosition(null)
    setPositionDropTarget(null)
  }

  function startPositionDrag(areaId: string, rowIndex: number, event: React.DragEvent<HTMLButtonElement>) {
    if (locked) {
      event.preventDefault()
      return
    }
    event.stopPropagation()
    setDraggingPosition({ areaId, rowIndex })
    setPositionDropTarget({ areaId, rowIndex, placement: "before" })
    event.dataTransfer.effectAllowed = "move"
    event.dataTransfer.setData("text/plain", `position:${areaId}:${rowIndex}`)
  }

  function enterPositionDropTarget(areaId: string, rowIndex: number, event: React.DragEvent<HTMLDivElement>) {
    if (locked || !draggingPosition || draggingPosition.areaId !== areaId || draggingPosition.rowIndex === rowIndex) return
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = "move"
    setPositionDropTarget({ areaId, rowIndex, placement: dropPlacementFromPointer(event) })
  }

  function dropPosition(areaId: string, rowIndex: number, event: React.DragEvent<HTMLDivElement>) {
    if (locked || !draggingPosition || draggingPosition.areaId !== areaId) return
    event.preventDefault()
    event.stopPropagation()
    const placement = positionDropTarget?.areaId === areaId && positionDropTarget.rowIndex === rowIndex
      ? positionDropTarget.placement
      : dropPlacementFromPointer(event)
    const sourceRowIndex = draggingPosition.rowIndex
    clearPositionDrag()
    if (sourceRowIndex === rowIndex) return
    onReorderPosition(areaId, sourceRowIndex, rowIndex, placement)
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mb-2.5 flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-sm font-bold">All areas · staff grid</div>
          <div className="mt-0.5 text-xs text-[#71717a]">
            Add positions, then drag or single-click dates to assign staffing codes.
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <div className="flex overflow-hidden rounded-[8px] border border-[#e4e4e7] bg-white">
            <button
              type="button"
              onClick={() => onSetAllAreasOpen(true)}
              disabled={!areas.length || allAreasOpen}
              className="inline-flex h-7 items-center gap-1 border-r border-[#e4e4e7] px-2.5 text-[11px] font-semibold text-[#3f3f46] transition hover:bg-[#f4f4f5] disabled:cursor-not-allowed disabled:text-[#a1a1aa]"
              aria-label="Expand all areas"
            >
              <ChevronDown className="size-3.5" />
              Expand all
            </button>
            <button
              type="button"
              onClick={() => onSetAllAreasOpen(false)}
              disabled={!areas.length || allAreasCollapsed}
              className="inline-flex h-7 items-center gap-1 px-2.5 text-[11px] font-semibold text-[#3f3f46] transition hover:bg-[#f4f4f5] disabled:cursor-not-allowed disabled:text-[#a1a1aa]"
              aria-label="Collapse all areas"
            >
              <ChevronRight className="size-3.5" />
              Collapse all
            </button>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <div className="flex flex-wrap items-start justify-end gap-1.5">
              <Input
                value={areaDraftName}
                disabled={locked}
                onChange={(event) => onAreaDraftName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") onCreateArea()
                }}
                placeholder="Custom area"
                className="h-7 w-[132px] text-xs"
              />
              <div>
                <Input
                  value={areaDraftCode}
                  disabled={locked}
                  onChange={(event) => onAreaDraftCode(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") onCreateArea()
                  }}
                  placeholder="Code"
                  aria-label="New area code"
                  className={cn(
                    "h-7 w-[82px] text-xs font-bold uppercase tracking-[0.25px]",
                    draftCodeIssue && "border-[#fdba74] bg-[#fff7ed]"
                  )}
                />
                {draftCodeIssue && <div className="mt-1 text-[9px] font-semibold text-[#c2410c]">{draftCodeIssue}</div>}
              </div>
              <Button size="sm" onClick={onCreateArea} disabled={locked || !areaDraftName.trim() || Boolean(draftCodeIssue)}>
                <Plus data-icon="inline-start" />
                Area
              </Button>
            </div>
            <div className="flex max-w-[620px] flex-wrap items-center justify-end gap-1" aria-label="Area presets">
              <span className="mr-1 text-[9px] font-bold uppercase tracking-[0.4px] text-[#a1a1aa]">Presets</span>
              {areaPresets.map((preset) => (
                <button
                  key={preset.code}
                  type="button"
                  disabled={locked}
                  onClick={() => onCreatePresetArea(preset)}
                  title={`Add ${preset.name} (${preset.code})`}
                  className="inline-flex h-6 items-center gap-1 rounded-full border border-[#e4e4e7] bg-white px-2 text-[10px] font-semibold text-[#3f3f46] transition hover:border-[#c7d2fe] hover:bg-[#eef2ff] hover:text-[#3730a3] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <span>{preset.name}</span>
                  <span className="rounded bg-[#f4f4f5] px-1 py-px text-[9px] font-extrabold text-[#71717a]">
                    {preset.code}
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3.5">
            {(Object.keys(codeStyle) as WorkCode[]).map((code) => (
              <span key={code} className="flex items-center gap-1 text-[11px] text-[#52525b]">
                <span
                  className="rounded px-1.5 py-0.5 text-[9px] font-bold"
                  style={{ background: codeStyle[code].bg, color: codeStyle[code].text }}
                >
                  {code}
                </span>
                {codeStyle[code].label}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* This element — not the page — is the scroll container the sticky date header and the
          sticky Position/Total columns pin against. Ticket 65 bounded it with a guessed
          calc(100vh-210px), which was wrong whenever the toolbar wrapped and left the page
          scrolling too. It now takes the leftover height from the shell's flex column, so there
          is exactly one vertical scrollbar and no magic number. */}
      <div
        ref={gridRef}
        className="relative min-h-[240px] flex-1 overflow-auto rounded-[10px] border border-[#e4e4e7] bg-white select-none lg:min-h-0"
      >
        {/* w-max keeps full-width rows (area bands, totals) spanning the whole scrollable
            content when the date columns outgrow the fixed minimum. */}
        <div className="w-max min-w-full">
          {/* Ticket 69 freeze panes. Stacking order inside the grid's relative container, top
              down: header corner (z-30) > header date cells (z-20) > body Position/Total
              (z-10) > normal cells. Sticky cells need their own opaque background — they
              overlap what scrolls beneath them and cannot rely on the row's paint. */}
          <div className="sticky top-0 z-20 flex border-b border-[#e4e4e7] bg-[#fafafa]">
            <div className="sticky left-0 z-30 flex w-[400px] shrink-0 items-end bg-[#fafafa] px-3 py-2 text-[9px] font-semibold uppercase tracking-[0.4px] text-[#71717a]">
              Position
            </div>
            <div className="sticky left-[400px] z-30 flex w-16 shrink-0 items-end justify-end border-l border-[#f1f1f4] bg-[#fafafa] px-2.5 py-2 text-[9px] font-semibold uppercase text-[#71717a]">
              Total
            </div>
            {dates.map((date, dayIndex) => {
              const selectedDate =
                !!bounds &&
                dayIndex >= bounds.dayStart &&
                dayIndex <= bounds.dayEnd
              const activeDate =
                codeDrag.over?.day === dayIndex ||
                selection.focus?.day === dayIndex
              return (
                <div
                  key={date.iso}
                  data-staff-date-header={date.iso}
                  aria-current={activeDate ? "date" : undefined}
                  className={cn(
                    "w-11 shrink-0 border-l border-[#f1f1f4] py-1 text-center text-[9px] text-[#a1a1aa] transition-colors",
                    activeDate && "font-semibold text-[#3730a3]"
                  )}
                  style={{
                    backgroundColor: activeDate
                      ? "var(--estimate-active-date-header-bg, #e0e7ff)"
                      : selectedDate
                        ? "var(--estimate-selected-date-header-bg, #eef2ff)"
                        : date.isWeekend
                          ? "var(--estimate-weekend-header-bg, #f1f5f9)"
                          : undefined,
                    boxShadow: activeDate ? "inset 0 -2px 0 #4f46e5" : undefined,
                  }}
                >
                  <div>{date.dow}</div>
                  <div className={cn("font-bold text-[#52525b]", activeDate && "text-[#312e81]")}>
                    {date.monthDay}
                  </div>
                </div>
              )
            })}
          </div>

          {areas.map((area, areaIndex) => {
            const areaCodes = codes[area.id] ?? {}
            const total = areaLabor(area, areaCodes, dates.length)
            const isDraggingArea = draggingAreaId === area.id
            const isDropTarget = Boolean(draggingAreaId && areaDropTarget?.areaId === area.id && draggingAreaId !== area.id)
            return (
              <div
                key={area.id}
                onDragOver={(event) => enterAreaDropTarget(area.id, event)}
                onDrop={(event) => dropArea(area.id, event)}
                className={cn(
                  "transition",
                  isDraggingArea && "opacity-60",
                  isDropTarget && areaDropTarget?.placement === "before" && "shadow-[inset_0_2px_0_#4f46e5]",
                  isDropTarget && areaDropTarget?.placement === "after" && "shadow-[inset_0_-2px_0_#4f46e5]"
                )}
              >
                <div className="flex w-full items-center border-b border-[#e7e7ec] bg-[#f4f4f8]">
                  <div className="sticky left-0 z-10 flex w-[400px] shrink-0 items-center gap-2 bg-[#f4f4f8] px-3 py-[6px]">
                    <button
                      type="button"
                      draggable={!locked}
                      disabled={locked}
                      onDragStart={(event) => startAreaDrag(area.id, event)}
                      onDragEnd={clearAreaDrag}
                      aria-label={`Drag to reorder ${area.name}`}
                      title="Drag to reorder area"
                      className="flex size-7 shrink-0 cursor-grab items-center justify-center rounded-md text-[#71717a] transition hover:bg-white hover:text-[#3f3f46] active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <GripVertical className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleArea(area.id)}
                      className="flex size-6 shrink-0 items-center justify-center rounded-md text-[#27272a] transition hover:bg-white"
                      aria-label={`${area.open ? "Collapse" : "Expand"} ${area.name}`}
                      title={area.open ? "Collapse area" : "Expand area"}
                    >
                      {area.open ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
                    </button>
                    {editingAreaId === area.id ? (
                      <Input
                        autoFocus
                        value={editingAreaName}
                        disabled={locked}
                        maxLength={80}
                        onChange={(event) => setEditingAreaName(event.target.value)}
                        onBlur={() => finishAreaNameEdit(area.id)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault()
                            finishAreaNameEdit(area.id)
                          }
                          if (event.key === "Escape") {
                            event.preventDefault()
                            cancelAreaNameEdit()
                          }
                        }}
                        aria-label={`Edit ${area.name} area name`}
                        className="h-6 min-w-0 flex-1 bg-white px-2 text-[11px] font-bold"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => showAreaStaffing(area)}
                        aria-expanded={area.open}
                        aria-controls={`staffing-area-${area.id}`}
                        aria-label={`Show staffed positions for ${area.name}`}
                        title={`${area.name} — show staffed positions`}
                        data-area-staffing-link={area.id}
                        className={cn(
                          "min-w-0 flex-1 cursor-pointer rounded-sm text-left text-xs font-bold text-[#27272a] transition hover:text-[#4338ca] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366f1] focus-visible:ring-offset-1",
                          area.open ? "break-words whitespace-normal leading-4" : "truncate"
                        )}
                      >
                        {area.name}
                      </button>
                    )}
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      disabled={locked || editingAreaId === area.id}
                      onClick={() => startAreaNameEdit(area)}
                      aria-label={`Edit area name ${area.name}`}
                      title="Edit area name"
                    >
                      <Pencil />
                    </Button>
                    <div className="relative shrink-0">
                      <Input
                        value={area.code}
                        disabled={locked}
                        onChange={(event) => onAreaCode(area.id, event.target.value)}
                        aria-label={`${area.name} area code`}
                        className={cn(
                          "h-6 w-[72px] bg-white px-2 text-center text-[10px] font-extrabold uppercase tracking-[0.25px]",
                          areaCodeIssues[area.id] && "border-[#fdba74] bg-[#fff7ed] text-[#9a3412]"
                        )}
                      />
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        disabled={locked || areaIndex === 0}
                        onClick={() => onMoveArea(area.id, -1)}
                        aria-label={`Move area ${area.name} up`}
                        title="Move area up"
                      >
                        <ArrowUp />
                      </Button>
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        disabled={locked || areaIndex === areas.length - 1}
                        onClick={() => onMoveArea(area.id, 1)}
                        aria-label={`Move area ${area.name} down`}
                        title="Move area down"
                      >
                        <ArrowDown />
                      </Button>
                      {/* Delete lives here in the fixed left cell so a long date range
                          never forces a horizontal scroll to remove an area. */}
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        disabled={locked}
                        onClick={() => onRemoveArea(area.id)}
                        aria-label={`Remove area ${area.name}`}
                        title="Remove area"
                        className="text-[#b91c1c] hover:bg-[#fef2f2] hover:text-[#991b1b]"
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </div>
                  <div className="sticky left-[400px] z-10 flex w-16 shrink-0 items-center justify-end border-l border-[#e7e7ec] bg-[#f4f4f8] px-2.5 text-[11px] font-bold text-[#3f3f46]">
                    {money(total, currency)}
                  </div>
                  <div className="flex-1" />
                </div>

                {area.open && (
                  <div
                    id={`staffing-area-${area.id}`}
                    role="region"
                    aria-label={`Staffed positions for ${area.name}`}
                    tabIndex={-1}
                    data-area-staffing-body={area.id}
                    className="w-full outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#6366f1]"
                  >
                    {area.positions.map((position, rowIndex) => {
                      const hasStaffDates = dates.some((_, dayIndex) => Boolean(areaCodes[codeKey(rowIndex, dayIndex)]))
                      const positionLabel = staffGridRoleName(position.name)
                      const isDraggingPosition = draggingPosition?.areaId === area.id && draggingPosition.rowIndex === rowIndex
                      const isPositionDropTarget = Boolean(
                        draggingPosition &&
                        positionDropTarget?.areaId === area.id &&
                        positionDropTarget.rowIndex === rowIndex &&
                        draggingPosition.rowIndex !== rowIndex
                      )
                      return (
                        <div
                          key={position.id}
                          data-staffing-label={position.staffingLabel || undefined}
                          onDragOver={(event) => enterPositionDropTarget(area.id, rowIndex, event)}
                          onDrop={(event) => dropPosition(area.id, rowIndex, event)}
                          className={cn(
                            "flex items-stretch border-b border-[#f4f4f6] transition",
                            isDraggingPosition && "opacity-55",
                            isPositionDropTarget && positionDropTarget?.placement === "before" && "shadow-[inset_0_2px_0_#4f46e5]",
                            isPositionDropTarget && positionDropTarget?.placement === "after" && "shadow-[inset_0_-2px_0_#4f46e5]"
                          )}
                        >
                          <div
                            className="sticky left-0 z-10 flex w-[400px] shrink-0 items-center gap-1 border-l-[3px] px-2 py-[7px]"
                            style={{
                              backgroundColor: position.staffingLabel
                                ? "var(--estimate-labeled-row-bg, #eff6ff)"
                                : "var(--estimate-empty-cell-bg, #fff)",
                              borderLeftColor: position.staffingLabel
                                ? "var(--estimate-label-accent, #60a5fa)"
                                : "transparent",
                            }}
                          >
                            <button
                              type="button"
                              draggable={!locked}
                              disabled={locked}
                              onDragStart={(event) => startPositionDrag(area.id, rowIndex, event)}
                              onDragEnd={clearPositionDrag}
                              aria-label={`Drag ${positionLabel} to reorder in ${area.code} ${area.name}`}
                              title="Drag to reorder position"
                              className="flex size-7 shrink-0 cursor-grab items-center justify-center rounded-md text-[#a1a1aa] transition hover:bg-[#f4f4f5] hover:text-[#52525b] active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              <GripVertical className="size-4" />
                            </button>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1 text-[11px] font-semibold text-[#27272a]">
                                <span className="truncate">{positionLabel}</span>
                                {position.staffingLabel ? (
                                  <span
                                    className="inline-flex max-w-[108px] shrink-0 items-center gap-1 truncate rounded-full border px-1.5 py-0.5 text-[8px] font-extrabold uppercase tracking-[0.25px]"
                                    title={`Staffing subgroup: ${position.staffingLabel}`}
                                    style={{
                                      backgroundColor: "var(--estimate-label-pill-bg, #dbeafe)",
                                      borderColor: "var(--estimate-label-pill-border, #93c5fd)",
                                      color: "var(--estimate-label-pill-text, #1e3a8a)",
                                    }}
                                  >
                                    <Tag className="size-2.5" aria-hidden="true" />
                                    <span className="truncate">{position.staffingLabel}</span>
                                  </span>
                                ) : null}
                              </div>
                              <div className="text-[9px] text-[#a1a1aa]">
                                {roleRateSummary(position, currency)}
                              </div>
                            </div>
                            <div className="ml-auto flex shrink-0 items-center gap-0.5">
                              <Button
                                size="icon-xs"
                                variant="ghost"
                                disabled={locked || rowIndex === 0}
                                onClick={() => onMovePosition(area.id, rowIndex, -1)}
                                aria-label={`Move ${positionLabel} up in ${area.code} ${area.name}`}
                                title="Move position up"
                              >
                                <ArrowUp />
                              </Button>
                              <Button
                                size="icon-xs"
                                variant="ghost"
                                disabled={locked || rowIndex === area.positions.length - 1}
                                onClick={() => onMovePosition(area.id, rowIndex, 1)}
                                aria-label={`Move ${positionLabel} down in ${area.code} ${area.name}`}
                                title="Move position down"
                              >
                                <ArrowDown />
                              </Button>
                              <Button
                                size="icon-xs"
                                variant="ghost"
                                disabled={locked}
                                onClick={() => startPositionLabelEdit(area.id, rowIndex, position.staffingLabel)}
                                aria-label={`${position.staffingLabel ? "Change" : "Add"} subgroup label for ${positionLabel} in ${area.code} ${area.name}`}
                                title={position.staffingLabel ? "Change subgroup label" : "Add subgroup label"}
                                className={position.staffingLabel ? "text-[#2563eb] hover:bg-[#dbeafe] hover:text-[#1d4ed8]" : undefined}
                              >
                                <Tag />
                              </Button>
                              <Button
                                size="icon-xs"
                                variant="ghost"
                                disabled={locked}
                                onClick={() => onAddPosition(area.id, rowIndex)}
                                aria-label={`Change ${positionLabel} in ${area.code} ${area.name}`}
                                title="Change position"
                              >
                                <Pencil />
                              </Button>
                              <Button
                                size="icon-xs"
                                variant="ghost"
                                disabled={locked || !hasStaffDates}
                                onClick={() => onClearPositionDates(area.id, rowIndex)}
                                aria-label={`Clear staffed dates for ${positionLabel} in ${area.code} ${area.name}`}
                                title="Clear staffed dates"
                              >
                                <Eraser />
                              </Button>
                              <Button
                                size="icon-xs"
                                variant="ghost"
                                disabled={locked}
                                onClick={() => onRemovePosition(area.id, rowIndex)}
                                aria-label={`Remove ${positionLabel} from ${area.code} ${area.name}`}
                                title="Remove position"
                                className="text-[#b91c1c] hover:bg-[#fef2f2] hover:text-[#991b1b]"
                              >
                                <Trash2 />
                              </Button>
                            </div>
                          </div>

                          <div
                            className="sticky left-[400px] z-10 flex w-16 shrink-0 items-center justify-end border-l border-[#f4f4f6] px-2.5 text-[10px] font-semibold text-[#52525b]"
                            style={{
                              backgroundColor: position.staffingLabel
                                ? "var(--estimate-labeled-row-bg, #eff6ff)"
                                : "var(--estimate-empty-cell-bg, #fff)",
                            }}
                          >
                            {roleTotal(area, areaCodes, rowIndex, dates.length) ? money(roleTotal(area, areaCodes, rowIndex, dates.length), currency) : "—"}
                          </div>

                          {dates.map((date, dayIndex) => {
                            const code = areaCodes[codeKey(rowIndex, dayIndex)]
                            const selected =
                              !!bounds &&
                              bounds.areaId === area.id &&
                              rowIndex >= bounds.rowStart &&
                              rowIndex <= bounds.rowEnd &&
                              dayIndex >= bounds.dayStart &&
                              dayIndex <= bounds.dayEnd
                            const dropTarget =
                              !!codeDrag.source &&
                              codeDrag.active &&
                              codeDrag.over?.areaId === area.id &&
                              codeDrag.over.row === rowIndex &&
                              codeDrag.over.day === dayIndex
                            return (
                              <GridCell
                                key={dayIndex}
                                areaId={area.id}
                                row={rowIndex}
                                day={dayIndex}
                                code={code}
                                weekend={date.isWeekend}
                                labeled={Boolean(position.staffingLabel)}
                                selected={selected}
                                draggableCode={Boolean(code) && !locked}
                                dropTarget={dropTarget}
                                top={selected && rowIndex === bounds?.rowStart}
                                bottom={selected && rowIndex === bounds?.rowEnd}
                                left={selected && dayIndex === bounds?.dayStart}
                                right={selected && dayIndex === bounds?.dayEnd}
                                ariaLabel={`${area.code} ${area.name}, ${positionLabel}${position.staffingLabel ? `, ${position.staffingLabel} subgroup` : ""}, ${date.longLabel}, ${code ? codeStyle[code].label : "empty"}`}
                                onMouseDown={(event) => {
                                  if (code) onStartCodeDrag(area.id, rowIndex, dayIndex, code, event)
                                  else onStartSelection(area.id, rowIndex, dayIndex, event)
                                }}
                                onClick={(event) => onSelectSingleCell(area.id, rowIndex, dayIndex, event)}
                                onMouseEnter={() => {
                                  onExtendSelection(area.id, rowIndex, dayIndex)
                                  onEnterCodeDropTarget(area.id, rowIndex, dayIndex)
                                }}
                              />
                            )
                          })}
                        </div>
                      )
                    })}
                    <button
                      type="button"
                      onClick={() => onAddPosition(area.id)}
                      disabled={locked}
                      className="flex w-full border-b border-[#f4f4f6]"
                    >
                      <div
                        className={cn(
                          "sticky left-0 z-10 w-[400px] shrink-0 bg-white px-3 py-2 text-left text-[11px] font-semibold",
                          locked ? "text-[#a1a1aa]" : "text-[#6366f1]"
                        )}
                      >
                        + Add position
                      </div>
                      <div className="sticky left-[400px] z-10 w-16 shrink-0 border-l border-[#f4f4f6] bg-white" />
                      <div className="flex-1" />
                    </button>
                  </div>
                )}
              </div>
            )
          })}
          {!areas.length && (
            <div className="border-t border-[#f4f4f6] px-3 py-8 text-center">
              <div className="text-xs font-semibold text-[#52525b]">No areas yet</div>
              <div className="mt-1 text-[11px] text-[#a1a1aa]">Name an area, set its code, then click Area to start staffing it.</div>
            </div>
          )}
        </div>

        {selection.chooser && bounds && (
          <SelectionChooser
            x={selection.chooser.x}
            y={selection.chooser.y}
            count={`${bounds.rowEnd - bounds.rowStart + 1} position${bounds.rowEnd > bounds.rowStart ? "s" : ""} × ${
              bounds.dayEnd - bounds.dayStart + 1
            } day${bounds.dayEnd > bounds.dayStart ? "s" : ""}`}
            allowedCodes={chooserAllowedCodes}
            onApply={onApplyCode}
            onCancel={onCancel}
          />
        )}
      </div>

      <StaffingLabelSheet
        area={labelArea}
        position={labelPosition}
        open={Boolean(labelPosition)}
        draft={labelDraft}
        reusableLabels={reusableLabels}
        onDraft={setLabelDraft}
        onApply={applyPositionLabel}
        onOpenChange={(open) => {
          if (!open) closePositionLabelEdit()
        }}
      />
    </div>
  )
}

function StaffingLabelSheet({
  area,
  position,
  open,
  draft,
  reusableLabels,
  onDraft,
  onApply,
  onOpenChange,
}: {
  area: Area | null
  position: Role | null
  open: boolean
  draft: string
  reusableLabels: string[]
  onDraft: (value: string) => void
  onApply: (value: string | undefined) => void
  onOpenChange: (open: boolean) => void
}) {
  const nextLabel = canonicalStaffingLabel(draft, reusableLabels)
  const currentLabel = position?.staffingLabel
  const positionLabel = position ? staffGridRoleName(position.name) : "position"
  const labelInputId = React.useId()

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-[390px] sm:max-w-[420px]">
        <SheetHeader>
          <SheetTitle>Label position</SheetTitle>
          <SheetDescription>
            {area
              ? `Group ${positionLabel} inside ${area.code} · ${area.name}. Reuse the same label on related rows to create the external project tool-style staffing subgroups.`
              : "Reuse the same label on related rows to create a visual staffing subgroup."}
          </SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-5 px-4 pb-4">
          {reusableLabels.length ? (
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.5px] text-[#71717a]">Reuse a label</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {reusableLabels.map((label) => {
                  const selected = currentLabel?.toLowerCase() === label.toLowerCase()
                  return (
                    <button
                      key={label.toLowerCase()}
                      type="button"
                      onClick={() => onApply(label)}
                      aria-pressed={selected}
                      className="inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-bold transition hover:-translate-y-px"
                      style={{
                        backgroundColor: selected
                          ? "var(--estimate-label-accent, #60a5fa)"
                          : "var(--estimate-label-pill-bg, #dbeafe)",
                        borderColor: "var(--estimate-label-pill-border, #93c5fd)",
                        color: selected ? "#fff" : "var(--estimate-label-pill-text, #1e3a8a)",
                      }}
                    >
                      <Tag className="size-3" aria-hidden="true" />
                      <span className="truncate">{label}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          ) : null}

          <div>
            <label htmlFor={labelInputId} className="text-[10px] font-bold uppercase tracking-[0.5px] text-[#71717a]">
              {reusableLabels.length ? "Or create a label" : "Create a label"}
            </label>
            <div className="mt-2 flex gap-2">
              <Input
                id={labelInputId}
                autoFocus
                value={draft}
                maxLength={MAX_STAFFING_LABEL_LENGTH}
                onChange={(event) => onDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && nextLabel) {
                    event.preventDefault()
                    onApply(nextLabel)
                  }
                }}
                placeholder="Office, Breakouts, ASL..."
                className="h-9 min-w-0 flex-1"
              />
              <Button disabled={!nextLabel} onClick={() => onApply(nextLabel)}>
                Apply
              </Button>
            </div>
            <div className="mt-2 text-[11px] leading-relaxed text-[#71717a]">
              Labels are estimate-only notes. They do not change rates, staffed dates, totals.
            </div>
          </div>

          <div className="mt-auto flex items-center justify-between gap-3 border-t border-[#e4e4e7] pt-4">
            <Button
              variant="ghost"
              disabled={!currentLabel}
              onClick={() => onApply(undefined)}
              className="text-[#b91c1c] hover:bg-[#fef2f2] hover:text-[#991b1b]"
            >
              Remove label
            </Button>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}

function GridCell({
  areaId,
  row,
  day,
  code,
  weekend,
  labeled,
  selected,
  draggableCode,
  dropTarget,
  top,
  bottom,
  left,
  right,
  ariaLabel,
  onMouseDown,
  onClick,
  onMouseEnter,
}: {
  areaId: string
  row: number
  day: number
  code?: WorkCode
  weekend: boolean
  labeled: boolean
  selected: boolean
  draggableCode: boolean
  dropTarget: boolean
  top?: boolean
  bottom?: boolean
  left?: boolean
  right?: boolean
  ariaLabel: string
  onMouseDown: (event: React.MouseEvent<HTMLDivElement>) => void
  onClick: (event: React.MouseEvent<HTMLDivElement>) => void
  onMouseEnter: () => void
}) {
  const color = code ? codeStyle[code] : undefined
  const shadows = selected
    ? [
        "inset 0 0 0 999px rgba(79,70,229,0.14)",
        top ? "inset 0 2px 0 0 #4f46e5" : "",
        bottom ? "inset 0 -2px 0 0 #4f46e5" : "",
        left ? "inset 2px 0 0 0 #4f46e5" : "",
        right ? "inset -2px 0 0 0 #4f46e5" : "",
      ]
        .filter(Boolean)
        .join(",")
    : undefined
  return (
    <div
      role="gridcell"
      aria-label={ariaLabel}
      data-staff-cell="true"
      data-area-id={areaId}
      data-row={row}
      data-day={day}
      onMouseDown={onMouseDown}
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      title={code ? "Drag to move, or click to edit" : "Click or drag to assign"}
      className={cn(
        "flex h-[34px] w-11 shrink-0 items-center justify-center border-l border-[#f1f1f4] text-[10px] font-bold outline-offset-[-2px]",
        draggableCode ? "cursor-grab active:cursor-grabbing" : "cursor-cell",
        dropTarget && "outline outline-2 outline-[#4f46e5]"
      )}
      style={{
        background: color?.bg ?? (labeled
          ? weekend
            ? "var(--estimate-labeled-weekend-cell-bg, #e7f0fb)"
            : "var(--estimate-labeled-row-bg, #eff6ff)"
          : weekend
            ? "var(--estimate-weekend-cell-bg, #f8fafc)"
            : "var(--estimate-empty-cell-bg, #fff)"),
        color: color?.text ?? "transparent",
        boxShadow: shadows,
      }}
    >
      {code ?? ""}
    </div>
  )
}

function SelectionChooser({
  x,
  y,
  count,
  allowedCodes,
  onApply,
  onCancel,
}: {
  x: number
  y: number
  count: string
  allowedCodes: WorkCode[]
  onApply: (code: WorkCode | null) => void
  onCancel: () => void
}) {
  const allowedCodeSet = new Set(allowedCodes)
  const helperText = !allowedCodes.length
    ? "Select a valid staffed position before assigning dates."
    : null

  function applyAllowedCode(code: WorkCode) {
    if (allowedCodeSet.has(code)) onApply(code)
  }

  // Above the frozen panes (z-30 corner) or the chooser would open behind them.
  return (
    <div className="absolute z-50" style={{ left: x, top: y }} onMouseDown={(event) => event.stopPropagation()}>
      <div className="w-[194px] rounded-[10px] border border-[#e4e4e7] bg-white p-[9px] shadow-[0_10px_30px_rgba(0,0,0,.18)]">
        <div className="px-1 pb-2 text-[10px] font-semibold text-[#71717a]">{count}</div>
        <div className="grid grid-cols-2 gap-1.5">
          <CodeButton code="TR" disabled={!allowedCodeSet.has("TR")} onClick={() => applyAllowedCode("TR")} />
          <CodeButton code="OS" disabled={!allowedCodeSet.has("OS")} onClick={() => applyAllowedCode("OS")} />
        </div>
        {helperText && (
          <div className="px-1 pt-2 text-[10px] leading-snug text-[#a1a1aa]">
            {helperText}
          </div>
        )}
        <div className="mt-2 flex gap-1.5 border-t border-[#f1f1f4] pt-2">
          <button
            type="button"
            onClick={() => onApply(null)}
            className="flex-1 rounded-[7px] border border-[#e4e4e7] bg-[#f4f4f5] py-1.5 text-[11px] font-semibold text-[#52525b]"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-[7px] border border-[#e4e4e7] bg-white py-1.5 text-[11px] font-semibold text-[#a1a1aa]"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}

function CodeButton({ code, disabled, onClick }: { code: WorkCode; disabled?: boolean; onClick: () => void }) {
  const color = codeStyle[code]
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="rounded-[7px] border py-2 text-[11px] font-bold disabled:cursor-not-allowed"
      style={{
        color: disabled ? "#c4c4c8" : color.text,
        background: disabled ? "#f4f4f5" : color.bg,
        borderColor: disabled ? "#ececef" : `${color.text}33`,
      }}
    >
      {code} · {color.label}
    </button>
  )
}

export function PositionPickerSheet({
  area,
  currentRole,
  open,
  query,
  currency,
  roleLibrary,
  onQuery,
  onAdd,
  onOpenChange,
}: {
  area: Area | null
  currentRole: Role | null
  open: boolean
  query: string
  currency: Currency
  roleLibrary: Role[]
  onQuery: (query: string) => void
  onAdd: (role: Role) => void
  onOpenChange: (open: boolean) => void
}) {
  const normalizedQuery = query.trim().toLowerCase()
  const isChanging = Boolean(currentRole)
  const currentRoleLabel = currentRole ? staffGridRoleName(currentRole.name) : ""
  const roleMatchesQuery = (role: Role, group?: { label: string; description: string }) => {
    if (!normalizedQuery) return true
    return `${group?.label ?? ""} ${group?.description ?? ""} ${role.name} ${staffGridRoleName(role.name)} ${role.category}`
      .toLowerCase()
      .includes(normalizedQuery)
  }
  const roleGroupKeys = new Map(demoClientPositionGroups.map((group) => [group.id, new Set(group.roleIds.map((roleId) => roleRateKey(roleId)))]))
  const groupedRoleIds = new Set<string>()
  const groupedRoles = demoClientPositionGroups
    .map((group) => {
      const groupKeys = roleGroupKeys.get(group.id) ?? new Set<string>()
      const groupRoles = roleLibrary.filter((role) => groupKeys.has(roleRateKey(role.name)) && roleMatchesQuery(role, group))
      groupRoles.forEach((role) => groupedRoleIds.add(role.id))

      return { ...group, roles: groupRoles }
    })
    .filter((group) => group.roles.length > 0)
  const otherRoles = roleLibrary.filter((role) => !groupedRoleIds.has(role.id) && roleMatchesQuery(role))
  const visibleGroups = otherRoles.length
    ? [
        ...groupedRoles,
        {
          id: "other",
          label: "Other",
          description: "Custom rate-card positions.",
          roleIds: [],
          roles: otherRoles,
        },
      ]
    : groupedRoles

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-[420px] sm:max-w-[460px]">
        <SheetHeader>
          <SheetTitle>{isChanging ? "Change position" : "Add position"}</SheetTitle>
          <SheetDescription>
            {area
              ? isChanging
                ? `Replace ${currentRoleLabel} in ${area.code} · ${area.name}. Staffed dates stay when the new position supports the same staffing codes.`
                : `Choose an approved rate-card position for ${area.code} · ${area.name}. Duplicate rows are supported; rates stay admin-controlled.`
              : isChanging
                ? "Choose an approved replacement role."
                : "Choose an approved onsite role."}
          </SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4">
          <div className="flex items-center gap-2 rounded-lg border border-[#e4e4e7] bg-white px-2">
            <Search className="text-[#a1a1aa]" />
            <input
              value={query}
              onChange={(event) => onQuery(event.target.value)}
              placeholder="Search Tech, Network, VIP, PM..."
              className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#a1a1aa]"
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto rounded-[10px] border border-[#e4e4e7] bg-white">
            {visibleGroups.map((group) => (
              <div key={group.id} className="border-b border-[#e4e4e7] last:border-b-0">
                <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[#e4e4e7] bg-[#fafafa] px-3 py-2">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-[0.5px] text-[#52525b]">{group.label}</div>
                    <div className="mt-0.5 text-[10px] text-[#a1a1aa]">{group.description}</div>
                  </div>
                  <div className="rounded-full border border-[#e4e4e7] bg-white px-2 py-0.5 text-[10px] font-bold text-[#71717a]">
                    {group.roles.length}
                  </div>
                </div>
                <div className="divide-y divide-[#f4f4f6]">
                  {group.roles.map((role) => {
                    const roleLabel = staffGridRoleName(role.name)
                    return (
                      <button
                        key={role.id}
                        type="button"
                        aria-label={`Add ${roleLabel}`}
                        onClick={() => onAdd(role)}
                        className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left transition hover:bg-[#fafafa]"
                      >
                        <span>
                          <span className="flex items-center gap-1.5 text-xs font-semibold text-[#27272a]">
                            {roleLabel}
                          </span>
                          <span className="mt-0.5 block text-[10px] text-[#a1a1aa]">
                            TR / OS eligible
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          <span className="text-right text-xs font-bold text-[#18181b]">{roleRateSummary(role, currency)}</span>
                          <span className="rounded-md border border-[#e4e4e7] bg-[#fafafa] px-2 py-1 text-[10px] font-bold text-[#4338ca]">
                            {isChanging ? "Change" : "Add"}
                          </span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
            {!visibleGroups.length && <div className="px-3 py-5 text-center text-xs text-[#a1a1aa]">No matching positions.</div>}
          </div>
          <div className="flex items-center justify-between gap-3">
            <div className="text-[11px] leading-snug text-[#71717a]">
              Click the same role multiple times to add multiple staff rows.
            </div>
            <Button size="sm" onClick={() => onOpenChange(false)}>
              Done
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
