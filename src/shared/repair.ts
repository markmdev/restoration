/** The patch is painted on a square grid this many units wide, whatever size it's shown at. */
export const GRID = 256
export const SECONDS = 20
/** Brush radii on the grid. */
export const SIZES = [9, 22] as const
/** A brush centred this far outside the patch still reaches it, so points are kept that far out. */
export const MARGIN = 24
const SPAN = GRID + 2 * MARGIN

/**
 * One touch of the brush: the colour's place in the painting's palette, the size's place in SIZES, then the points
 * it passed through as x, y pairs. A point is counted on the grid from MARGIN outside the patch's top left corner,
 * so every number is 0 or more.
 */
export type Stroke = number[]
/** A repair is its strokes in the order they were painted, so it can be drawn again at any size. */
export type Repair = Stroke[]

const MAX_STROKES = 600
/** Far more than a finger makes in twenty seconds: a phone reports a touch 120 times a second at most. */
const MAX_POINTS = 6000

/** The repair when `value` is one a player could have painted with `colours` colours, or undefined. */
export function readRepair(
  value: unknown,
  colours: number,
): Repair | undefined {
  if (!Array.isArray(value) || !value.length || value.length > MAX_STROKES)
    return
  let points = 0
  for (const stroke of value) {
    if (!Array.isArray(stroke) || stroke.length < 4 || stroke.length % 2) return
    if (!stroke.every(n => Number.isInteger(n) && n >= 0 && n < SPAN)) return
    if (stroke[0] >= colours || stroke[1] >= SIZES.length) return
    points += stroke.length / 2 - 1
  }
  if (points > MAX_POINTS) return
  return value
}

/** A place on the patch, in grid units from its top left corner, as a stroke keeps it. */
export function toPoint(gridUnits: number): number {
  return Math.min(SPAN - 1, Math.max(0, Math.round(gridUnits) + MARGIN))
}
