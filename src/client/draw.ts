import {context} from '@devvit/web/client'
import {findPainting, type Painting} from '../shared/paintings.ts'
import {
  GRID,
  MARGIN,
  type Repair,
  SIZES,
  type Stroke,
} from '../shared/repair.ts'

/** The bare canvas where the paint is missing. */
const GROUND = '#d8d0c0'

export function thisPainting(): Painting {
  const painting = findPainting(context.postData?.painting)
  if (!painting) throw Error('this post has no painting')
  return painting
}

/** Places `el` over a rectangle given as parts of its parent. */
export function place(el: HTMLElement, rect: readonly number[]): void {
  const [x, y, w, h] = rect.map(part => `${part * 100}%`)
  Object.assign(el.style, {left: x, top: y, width: w, height: h})
}

/** Sizes the canvas to the screen's own pixels and lays the bare ground, ready for strokes. */
export function prepare(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const side = Math.round(canvas.clientWidth * devicePixelRatio)
  canvas.width = canvas.height = side
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
  const scale = side / GRID
  ctx.setTransform(scale, 0, 0, scale, -MARGIN * scale, -MARGIN * scale)
  ctx.fillStyle = GROUND
  ctx.fillRect(MARGIN, MARGIN, GRID, GRID)
  ctx.lineCap = ctx.lineJoin = 'round'
  return ctx
}

/** Paints a stroke from its point number `from` (0 is its first) to its end. */
export function paintStroke(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  colours: readonly string[],
  from: number = 0,
): void {
  const [colour, size, ...points] = stroke as [number, number, ...number[]]
  const radius = SIZES[size] as number
  ctx.strokeStyle = ctx.fillStyle = colours[colour] as string
  ctx.lineWidth = radius * 2
  const start = Math.max(0, from - 1) * 2
  ctx.beginPath()
  if (points.length === 2) {
    ctx.arc(points[0] as number, points[1] as number, radius, 0, 2 * Math.PI)
    ctx.fill()
    return
  }
  ctx.moveTo(points[start] as number, points[start + 1] as number)
  for (let i = start + 2; i < points.length; i += 2)
    ctx.lineTo(points[i] as number, points[i + 1] as number)
  ctx.stroke()
}

export function paintRepair(
  canvas: HTMLCanvasElement,
  repair: Repair,
  colours: readonly string[],
): void {
  const ctx = prepare(canvas)
  for (const stroke of repair) paintStroke(ctx, stroke, colours)
}
