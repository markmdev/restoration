type Points = [number, number][]

function random(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function tornEdge(grow: number): Points {
  const next = random(11)
  const points: Points = []
  const side = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    nx: number,
    ny: number,
  ): void => {
    for (let i = 0; i < 9; i++) {
      const t = i / 9
      const out = (next() - 0.45) * 7 + grow
      points.push([
        x1 + (x2 - x1) * t + nx * out + (next() - 0.5) * 2,
        y1 + (y2 - y1) * t + ny * out + (next() - 0.5) * 2,
      ])
    }
  }
  side(0, 0, 100, 0, 0, -1)
  side(100, 0, 100, 100, 1, 0)
  side(100, 100, 0, 100, 0, 1)
  side(0, 100, 0, 0, -1, 0)
  return points
}

const EDGE = tornEdge(0)
const RIM = tornEdge(4.5)
const svgPoints = (points: Points): string =>
  points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')

const SVG = 'http://www.w3.org/2000/svg'
const STROKE = 3
const shapes = new Map<Element, SVGRectElement>()
const fit = new ResizeObserver(entries => {
  for (const {target, borderBoxSize} of entries) {
    const {inlineSize, blockSize} = borderBoxSize[0] as ResizeObserverSize
    const shape = shapes.get(target) as SVGRectElement
    shape.setAttribute('width', `${Math.max(0, inlineSize - STROKE)}`)
    shape.setAttribute('height', `${Math.max(0, blockSize - STROKE)}`)
  }
})
const kept = new MutationObserver(records => {
  for (const {target} of records) {
    const edge = shapes.get(target as Element)?.ownerSVGElement
    if (edge && edge.parentNode !== target) (target as Element).prepend(edge)
  }
})

export function crayon(cut: HTMLElement): void {
  const radius = getComputedStyle(cut).borderTopLeftRadius
  const edge = document.createElementNS(SVG, 'svg')
  edge.classList.add('edge')
  edge.setAttribute('aria-hidden', 'true')
  const shape = document.createElementNS(SVG, 'rect')
  shape.setAttribute('x', `${STROKE / 2}`)
  shape.setAttribute('y', `${STROKE / 2}`)
  shape.setAttribute('rx', radius)
  shape.setAttribute('ry', radius)
  edge.append(shape)
  cut.prepend(edge)
  shapes.set(cut, shape)
  fit.observe(cut, {box: 'border-box'})
  kept.observe(cut, {childList: true})
}

export function tear(hole: HTMLElement): void {
  hole.insertAdjacentHTML(
    'afterbegin',
    `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polygon points="${svgPoints(RIM)}" fill="#fffdf7"/><polygon points="${svgPoints(EDGE)}" fill="#c9a678"/><polygon points="${svgPoints(EDGE)}" fill="none" stroke="rgb(90 60 20 / 0.35)" stroke-width="1.2" vector-effect="non-scaling-stroke"/></svg>`,
  )
  hole.style.setProperty(
    '--tear',
    `polygon(${EDGE.map(([x, y]) => `${x.toFixed(1)}% ${y.toFixed(1)}%`).join(', ')})`,
  )
}

export function blob(colour: string, seed: number): string {
  const next = random(seed)
  const points: Points = []
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2
    const reach = 40 + next() * 10
    points.push([50 + Math.cos(angle) * reach, 50 + Math.sin(angle) * reach])
  }
  const mid = (i: number): Points[number] => {
    const [px, py] = points[i % 9] as Points[number]
    const [qx, qy] = points[(i + 1) % 9] as Points[number]
    return [(px + qx) / 2, (py + qy) / 2]
  }
  const at = ([x, y]: Points[number]): string =>
    `${x.toFixed(1)} ${y.toFixed(1)}`
  let path = `M${at(mid(0))}`
  for (let i = 1; i <= 9; i++)
    path += `Q${at(points[i % 9] as Points[number])} ${at(mid(i))}`
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="${path}Z" fill="${colour}" stroke="#1c1a18" stroke-width="5" stroke-linejoin="round"/><path d="M30 34q10-10 22-8" fill="none" stroke="rgb(255 255 255 / 0.7)" stroke-width="6" stroke-linecap="round"/></svg>`
}
