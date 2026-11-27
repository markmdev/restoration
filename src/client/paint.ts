import {requestExpandedMode} from '@devvit/web/client'
import {
  Endpoint,
  type OkRsp,
  type RepairReq,
  type SaveRepairReq,
} from '../shared/api.ts'
import {
  GRID,
  type Repair,
  SECONDS,
  SIZES,
  type Stroke,
  toPoint,
} from '../shared/repair.ts'
import {paintRepair, paintStroke, place, prepare, thisPainting} from './draw.ts'
import {call, fetchState} from './fetch.ts'
import {count} from './prints.ts'
import {blob, crayon, tear} from './studio.ts'

const $ = <T extends HTMLElement>(id: string): T =>
  document.getElementById(id) as T

for (const cut of document.querySelectorAll<HTMLElement>('.cut')) crayon(cut)
const YOURS_ALONE_MS = 600
const painting = thisPainting()
const patch = $<HTMLCanvasElement>('patch')
const view = $('view')
const state = await fetchState()
const repair: Repair = []
let ctx: CanvasRenderingContext2D
let colour = 0
let size = 1
let stroke: Stroke | undefined
let startedAt = 0
let over = false

$('versus').textContent = `${painting.known}'s`
$('whose').textContent = `${painting.known}'s`
$('year').textContent = painting.year
$('credit').textContent = painting.credit
$<HTMLImageElement>('real').src = `art/${painting.id}-patch.jpg`
$<HTMLImageElement>('real').alt = `The real patch, by ${painting.painter}`

if (state?.repair) reveal(state.repair)
else startPainting()

function choices(
  row: HTMLElement,
  count: number,
  chosen: number,
  dress: (button: HTMLButtonElement, i: number) => void,
  choose: (i: number) => void,
): void {
  for (let i = 0; i < count; i++) {
    const button = document.createElement('button')
    button.type = 'button'
    button.classList.toggle('on', i === chosen)
    dress(button, i)
    button.addEventListener('click', () => {
      choose(i)
      for (const other of row.children)
        other.classList.toggle('on', other === button)
    })
    row.append(button)
  }
}

function startPainting(): void {
  $('paint').hidden = false
  view.style.backgroundImage = `url(art/${painting.id}-view.jpg)`
  place($('hole'), painting.patchInView)
  tear($('hole'))
  ctx = prepare(patch)
  choices(
    $('colours'),
    painting.colours.length,
    colour,
    (button, i) => {
      button.innerHTML = blob(painting.colours[i] as string, i + 3)
      button.ariaLabel = `Colour ${i + 1}`
    },
    i => {
      colour = i
    },
  )
  choices(
    $('sizes'),
    SIZES.length,
    size,
    (button, i) => {
      button.classList.add('cut')
      const dot = document.createElement('i')
      dot.style.width = dot.style.height = `${(SIZES[i] as number) * 1.4}px`
      button.append(dot)
      button.ariaLabel = i ? 'Wide brush' : 'Fine brush'
    },
    i => {
      size = i
    },
  )
  for (const cut of $('sizes').children) crayon(cut as HTMLElement)

  const noAndroidFlingToSwallowTheNextTap = (ev: TouchEvent): void =>
    ev.preventDefault()
  view.addEventListener('touchstart', noAndroidFlingToSwallowTheNextTap, {
    passive: false,
  })
  view.addEventListener('pointerdown', ev => {
    if (over) return
    ev.preventDefault()
    view.setPointerCapture(ev.pointerId)
    if (!startedAt) {
      startedAt = performance.now()
      $('hint').textContent = 'Paint!'
      tick()
    }
    stroke = [colour, size, ...at(ev)]
    repair.push(stroke)
    paintStroke(ctx, stroke, painting.colours)
  })
  view.addEventListener('pointermove', ev => {
    if (!stroke) return
    ev.preventDefault()
    for (const moved of ev.getCoalescedEvents?.() ?? [ev]) {
      const [x, y] = at(moved)
      if (x === stroke.at(-2) && y === stroke.at(-1)) continue
      stroke.push(x, y)
      paintStroke(ctx, stroke, painting.colours, stroke.length / 2 - 2)
    }
  })
  for (const lifted of ['pointerup', 'pointercancel'])
    view.addEventListener(lifted, () => {
      stroke = undefined
    })
  addEventListener('resize', () => {
    if (over) return
    ctx = prepare(patch)
    for (const painted of repair) paintStroke(ctx, painted, painting.colours)
  })
}

function at(ev: PointerEvent): [number, number] {
  const box = patch.getBoundingClientRect()
  return [
    toPoint(((ev.clientX - box.left) / box.width) * GRID),
    toPoint(((ev.clientY - box.top) / box.height) * GRID),
  ]
}

function tick(): void {
  const used = (performance.now() - startedAt) / 1000
  $('left').style.setProperty('--left', `${Math.max(0, 1 - used / SECONDS)}`)
  $('seconds').textContent = `${Math.max(0, Math.ceil(SECONDS - used))}`
  if (used < SECONDS) requestAnimationFrame(tick)
  else {
    over = true
    stroke = undefined
    reveal(repair)
    void save()
  }
}

function reveal(shown: Repair | 'deleted'): void {
  $('paint').hidden = true
  $('reveal').hidden = false
  if (shown === 'deleted') {
    prepare($('mine'))
    $('saved').textContent = 'You deleted your repair of this painting.'
  } else {
    paintRepair($('mine'), shown, painting.colours)
    if (shown !== repair) void saved()
  }
  const aloneFirst = shown === repair ? YOURS_ALONE_MS : 0
  setTimeout(() => $('real').classList.add('shown'), aloneFirst)
}

async function save(): Promise<void> {
  $('again').hidden = true
  if (state && !state.player) {
    $('saved').textContent =
      "You're logged out, so this repair isn't saved. Log in to Reddit to keep the next one."
    return
  }
  $('saved').textContent = 'Saving…'
  const req: SaveRepairReq = {strokes: repair}
  if (await call<OkRsp>(Endpoint.SaveRepair, req)) await saved()
  else if ((await fetchState())?.closed)
    $('saved').textContent =
      "This painting's day is over, so it takes no new repairs. Today's painting is up in the feed."
  else {
    $('saved').textContent = "Your repair didn't save."
    $('again').hidden = false
  }
}

async function saved(): Promise<void> {
  $('saved').textContent = 'Your repair is saved.'
  $('delete').hidden = false
  const now = await fetchState()
  if (!now || !Array.isArray(now.repair)) return
  const others = now.wall - 1
  $('saved').textContent = others
    ? `Saved. You're on today's wall with ${count(others, 'other', 'others')}.`
    : "Saved. You're the first on today's wall!"
  $('to-wall').hidden = false
}

$('again').addEventListener('click', () => void save())
$('delete').addEventListener('click', () => {
  $('delete').hidden = true
  $('sure').hidden = false
})
$('no').addEventListener('click', () => {
  $('sure').hidden = true
  $('delete').hidden = false
})
$('yes').addEventListener('click', async () => {
  if (!state?.player) return
  const req: RepairReq = {player: state.player}
  if (!(await call<OkRsp>(Endpoint.DeleteRepair, req))) {
    $('saved').textContent = "Your repair didn't delete. Try again."
    return
  }
  $('sure').hidden = true
  $('to-wall').hidden = true
  reveal('deleted')
})
$('to-wall').addEventListener('click', ev =>
  requestExpandedMode(ev, 'wall', {title: "Today's wall"}),
)
