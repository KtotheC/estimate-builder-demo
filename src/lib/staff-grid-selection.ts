export type StaffGridChooserPositionInput = {
  pointerX: number
  pointerY: number
  gridLeft: number
  gridTop: number
  scrollLeft: number
  scrollTop: number
  viewportWidth: number
  viewportHeight: number
  chooserWidth?: number
  chooserHeight?: number
  offset?: number
  padding?: number
}

export function staffGridChooserPosition({
  pointerX,
  pointerY,
  gridLeft,
  gridTop,
  scrollLeft,
  scrollTop,
  viewportWidth,
  viewportHeight,
  chooserWidth = 204,
  chooserHeight = 160,
  offset = 8,
  padding = 6,
}: StaffGridChooserPositionInput) {
  const localX = clamp(pointerX - gridLeft + offset, padding, Math.max(padding, viewportWidth - chooserWidth))
  const localY = clamp(pointerY - gridTop + offset, padding, Math.max(padding, viewportHeight - chooserHeight))

  return {
    x: scrollLeft + localX,
    y: scrollTop + localY,
  }
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(value, maximum))
}
